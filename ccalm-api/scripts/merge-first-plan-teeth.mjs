/**
 * 将初诊病历中多条治疗计划组合并为 1 组：
 * - 组牙位 = 各原组牙位并集（FDI 升序）
 * - 明细行迁到保留组；行牙位空则补成原组牙位
 * - 复诊关联转到保留组
 *
 * 用法：
 *   node scripts/merge-first-plan-teeth.mjs
 *   node scripts/merge-first-plan-teeth.mjs --apply
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const apply = process.argv.includes("--apply");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

function parseTeeth(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return [];
  const out = [];
  for (const p of s.split(",")) {
    const t = p.trim();
    if (!/^\d{2}$/.test(t)) continue;
    out.push(Number(t));
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

function formatTeeth(nums) {
  return [...new Set(nums)].sort((a, b) => a - b).join(",");
}

async function mergeRecord(recordId, items) {
  const ordered = [...items].sort(
    (a, b) => a.sort - b.sort || a.id - b.id,
  );
  const keep = ordered[0];
  const drop = ordered.slice(1);
  const dropIds = drop.map((i) => i.id);

  const groupTeeth = formatTeeth(
    ordered.flatMap((i) => parseTeeth(i.teeth)),
  );

  const lineMoves = [];
  let sort = 0;
  for (const item of ordered) {
    const itemTeeth = formatTeeth(parseTeeth(item.teeth));
    for (const line of [...item.lines].sort(
      (a, b) => a.sort - b.sort || a.id - b.id,
    )) {
      const lineTeeth = formatTeeth(parseTeeth(line.teeth)) || itemTeeth;
      lineMoves.push({
        id: line.id,
        planItemId: keep.id,
        teeth: lineTeeth,
        sort: sort++,
      });
    }
  }

  const followUps = await prisma.planItemFollowUp.findMany({
    where: { planItemId: { in: dropIds } },
  });

  if (!apply) {
    return {
      recordId,
      keepId: keep.id,
      dropIds,
      groupTeeth,
      lines: lineMoves.length,
      followUps: followUps.length,
    };
  }

  await prisma.$transaction(async (tx) => {
    if (followUps.length) {
      await tx.planItemFollowUp.deleteMany({
        where: { planItemId: { in: dropIds } },
      });
      for (const fu of followUps) {
        await tx.planItemFollowUp.upsert({
          where: {
            recordId_planItemId: {
              recordId: fu.recordId,
              planItemId: keep.id,
            },
          },
          create: {
            recordId: fu.recordId,
            planItemId: keep.id,
            completes: fu.completes,
          },
          update: {
            completes: fu.completes ? true : undefined,
          },
        });
      }
    }

    for (const m of lineMoves) {
      await tx.treatmentPlanLine.update({
        where: { id: m.id },
        data: {
          planItemId: m.planItemId,
          teeth: m.teeth,
          sort: m.sort,
        },
      });
    }

    await tx.treatmentPlanItem.update({
      where: { id: keep.id },
      data: { teeth: groupTeeth, sort: 0 },
    });

    await tx.treatmentPlanItem.deleteMany({
      where: { id: { in: dropIds } },
    });
  });

  return {
    recordId,
    keepId: keep.id,
    dropIds,
    groupTeeth,
    lines: lineMoves.length,
    followUps: followUps.length,
  };
}

const multi = await prisma.medicalRecord.findMany({
  where: {
    type: "first",
    planItems: { some: {} },
  },
  select: {
    id: true,
    visitDate: true,
    patient: { select: { name: true } },
    planItems: {
      include: { lines: true },
      orderBy: [{ sort: "asc" }, { id: "asc" }],
    },
  },
  orderBy: [{ visitDate: "asc" }, { id: "asc" }],
});

const targets = multi.filter((r) => r.planItems.length > 1);
console.log(
  `${apply ? "APPLY" : "DRY"} multi-plan first visits: ${targets.length}`,
);

let ok = 0;
for (const r of targets) {
  const res = await mergeRecord(r.id, r.planItems);
  ok++;
  console.log(
    `#${r.id} ${r.patient.name} ${r.visitDate} items=${r.planItems.length}→1 keep=${res.keepId} drop=[${res.dropIds}] teeth=${res.groupTeeth} lines=${res.lines} fus=${res.followUps}`,
  );
}
console.log(`done ${ok}`);

await prisma.$disconnect();
