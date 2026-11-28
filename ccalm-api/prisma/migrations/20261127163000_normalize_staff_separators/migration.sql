-- 配台/护士旧分隔（+、顿号、半角逗号、空白）统一为全角逗号，代码侧只认「，」
UPDATE "ImplantVisit"
SET staff = regexp_replace(btrim(staff), '[、,+\s/]+', '，', 'g'),
    "updatedAt" = NOW()
WHERE staff IS NOT NULL
  AND staff <> ''
  AND staff ~ '[、,+\s/]';

UPDATE "MedicalRecord"
SET nurse = regexp_replace(btrim(nurse), '[、,+\s/]+', '，', 'g'),
    "updatedAt" = NOW()
WHERE nurse <> ''
  AND nurse ~ '[、,+\s/]';
