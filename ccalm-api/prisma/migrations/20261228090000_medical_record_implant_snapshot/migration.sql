-- 种植记录自动生成的病历加标记，不再靠备注文字识别
ALTER TABLE "MedicalRecord" ADD COLUMN "implantSnapshot" JSONB;

-- 回填：用当天种植记录还原自动文字，处置里有完全一致的内容才算自动病历；
-- 其他字段与种植记录对不上的，视为医生改过，快照留空以便保留
WITH tooth AS (
  SELECT
    v."patientId",
    v."visitDate",
    btrim(t."toothNo") AS no,
    row_number() OVER (
      PARTITION BY v."patientId", v."visitDate" ORDER BY v.id, t.id
    ) AS pos,
    nullif(replace(btrim(t."implantBrand"), ',', '，'), '') AS brand,
    nullif(replace(btrim(t."implantModel"), ',', '，'), '') AS model,
    nullif(replace(btrim(t.abutment), ',', '，'), '') AS abutment,
    nullif(replace(btrim(t.graft), ',', '，'), '') AS graft
  FROM "ImplantVisit" v
  JOIN "ImplantTooth" t ON t."visitId" = v.id
  WHERE btrim(coalesce(t."toothNo", '')) <> ''
),
-- 同一牙位取最后一条，顺序按首次出现
uniq AS (
  SELECT DISTINCT ON ("patientId", "visitDate", no)
    *,
    min(pos) OVER (PARTITION BY "patientId", "visitDate", no) AS first_pos
  FROM tooth
  ORDER BY "patientId", "visitDate", no, pos DESC
),
line AS (
  SELECT
    u."patientId",
    u."visitDate",
    u.first_pos,
    k.kind,
    CASE k.kind
      WHEN 'stage1' THEN concat_ws(
        '，',
        '局麻下' || u.no || '种植一期',
        u.brand, u.model, u.graft, u.abutment,
        '缝合', '术后片就位可。'
      )
      WHEN 'stage2' THEN
        '局麻下' || u.no || '种植二期：'
        || concat_ws(
          '，',
          '原植体' || nullif(concat_ws(' ', u.brand, u.model), ''),
          '安装' || u.abutment,
          '软组织成形'
        )
        || '，缝合；拍片确认就位。'
        || coalesce('（' || u.graft || '）', '')
      ELSE
        u.no || '拆线，创面愈合可。' || coalesce('（' || u.graft || '）', '')
    END AS text
  FROM uniq u
  CROSS JOIN (VALUES ('stage1'), ('stage2'), ('suture')) AS k(kind)
),
expected AS (
  SELECT
    "patientId",
    "visitDate",
    string_agg(text, E'\n' ORDER BY first_pos) AS text,
    array_agg(
      regexp_replace(text, '\s', '', 'g')
      ORDER BY regexp_replace(text, '\s', '', 'g')
    ) AS lines
  FROM line
  GROUP BY "patientId", "visitDate", kind
),
-- 每行一致（忽略空格、行序与已去掉的型号后缀 R）取原文；后面有补写的只取自动那段
matched AS (
  SELECT DISTINCT ON (m.id)
    m.id,
    e.ord,
    CASE
      WHEN strpos(e.item->>'text', x.text) > 0 THEN x.text
      ELSE e.item->>'text'
    END AS text
  FROM "MedicalRecord" m
  JOIN expected x
    ON x."patientId" = m."patientId" AND x."visitDate" = m."visitDate"
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(m.treatment) = 'array' THEN m.treatment ELSE '[]' END
  ) WITH ORDINALITY AS e(item, ord)
  WHERE strpos(e.item->>'text', x.text) > 0
    OR (
      SELECT array_agg(n.line ORDER BY n.line)
      FROM (
        SELECT regexp_replace(
          regexp_replace(l, '\s', '', 'g'),
          '([0-9])[Rr](?=，)', '\1', 'g'
        ) AS line
        FROM regexp_split_to_table(e.item->>'text', '\n') AS l
      ) n
    ) = x.lines
  ORDER BY m.id, e.ord
),
day AS (
  SELECT
    v."patientId",
    v."visitDate",
    (array_agg(btrim(v.remark)::numeric::text ORDER BY v.id)
      FILTER (WHERE btrim(v.remark) ~ '^[0-9]+$'))[1] AS months,
    array_agg(btrim(coalesce(v.doctor, ''))) AS doctors,
    array_agg(
      regexp_replace(replace(coalesce(v.staff, ''), '，', '、'), '\s', '', 'g')
    ) AS nurses
  FROM "ImplantVisit" v
  GROUP BY v."patientId", v."visitDate"
)
UPDATE "MedicalRecord" m
SET
  treatment = jsonb_set(
    m.treatment,
    ARRAY[(matched.ord - 1)::text, 'implant'],
    'true'::jsonb
  ),
  "implantSnapshot" = jsonb_build_object(
    'text', matched.text,
    'advice', CASE
      WHEN regexp_replace(m.advice, '\s', '', 'g') IN (
        '咬紧纱布30分钟后吐出，24小时内不漱口刷牙，术后24小时内冷敷，48小时后改热敷，遵医嘱口服抗生素及止痛药，7天后拆线，术区避免受力，勿佩戴原活动义齿压迫术区，术后'
          || coalesce(day.months, '5')
          || '个月复查，如出现剧烈疼痛，明显肿胀，出血不止或发热及时就诊。',
        '勿触术区；软食；保持口腔清洁；异常随诊；约期上部修复。',
        '保持口腔清洁；按医嘱复诊；异常随诊。'
      )
      THEN m.advice
      ELSE ''
    END,
    'remark', CASE
      WHEN regexp_replace(m.remark, '\s', '', 'g') IN (
        '术后' || day.months || '个月复查',
        '从种植记录自动生成'
      )
      THEN m.remark
      ELSE ''
    END,
    'doctor', CASE WHEN m.doctor = ANY (day.doctors) THEN m.doctor ELSE '' END,
    'nurse', CASE
      WHEN regexp_replace(m.nurse, '\s', '', 'g') = ANY (day.nurses) THEN m.nurse
      ELSE ''
    END,
    -- 分不清是自动挂的还是医生挂的，已有计划关联一律保留
    'planItemId', NULL
  )
FROM matched, day
WHERE matched.id = m.id
  AND day."patientId" = m."patientId"
  AND day."visitDate" = m."visitDate";
