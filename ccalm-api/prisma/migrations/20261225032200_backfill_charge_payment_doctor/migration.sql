UPDATE "ChargePayment" AS p
SET "doctor" = v."doctor"
FROM "PatientVisit" AS v
WHERE p."visitId" = v.id
  AND p."doctor" = ''
  AND v."doctor" <> '';
