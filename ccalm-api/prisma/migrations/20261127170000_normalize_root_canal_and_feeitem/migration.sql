-- 根管处置旧分隔：行间「；/;」→ 换行；「牙位：」→「牙位 」（只动 treatment JSON 文本）
UPDATE "MedicalRecord"
SET treatment = regexp_replace(
  regexp_replace(
    regexp_replace(treatment::text, '[；;]', E'\\n', 'g'),
    '([0-9]{1,2})[:：]',
    E'\\1 ',
    'g'
  ),
  E'\\n+',
  E'\\n',
  'g'
)::jsonb
WHERE treatment::text ~ '[；;]'
   OR treatment::text ~ '[0-9]{1,2}[:：]';

-- 历史收费明细按目录同名回填 feeItemId
UPDATE "ChargeItem" AS ci
SET "feeItemId" = fi.id
FROM "FeeItem" AS fi
WHERE ci."feeItemId" IS NULL
  AND fi.name = ci.name;
