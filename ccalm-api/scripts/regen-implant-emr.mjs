/**
 * 按当前 ImplantTooth 重写种植就诊日的病历处置/医嘱/备注。
 *
 * 用法：
 *   node scripts/regen-implant-emr.mjs --name=李辣
 *   node scripts/regen-implant-emr.mjs --name=李辣 --apply
 *   node scripts/regen-implant-emr.mjs --all --apply
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import {
  buildImplantAdvice,
  buildImplantTreatmentEntries,
  formatImplantPhase2Remark,
  implantEmrDoctor,
  implantEmrNurse,
  isImplantManagedRemark,
} from "../dist/src/modules/implant/implant-emr.js";

const IMPLANT_VISIT_REMARK = "种植就诊";
const CN_MONTHS = {
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

const databaseUrl = process.env.DATABASE_URL ?? "";
if (!databaseUrl) throw new Error("缺少 DATABASE_URL");

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const all = args.has("--all");
const quiet = all;
const nameArg = [...args].find((a) => a.startsWith("--name="));
const patientName = nameArg ? nameArg.slice("--name=".length).trim() : "";

if (!all && !patientName) {
  console.error("请指定 --name=姓名 或 --all");
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const notables = [];

function inferTemplate(treatment) {
  const texts = treatmentText(treatment);
  if (texts.includes("种植二期")) return "stage2_healing";
  if (/(^|\n)\d{1,2}\s*拆线/.test(texts) || texts.includes("拆线，创面愈合可"))
    return "suture";
  return "stage1_healing";
}

function treatmentText(treatment) {
  if (!Array.isArray(treatment)) return String(treatment ?? "");
  return treatment
    .map((t) => (t && typeof t.text === "string" ? t.text : ""))
    .join("\n");
}

function formatTreatment(treatment) {
  if (!Array.isArray(treatment)) return String(treatment ?? "");
  return treatment
    .map((t) => {
      const teeth = t?.teeth ? `[${t.teeth}] ` : "";
      return `${teeth}${t?.text ?? ""}`;
    })
    .join("\n---\n");
}

function looksLikeImplantTreatment(treatment) {
  return /种植|奥齿泰|Osstem|Straumann|覆盖螺丝|愈合|植骨|骨粉|内提|外提|局麻下/i.test(
    treatmentText(treatment),
  );
}

function parseMonthsFromRemark(remark) {
  const r = typeof remark === "string" ? remark.trim() : "";
  if (!r) return "";
  if (/^\d+$/.test(r)) return r;
  const postop = r.match(/术后\s*(\d+)\s*个\s*月/);
  if (postop) return postop[1];
  const arabic = r.match(/(\d+)\s*个\s*月/);
  if (arabic) return arabic[1];
  const cn = r.match(/([一二两三四五六七八九十]+)个\s*月/);
  if (cn) {
    const token = cn[1];
    if (token === "十") return "10";
    if (token.startsWith("十")) return String(10 + (CN_MONTHS[token.slice(1)] ?? 0));
    if (token.endsWith("十") && token.length === 2)
      return String((CN_MONTHS[token[0]] ?? 0) * 10);
    if (token.includes("十") && token.length === 3) {
      return String(
        (CN_MONTHS[token[0]] ?? 0) * 10 + (CN_MONTHS[token[2]] ?? 0),
      );
    }
    return CN_MONTHS[token] != null ? String(CN_MONTHS[token]) : "";
  }
  return "";
}

function resolvePhase2Months(dayVisits, oldRemark) {
  const fromVisit =
    dayVisits.map((v) => v.remark?.trim() ?? "").find((r) => /^\d+$/.test(r)) ??
    "";
  if (fromVisit) return fromVisit;
  return parseMonthsFromRemark(oldRemark);
}

function lostClinicalDetails(oldText, teeth) {
  const lost = [];
  const graftJoined = teeth.map((t) => t.graft ?? "").join(" ");
  const checks = [
    ["内提", /内提|内提升/],
    ["外提", /外提|外提升/],
    ["骨粉", /骨粉/],
    ["骨膜", /骨膜|胶原膜|屏障膜/],
    ["上颌窦", /上颌窦|窦提升/],
  ];
  for (const [label, re] of checks) {
    if (re.test(oldText) && !re.test(graftJoined)) lost.push(label);
  }
  return lost;
}

function remarkExtraLost(oldRemark, emrRemark) {
  const old = (oldRemark || "").trim();
  if (!old) return false;
  if (old === emrRemark) return false;
  if (isImplantManagedRemark(old) && !/[，,、；;]/.test(old) && /二期/.test(old))
    return false;
  // 旧备注含二期以外的说明
  const stripped = old
    .replace(/\d+\s*个\s*月后?二期/g, "")
    .replace(/[一二两三四五六七八九十]+\s*个\s*月后?二期/g, "")
    .replace(/从种植记录自动生成/g, "")
    .replace(/[。.\s]/g, "");
  return stripped.length > 0;
}

async function regenForPatient(patient) {
  const visits = await prisma.implantVisit.findMany({
    where: { patientId: patient.id },
    include: { teeth: { orderBy: { id: "asc" } } },
    orderBy: [{ visitDate: "asc" }, { id: "asc" }],
  });
  if (!visits.length) {
    return { updated: 0, created: 0, skipped: 0 };
  }

  const byDate = new Map();
  for (const v of visits) {
    const list = byDate.get(v.visitDate) ?? [];
    list.push(v);
    byDate.set(v.visitDate, list);
  }

  let updated = 0;
  let created = 0;
  let skipped = 0;

  for (const [visitDate, dayVisits] of byDate) {
    const teeth = dayVisits.flatMap((v) => v.teeth);
    const doctor = implantEmrDoctor(
      dayVisits.map((v) => v.doctor).find((d) => d?.trim()) ?? "",
    );
    const nurse = implantEmrNurse(
      dayVisits.map((v) => v.staff).find((s) => s?.trim()) ?? "",
    );

    const patientVisit = await prisma.patientVisit.findFirst({
      where: { patientId: patient.id, visitDate, remark: IMPLANT_VISIT_REMARK },
      orderBy: { id: "desc" },
    });

    const dayRecords = await prisma.medicalRecord.findMany({
      where: { patientId: patient.id, visitDate },
      orderBy: { id: "asc" },
    });

    const managed = dayRecords.filter((r) => isImplantManagedRemark(r.remark));
    const onImplantVisit = patientVisit
      ? dayRecords.filter((r) => r.visitId === patientVisit.id)
      : [];
    const implantish = dayRecords.filter((r) =>
      looksLikeImplantTreatment(r.treatment),
    );

    /** 同日多条时只动种植备注/处置像种植的，避免盖掉戴牙、根充等 */
    let targets = managed.filter((r) =>
      looksLikeImplantTreatment(r.treatment),
    );
    if (!targets.length) {
      targets = managed;
    }
    if (!targets.length) {
      targets = onImplantVisit.filter((r) =>
        looksLikeImplantTreatment(r.treatment),
      );
    }
    if (!targets.length) targets = implantish;
    if (
      !targets.length &&
      dayRecords.length === 1 &&
      looksLikeImplantTreatment(dayRecords[0].treatment)
    ) {
      targets = dayRecords;
    }

    const oldRemark = targets[0]?.remark ?? "";
    const phase2Months = resolvePhase2Months(dayVisits, oldRemark);
    const emrRemark = formatImplantPhase2Remark(phase2Months);

    const template = inferTemplate(
      targets[0]?.treatment ?? implantish[0]?.treatment ?? null,
    );
    const treatment = buildImplantTreatmentEntries(teeth, template);
    if (!treatment.length) {
      if (!quiet) console.log(`\n[${patient.name}] ${visitDate}: 无牙位可生成，跳过`);
      skipped++;
      continue;
    }
    const advice = buildImplantAdvice(template, phase2Months);
    const newTreatmentText = formatTreatment(treatment);
    const oldTreatmentText = targets[0]
      ? formatTreatment(targets[0].treatment)
      : "";
    const oldAdvice = targets[0]?.advice ?? "";
    const oldDoctor = targets[0]?.doctor ?? "";
    const reasons = [];

    if (!targets.length) reasons.push("原无病历，将新建");
    if (template !== "stage1_healing") reasons.push(`模板=${template}`);
    if (targets.length > 1) reasons.push(`同日覆盖 ${targets.length} 条病历`);
    if (oldDoctor && doctor && oldDoctor !== doctor)
      reasons.push(`医生 ${oldDoctor} → ${doctor}`);
    const lost = lostClinicalDetails(oldTreatmentText, teeth);
    if (lost.length) reasons.push(`旧处置细节可能丢失: ${lost.join("、")}`);
    if (remarkExtraLost(oldRemark, emrRemark))
      reasons.push(`旧备注含额外说明: ${JSON.stringify(oldRemark)}`);
    if (
      oldTreatmentText &&
      !/局麻下 .* 种植一期/.test(oldTreatmentText) &&
      template === "stage1_healing"
    ) {
      reasons.push("旧处置非标准一期模板");
    }

    if (reasons.length) {
      notables.push({
        patientId: patient.id,
        patientName: patient.name,
        visitDate,
        recordIds: targets.map((t) => t.id),
        reasons,
        oldRemark,
        newRemark: emrRemark,
        oldDoctor,
        newDoctor: doctor,
        oldTreatment: oldTreatmentText,
        newTreatment: newTreatmentText,
        oldAdvice,
        newAdvice: advice,
      });
    }

    if (!quiet) {
      console.log(
        `\n===== ${patient.name}(#${patient.id}) ${visitDate} template=${template} =====`,
      );
      console.log("牙位源数据:");
      for (const t of teeth) {
        console.log(
          `  ${t.toothNo ?? "-"} | ${t.implantBrand ?? ""} | ${t.implantModel ?? ""} | ${t.abutment ?? ""} | ${t.graft ?? ""}`,
        );
      }
      if (targets[0]) {
        console.log(`旧备注: ${JSON.stringify(oldRemark)}`);
        console.log("【旧处置】\n" + oldTreatmentText);
      }
      console.log("【新处置】\n" + newTreatmentText);
      console.log(`新备注: ${JSON.stringify(emrRemark)}`);
    }

    if (!targets.length) {
      if (apply) {
        if (!patientVisit) {
          skipped++;
          continue;
        }
        await prisma.medicalRecord.create({
          data: {
            patientId: patient.id,
            visitId: patientVisit.id,
            type: "return",
            visitDate,
            visitTime: "",
            doctor,
            nurse,
            chiefComplaint: "",
            presentIllness: "",
            oralExam: [],
            auxiliaryExam: "",
            diagnosis: [],
            treatment,
            advice,
            remark: emrRemark,
          },
        });
        created++;
      }
      continue;
    }

    if (apply) {
      for (const rec of targets) {
        await prisma.medicalRecord.update({
          where: { id: rec.id },
          data: {
            doctor,
            nurse,
            treatment,
            advice,
            remark: emrRemark,
          },
        });
      }
      updated += targets.length;
    }
  }

  return { updated, created, skipped };
}

try {
  const patients = all
    ? await prisma.patient.findMany({
        where: { visits: { some: {} } },
        select: { id: true, name: true },
        orderBy: { id: "asc" },
      })
    : await prisma.patient.findMany({
        where: { name: patientName },
        select: { id: true, name: true },
      });

  if (!patients.length) {
    console.error(all ? "没有种植患者" : `找不到患者：${patientName}`);
    process.exit(1);
  }

  console.log(
    `${apply ? "写入" : "预览"}：${all ? `全部 ${patients.length} 名种植患者` : patientName}`,
  );

  let totalUpdated = 0;
  let totalCreated = 0;
  let totalSkipped = 0;
  for (const p of patients) {
    const r = await regenForPatient(p);
    totalUpdated += r.updated;
    totalCreated += r.created;
    totalSkipped += r.skipped;
  }

  const reportPath = path.join(
    process.cwd(),
    "scripts",
    "regen-implant-emr-notables.json",
  );
  fs.writeFileSync(
    reportPath,
    JSON.stringify({ count: notables.length, notables }, null, 2),
    "utf8",
  );

  console.log(
    `\n完成：${
      apply
        ? `已更新 ${totalUpdated} 条，新建 ${totalCreated} 条，跳过 ${totalSkipped}`
        : "预览结束（未写入）"
    }`,
  );
  console.log(`出入较大 ${notables.length} 条 → ${reportPath}`);
} finally {
  await prisma.$disconnect();
}
