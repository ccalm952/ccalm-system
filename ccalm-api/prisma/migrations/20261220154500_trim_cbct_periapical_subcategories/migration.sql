-- 清掉已下线的 CBCT / 小牙片小类
UPDATE "PatientImage"
SET "subcategory" = ''
WHERE "category" = 'cbct'
  AND "subcategory" <> ''
  AND "subcategory" NOT IN ('全景片', '侧位片');

UPDATE "PatientImage"
SET "subcategory" = ''
WHERE "category" = 'periapical'
  AND "subcategory" <> ''
  AND "subcategory" NOT IN ('根尖片', '左侧咬合翼片', '右侧咬合翼片');
