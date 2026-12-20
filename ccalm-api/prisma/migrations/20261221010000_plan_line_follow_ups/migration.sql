-- 复诊关联从计划组改到明细行；旧的组关联展开到该组每一行
CREATE TABLE "PlanItemFollowUp_new" (
    "recordId" INTEGER NOT NULL,
    "planLineId" INTEGER NOT NULL,
    "completes" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PlanItemFollowUp_new_pkey" PRIMARY KEY ("recordId","planLineId")
);

-- 无明细但已挂复诊的计划组先补一行，避免丢掉处理/完成状态
INSERT INTO "TreatmentPlanLine" ("planItemId", "sort", "name", "teeth", "remark")
SELECT i."id", 0, '治疗计划', '', ''
FROM "TreatmentPlanItem" i
WHERE EXISTS (
  SELECT 1 FROM "PlanItemFollowUp" f WHERE f."planItemId" = i."id"
)
AND NOT EXISTS (
  SELECT 1 FROM "TreatmentPlanLine" l WHERE l."planItemId" = i."id"
);

INSERT INTO "PlanItemFollowUp_new" ("recordId", "planLineId", "completes")
SELECT f."recordId", l."id", f."completes"
FROM "PlanItemFollowUp" f
INNER JOIN "TreatmentPlanLine" l ON l."planItemId" = f."planItemId";

DROP TABLE "PlanItemFollowUp";

ALTER TABLE "PlanItemFollowUp_new" RENAME TO "PlanItemFollowUp";
ALTER TABLE "PlanItemFollowUp" RENAME CONSTRAINT "PlanItemFollowUp_new_pkey" TO "PlanItemFollowUp_pkey";

CREATE INDEX "PlanItemFollowUp_planLineId_idx" ON "PlanItemFollowUp"("planLineId");

ALTER TABLE "PlanItemFollowUp" ADD CONSTRAINT "PlanItemFollowUp_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlanItemFollowUp" ADD CONSTRAINT "PlanItemFollowUp_planLineId_fkey" FOREIGN KEY ("planLineId") REFERENCES "TreatmentPlanLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
