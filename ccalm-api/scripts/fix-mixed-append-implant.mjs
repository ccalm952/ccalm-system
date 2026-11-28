/**
 * 同日不同牙位的拔除/根备/戴牙等：保留旧非种植处置行，追加新种植一期模板。
 * 依据迁移前 notables 对照里留下的旧文。
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import {
  buildImplantAdvice,
  buildImplantTreatmentEntries,
  formatImplantPhase2Remark,
  implantEmrDoctor,
  implantEmrNurse,
} from "../dist/src/modules/implant/implant-emr.js";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

/** 仅「其他牙位」上的非种植处置（来自迁移前旧文） */
const CASES = [
  {
    name: "吴秋收",
    visitDate: "2026-02-13",
    recordId: 488,
    otherLines: [
      { teeth: "38", text: "拔除" },
      { teeth: "17,18", text: "根备" },
    ],
  },
  {
    name: "柯俊祥",
    visitDate: "2026-06-27",
    recordId: 313,
    otherLines: [{ teeth: "17", text: "根充，戴牙" }],
  },
  {
    name: "蔡辉明",
    visitDate: "2026-07-21",
    recordId: 285,
    // 37 在种植记录里是分期植骨牙位，旧「植入胶原蛋白」并入种植模板；只保留不同牙位的拔除
    otherLines: [{ teeth: "38", text: "拔除" }],
  },
  {
    name: "柯文雄",
    visitDate: "2026-11-15",
    recordId: 25,
    otherLines: [{ teeth: "36,37", text: "二期拆线" }],
  },
  {
    name: "洪金泉",
    visitDate: "2026-11-26",
    recordId: 756,
    otherLines: [
      { teeth: "27", text: "种植戴牙" },
      { teeth: "35,36", text: "上基台，临时牙粘接" },
    ],
  },
];

async function fixOne(c) {
  const patient = await prisma.patient.findFirst({
    where: { name: c.name },
    select: { id: true, name: true },
  });
  if (!patient) throw new Error(`无患者 ${c.name}`);

  const visits = await prisma.implantVisit.findMany({
    where: { patientId: patient.id, visitDate: c.visitDate },
    include: { teeth: { orderBy: { id: "asc" } } },
    orderBy: { id: "asc" },
  });
  if (!visits.length) throw new Error(`${c.name} ${c.visitDate} 无种植记录`);

  const teeth = visits.flatMap((v) => v.teeth);
  const phase2Months =
    visits.map((v) => v.remark?.trim() ?? "").find((r) => /^\d+$/.test(r)) ??
    "";
  const implantEntries = buildImplantTreatmentEntries(teeth, "stage1_healing");
  if (!implantEntries.length) throw new Error(`${c.name} 无法生成种植处置`);

  const treatment = [
    ...implantEntries,
    ...c.otherLines.map((l) => ({ teeth: l.teeth, text: l.text })),
  ];
  const advice = buildImplantAdvice("stage1_healing", phase2Months);
  const remark = formatImplantPhase2Remark(phase2Months);
  const doctor = implantEmrDoctor(
    visits.map((v) => v.doctor).find((d) => d?.trim()) ?? "",
  );
  const nurse = implantEmrNurse(
    visits.map((v) => v.staff).find((s) => s?.trim()) ?? "",
  );

  const before = await prisma.medicalRecord.findUnique({
    where: { id: c.recordId },
    select: { id: true, treatment: true, remark: true },
  });

  await prisma.medicalRecord.update({
    where: { id: c.recordId },
    data: {
      treatment,
      advice,
      remark,
      ...(doctor ? { doctor } : {}),
      ...(nurse ? { nurse } : {}),
    },
  });

  console.log(`\nOK ${c.name} ${c.visitDate} #${c.recordId}`);
  console.log("种植牙位", teeth.map((t) => t.toothNo).join(","));
  console.log("旧处置", JSON.stringify(before?.treatment, null, 2));
  console.log("新处置", JSON.stringify(treatment, null, 2));
  console.log("备注", remark);
}

try {
  for (const c of CASES) await fixOne(c);
} finally {
  await prisma.$disconnect();
}
