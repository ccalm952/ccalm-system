/**
 * 同牙即拔即种：直接用种植一期模板覆盖处置（不保留拔除行）。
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

const CASES = [
  { name: "罗庆华", visitDate: "2026-01-12", recordId: 44 },
  { name: "林泗芳", visitDate: "2026-01-29", recordId: 579 },
  { name: "曾加敬", visitDate: "2026-05-11", recordId: 190 },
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
  const treatment = buildImplantTreatmentEntries(teeth, "stage1_healing");
  if (!treatment.length) throw new Error(`${c.name} 无法生成种植处置`);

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
    select: { treatment: true, remark: true },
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
  console.log("牙位", teeth.map((t) => t.toothNo).join(","));
  console.log("旧处置", JSON.stringify(before?.treatment, null, 2));
  console.log("新处置", JSON.stringify(treatment, null, 2));
}

try {
  for (const c of CASES) await fixOne(c);
} finally {
  await prisma.$disconnect();
}
