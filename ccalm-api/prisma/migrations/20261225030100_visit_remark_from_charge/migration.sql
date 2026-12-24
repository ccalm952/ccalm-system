UPDATE "PatientVisit"
SET "remark" = '由收费创建'
WHERE "remark" = '由收款创建';

UPDATE "Appointment"
SET "remark" = '由收费创建'
WHERE "remark" = '由收款创建';
