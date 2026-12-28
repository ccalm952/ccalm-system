-- 种植记录自动生成的病历加标记，不再靠备注文字识别
ALTER TABLE "MedicalRecord" ADD COLUMN "implantSnapshot" JSONB;

-- 回填：当天有种植记录、且处置里有自动模板文字的病历
WITH matched AS (
  SELECT
    m.id,
    (
      SELECT e.ord
      FROM jsonb_array_elements(m.treatment) WITH ORDINALITY AS e(item, ord)
      WHERE e.item->>'text' ~ '^局麻下\s*[0-9]{2}\s*种植[一二]期'
         OR e.item->>'text' ~ '^[0-9]{2}\s*拆线，创面愈合可。'
      ORDER BY e.ord
      LIMIT 1
    ) AS ord
  FROM "MedicalRecord" m
  WHERE jsonb_typeof(m.treatment) = 'array'
    AND EXISTS (
      SELECT 1
      FROM "ImplantVisit" v
      WHERE v."patientId" = m."patientId"
        AND v."visitDate" = m."visitDate"
    )
)
UPDATE "MedicalRecord" m
SET
  treatment = jsonb_set(
    m.treatment,
    ARRAY[(matched.ord - 1)::text, 'implant'],
    'true'::jsonb
  ),
  "implantSnapshot" = jsonb_build_object(
    'text', m.treatment->((matched.ord - 1)::int)->>'text',
    'advice', CASE
      WHEN m.advice ~ '^咬紧纱布\s*30\s*分钟后吐出.*及时就诊。$'
        OR m.advice IN (
          '勿触术区；软食；保持口腔清洁；异常随诊；约期上部修复。',
          '保持口腔清洁；按医嘱复诊；异常随诊。'
        )
      THEN m.advice
      ELSE ''
    END,
    'remark', CASE
      WHEN m.remark ~ '^术后\s*[0-9]+\s*个月复查$' OR m.remark = '从种植记录自动生成'
      THEN m.remark
      ELSE ''
    END,
    'doctor', m.doctor,
    'nurse', m.nurse,
    'planItemId', (
      SELECT CASE WHEN count(*) = 1 THEN min(p."planItemId") END
      FROM "PlanItemVisit" p
      WHERE p."recordId" = m.id
    )
  )
FROM matched
WHERE matched.id = m.id
  AND matched.ord IS NOT NULL;
