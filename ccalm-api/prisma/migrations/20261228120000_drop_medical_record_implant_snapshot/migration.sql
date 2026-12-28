-- 取消种植记录自动写病历：去掉标记，病历内容保留为普通病历
UPDATE "MedicalRecord" m
SET treatment = (
  SELECT jsonb_agg(e.item - 'implant' ORDER BY e.ord)
  FROM jsonb_array_elements(m.treatment) WITH ORDINALITY AS e(item, ord)
)
WHERE m.treatment @> '[{"implant": true}]';

ALTER TABLE "MedicalRecord" DROP COLUMN "implantSnapshot";
