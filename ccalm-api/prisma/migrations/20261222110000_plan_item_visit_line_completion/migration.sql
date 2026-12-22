-- 复诊归属从收费明细行上移到治疗计划组；完成状态保留为独立的明细行勾选。
CREATE TABLE "PlanItemVisit" (
    "recordId" INTEGER NOT NULL,
    "planItemId" INTEGER NOT NULL,

    CONSTRAINT "PlanItemVisit_pkey" PRIMARY KEY ("recordId","planItemId")
);

CREATE TABLE "PlanLineCompletion" (
    "recordId" INTEGER NOT NULL,
    "planLineId" INTEGER NOT NULL,

    CONSTRAINT "PlanLineCompletion_pkey" PRIMARY KEY ("recordId","planLineId")
);

-- 原关联行按计划组去重，成为复诊 → 计划组的归属关系。
INSERT INTO "PlanItemVisit" ("recordId", "planItemId")
SELECT DISTINCT f."recordId", l."planItemId"
FROM "PlanItemFollowUp" f
INNER JOIN "TreatmentPlanLine" l ON l."id" = f."planLineId";

-- 仅保留真正勾选了完成的明细行。
INSERT INTO "PlanLineCompletion" ("recordId", "planLineId")
SELECT "recordId", "planLineId"
FROM "PlanItemFollowUp"
WHERE "completes" = true;

DROP TABLE "PlanItemFollowUp";

CREATE INDEX "PlanItemVisit_planItemId_idx" ON "PlanItemVisit"("planItemId");
CREATE INDEX "PlanLineCompletion_planLineId_idx" ON "PlanLineCompletion"("planLineId");

ALTER TABLE "PlanItemVisit" ADD CONSTRAINT "PlanItemVisit_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlanItemVisit" ADD CONSTRAINT "PlanItemVisit_planItemId_fkey" FOREIGN KEY ("planItemId") REFERENCES "TreatmentPlanItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlanLineCompletion" ADD CONSTRAINT "PlanLineCompletion_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlanLineCompletion" ADD CONSTRAINT "PlanLineCompletion_planLineId_fkey" FOREIGN KEY ("planLineId") REFERENCES "TreatmentPlanLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
