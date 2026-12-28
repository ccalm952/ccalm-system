ALTER TABLE "LabCase" DROP COLUMN "kind";

UPDATE "MedicalRecord"
SET treatment = (
  SELECT COALESCE(jsonb_agg(e - 'labKind'), '[]'::jsonb)
  FROM jsonb_array_elements(treatment::jsonb) AS e
)
WHERE jsonb_typeof(treatment::jsonb) = 'array'
  AND treatment::text LIKE '%"labKind"%';
