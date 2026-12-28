ALTER TABLE "ChargeOrder" ADD COLUMN "recordId" INTEGER;

CREATE INDEX "ChargeOrder_recordId_idx" ON "ChargeOrder"("recordId");

ALTER TABLE "ChargeOrder" ADD CONSTRAINT "ChargeOrder_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 同一就诊上的初诊病历
UPDATE "ChargeOrder" AS o
SET "recordId" = r.id
FROM (
  SELECT DISTINCT ON ("visitId") id, "visitId"
  FROM "MedicalRecord"
  WHERE "visitId" IS NOT NULL AND type IN ('first', 'orthoFirst')
  ORDER BY "visitId", id
) AS r
WHERE o."isCourse" = true
  AND o."visitId" = r."visitId";

-- 挂在复诊就诊上的疗程收费单，归到该复诊所属的初诊
UPDATE "ChargeOrder" AS o
SET "recordId" = m."recordId",
    "visitId" = m."visitId",
    "chargeDate" = m."visitDate"
FROM (
  SELECT DISTINCT ON (f.id)
    c.id AS "orderId",
    f.id AS "recordId",
    f."visitId",
    v."visitDate"
  FROM "ChargeOrder" c
  JOIN "MedicalRecord" rr ON rr."visitId" = c."visitId" AND rr.type IN ('return', 'orthoReturn')
  JOIN "PlanItemVisit" pv ON pv."recordId" = rr.id
  JOIN "TreatmentPlanItem" pi ON pi.id = pv."planItemId"
  JOIN "MedicalRecord" f ON f.id = pi."recordId" AND f.type IN ('first', 'orthoFirst')
  JOIN "PatientVisit" v ON v.id = f."visitId"
  WHERE c."isCourse" = true
    AND c."recordId" IS NULL
    AND c.status <> 'void'
    AND NOT EXISTS (
      SELECT 1 FROM "ChargeOrder" x
      WHERE x."recordId" = f.id AND x.status <> 'void'
    )
  ORDER BY f.id, c.id DESC, rr.id
) AS m
WHERE o.id = m."orderId";

-- 清理病历换走后遗留的空就诊
CREATE TEMP TABLE "_orphan_record_visits" AS
SELECT v.id
FROM "PatientVisit" v
WHERE v.remark = '由病历创建'
  AND v.status = 'completed'
  AND NOT EXISTS (SELECT 1 FROM "MedicalRecord" r WHERE r."visitId" = v.id)
  AND NOT EXISTS (SELECT 1 FROM "ChargeOrder" o WHERE o."visitId" = v.id)
  AND NOT EXISTS (SELECT 1 FROM "ChargePayment" p WHERE p."visitId" = v.id)
  AND NOT EXISTS (SELECT 1 FROM "PatientImage" i WHERE i."visitId" = v.id)
  AND NOT EXISTS (SELECT 1 FROM "LabCase" l WHERE l."impressVisitId" = v.id);

DELETE FROM "Appointment" WHERE "visitId" IN (SELECT id FROM "_orphan_record_visits");
DELETE FROM "PatientVisit" WHERE id IN (SELECT id FROM "_orphan_record_visits");
DROP TABLE "_orphan_record_visits";
