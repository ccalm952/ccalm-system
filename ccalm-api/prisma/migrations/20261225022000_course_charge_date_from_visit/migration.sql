UPDATE "ChargeOrder" AS o
SET "chargeDate" = v."visitDate"
FROM "PatientVisit" AS v
WHERE o."visitId" = v.id
  AND o."isCourse" = true
  AND o."chargeDate" IS DISTINCT FROM v."visitDate";
