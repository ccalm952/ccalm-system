-- X光片并入 CBCT，侧位片 / 全景片保留小类
UPDATE "PatientImage" SET "category" = 'cbct' WHERE "category" = 'xray';

-- 已下线大类改到面像照，并清掉不再适用的小类
UPDATE "PatientImage"
SET
  "category" = 'face',
  "subcategory" = CASE
    WHEN "subcategory" IN (
      '右侧位',
      '右侧微笑',
      '右45度',
      '右45度微笑',
      '正面',
      '正面微笑',
      '左45度微笑',
      '左45度',
      '左侧微笑',
      '左侧位'
    ) THEN "subcategory"
    ELSE ''
  END
WHERE "category" NOT IN ('face', 'intraoral', 'cbct', 'periapical');

UPDATE "PatientImage"
SET "subcategory" = ''
WHERE "category" = 'face'
  AND "subcategory" <> ''
  AND "subcategory" NOT IN (
    '右侧位',
    '右侧微笑',
    '右45度',
    '右45度微笑',
    '正面',
    '正面微笑',
    '左45度微笑',
    '左45度',
    '左侧微笑',
    '左侧位'
  );

UPDATE "PatientImage"
SET "subcategory" = ''
WHERE "category" = 'intraoral'
  AND "subcategory" <> ''
  AND "subcategory" NOT IN (
    '上牙列',
    '口内右侧位',
    '口内正位',
    '口内左侧位',
    '下牙列'
  );

UPDATE "PatientImage"
SET "subcategory" = ''
WHERE "category" = 'cbct'
  AND "subcategory" <> ''
  AND "subcategory" NOT IN (
    '全景片',
    '侧位片',
    'CBCT',
    '关节片左',
    '关节片右',
    '关节截图',
    'CT宽度截图1',
    'CT宽度截图2',
    'CT宽度截图3',
    'CT牙根截图1',
    'CT牙根截图2',
    'CT牙根截图3'
  );

UPDATE "PatientImage"
SET "subcategory" = ''
WHERE "category" = 'periapical'
  AND "subcategory" <> ''
  AND "subcategory" NOT IN (
    '根尖片',
    '左侧咬合翼片',
    '右侧咬合翼片',
    '其他',
    '小牙片1',
    '小牙片2',
    '小牙片3'
  );

ALTER TABLE "PatientImage" ALTER COLUMN "category" SET DEFAULT 'face';
