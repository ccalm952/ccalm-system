-- 病历日期时间以所在就诊为准；就诊没有时间时沿用病历时间
WITH t AS (
  SELECT DISTINCT ON (v.id) v.id, r."visitTime"
  FROM "PatientVisit" v
  JOIN "MedicalRecord" r ON r."visitId" = v.id
  WHERE v."startTime" = '' AND r."visitTime" <> ''
  ORDER BY v.id, r.id
), u AS (
  UPDATE "PatientVisit" v
  SET "startTime" = t."visitTime",
      "endTime" = COALESCE(NULLIF(v."endTime", ''), to_char(t."visitTime"::time + interval '30 minutes', 'HH24:MI'))
  FROM t
  WHERE v.id = t.id
  RETURNING v.id, v."startTime", v."endTime"
)
UPDATE "Appointment" a
SET "startTime" = u."startTime", "endTime" = u."endTime"
FROM u
WHERE a."visitId" = u.id;

UPDATE "MedicalRecord" AS r
SET "visitDate" = v."visitDate",
    "visitTime" = v."startTime"
FROM "PatientVisit" AS v
WHERE r."visitId" = v.id
  AND (r."visitDate" <> v."visitDate" OR r."visitTime" <> v."startTime");

-- 数量等于牙位颗数的视为默认值，之后随牙位变化
UPDATE "TreatmentPlanLine" AS l
SET quantity = NULL
FROM "TreatmentPlanItem" AS i
WHERE l."planItemId" = i.id
  AND l.quantity IS NOT NULL
  AND l.quantity = (
    CASE
      WHEN COALESCE(NULLIF(l.teeth, ''), i.teeth) ~ '^\d{2}(,\d{2})*$'
        THEN (SELECT COUNT(DISTINCT t) FROM unnest(string_to_array(COALESCE(NULLIF(l.teeth, ''), i.teeth), ',')) AS t)
      ELSE 1
    END
  );

-- 配台统一用全角逗号分隔
UPDATE "MedicalRecord"
SET nurse = regexp_replace(nurse, '\s*[、,]\s*', '，', 'g')
WHERE nurse ~ '[、,]';

-- 旧的当日戴入补上戴入病历
UPDATE "LabCase" AS l
SET "seatedRecordId" = m.id
FROM (
  SELECT DISTINCT ON (c.id) c.id AS "caseId", r.id
  FROM "LabCase" c
  JOIN "MedicalRecord" r ON r."patientId" = c."patientId" AND r."visitDate" = c."seatedAt"
  WHERE c.status = 'seated'
    AND c."seatedRecordId" IS NULL
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(r.treatment::jsonb) e
      WHERE COALESCE(e->>'teeth', '') = c.teeth
    )
  ORDER BY c.id, r.id
) AS m
WHERE l.id = m."caseId";

-- 处置行绑定具体加工件；没有对应加工件的勾选去掉
DO $$
DECLARE
  rec RECORD;
  entry JSONB;
  next_entries JSONB;
  lab RECORD;
  used_impress INT[];
  used_seat INT[];
  flagged BOOLEAN;
BEGIN
  FOR rec IN
    SELECT r.id, r.treatment::jsonb AS treatment
    FROM "MedicalRecord" r
    WHERE jsonb_typeof(r.treatment::jsonb) = 'array'
      AND (
        r.treatment::text LIKE '%"lab%'
        OR EXISTS (SELECT 1 FROM "LabCase" c WHERE c."impressRecordId" = r.id AND c.status <> 'cancelled')
        OR EXISTS (SELECT 1 FROM "LabCase" c WHERE c."seatedRecordId" = r.id AND c.status = 'seated')
      )
  LOOP
    next_entries := '[]'::jsonb;
    used_impress := ARRAY[]::INT[];
    used_seat := ARRAY[]::INT[];
    FOR entry IN SELECT value FROM jsonb_array_elements(rec.treatment) LOOP
      flagged := COALESCE((entry->>'labImpress')::boolean, false);
      SELECT c.id, c.kind INTO lab
      FROM "LabCase" c
      WHERE c."impressRecordId" = rec.id
        AND c.status <> 'cancelled'
        AND c.teeth = COALESCE(entry->>'teeth', '')
        AND NOT (c.id = ANY(used_impress))
        AND (
          flagged
          OR NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(rec.treatment) o
            WHERE COALESCE((o->>'labImpress')::boolean, false)
              AND COALESCE(o->>'teeth', '') = c.teeth
          )
        )
      ORDER BY c.id
      LIMIT 1;
      IF FOUND THEN
        used_impress := used_impress || lab.id;
        entry := entry || jsonb_build_object('labImpress', true, 'labImpressId', lab.id, 'labKind', lab.kind);
      ELSE
        entry := entry - 'labImpress';
      END IF;

      flagged := COALESCE((entry->>'labSeated')::boolean, false);
      SELECT c.id INTO lab
      FROM "LabCase" c
      WHERE c."seatedRecordId" = rec.id
        AND c.status = 'seated'
        AND c.teeth = COALESCE(entry->>'teeth', '')
        AND NOT (c.id = ANY(used_seat))
        AND (
          flagged
          OR NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(rec.treatment) o
            WHERE COALESCE((o->>'labSeated')::boolean, false)
              AND COALESCE(o->>'teeth', '') = c.teeth
          )
        )
      ORDER BY c.id
      LIMIT 1;
      IF FOUND THEN
        used_seat := used_seat || lab.id;
        entry := entry || jsonb_build_object('labSeated', true, 'labSeatId', lab.id);
      ELSE
        entry := entry - 'labSeated';
      END IF;

      next_entries := next_entries || jsonb_build_array(entry);
    END LOOP;
    UPDATE "MedicalRecord" SET treatment = next_entries WHERE id = rec.id;
  END LOOP;
END $$;
