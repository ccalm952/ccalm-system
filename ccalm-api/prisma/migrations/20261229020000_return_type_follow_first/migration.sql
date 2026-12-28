-- 挂在正畸初诊下的普通复诊改为正畸复诊
UPDATE "MedicalRecord" AS r
SET type = 'orthoReturn'
WHERE r.type = 'return'
  AND EXISTS (
    SELECT 1
    FROM "PlanItemVisit" AS v
    JOIN "TreatmentPlanItem" AS i ON i.id = v."planItemId"
    JOIN "MedicalRecord" AS f ON f.id = i."recordId"
    WHERE v."recordId" = r.id
      AND f.type = 'orthoFirst'
  );

-- 挂在普通初诊下的正畸复诊改为复诊
UPDATE "MedicalRecord" AS r
SET type = 'return'
WHERE r.type = 'orthoReturn'
  AND EXISTS (
    SELECT 1
    FROM "PlanItemVisit" AS v
    JOIN "TreatmentPlanItem" AS i ON i.id = v."planItemId"
    JOIN "MedicalRecord" AS f ON f.id = i."recordId"
    WHERE v."recordId" = r.id
      AND f.type = 'first'
  );

-- 正畸档案上次就诊按正畸病历日期往后推
UPDATE "OrthodonticsPatient" AS o
SET "lastVisitDate" = s.max_date
FROM (
  SELECT "patientId", MAX("visitDate") AS max_date
  FROM "MedicalRecord"
  WHERE type IN ('orthoFirst', 'orthoReturn')
  GROUP BY "patientId"
) AS s
WHERE o."patientId" = s."patientId"
  AND o.category <> 'completed'
  AND (o."lastVisitDate" IS NULL OR o."lastVisitDate" < s.max_date);
