-- 没来的预约按现行做法删除，不再保留失约状态
DELETE FROM "Appointment" WHERE "status" = 'missed';

UPDATE "PatientVisit"
SET "status" = 'completed'
WHERE "status" = 'missed'
  AND EXISTS (
    SELECT 1 FROM "MedicalRecord" m WHERE m."visitId" = "PatientVisit"."id"
  );

DELETE FROM "PatientVisit"
WHERE "status" = 'missed'
  AND NOT EXISTS (
    SELECT 1 FROM "MedicalRecord" m WHERE m."visitId" = "PatientVisit"."id"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "ChargeOrder" c WHERE c."visitId" = "PatientVisit"."id"
  );

ALTER TABLE "Appointment" DROP COLUMN "missedReason";

UPDATE "Role"
SET "permissions" = array_remove("permissions", 'appointment.delete_past')
WHERE 'appointment.delete_past' = ANY("permissions");
