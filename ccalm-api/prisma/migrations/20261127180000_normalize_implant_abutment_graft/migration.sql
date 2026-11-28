-- 种植牙位 abutment / graft 脏文本规范化（一次性改库，代码不再解析）

-- 1) 成基、愈合基台清掉
UPDATE "ImplantTooth"
SET abutment = NULL
WHERE abutment IN ('成基', '愈合基台');

-- 2) 「愈合帽」统一为「愈合基台」
UPDATE "ImplantTooth"
SET abutment = '愈合基台'
WHERE abutment = '愈合帽'
   OR abutment LIKE '愈合帽%';

-- 3) 含内提/外提/植骨/骨粉 → graft=同期植骨，abutment 只留覆盖螺丝或型号数字
-- 3a) 覆盖 + 内提/外提/植骨/骨粉
UPDATE "ImplantTooth"
SET abutment = '覆盖螺丝',
    graft = '同期植骨'
WHERE abutment IN (
  '覆盖+内提',
  '内提+覆盖',
  '覆盖+外提',
  '覆盖+植骨',
  '植骨+覆盖',
  '覆盖+内提+植骨',
  '内提+覆盖+植骨',
  '内提+植骨+覆盖',
  '覆盖+0.25骨粉'
);

-- 3b) 纯内提/外提/植骨 → 只写 graft
UPDATE "ImplantTooth"
SET abutment = NULL,
    graft = '同期植骨'
WHERE abutment IN ('内提', '外提', '植骨');

-- 3c) 基台+骨粉 → graft，基台清掉
UPDATE "ImplantTooth"
SET abutment = NULL,
    graft = '同期植骨'
WHERE abutment = '基台+骨粉';

-- 3d) 型号+植骨（如 507R+植骨）→ 数字型号 + 同期植骨
UPDATE "ImplantTooth"
SET abutment = regexp_replace(split_part(abutment, '+', 1), '[A-Za-z]+', '', 'g'),
    graft = '同期植骨'
WHERE abutment ~ '^[0-9]+[A-Za-z]*\+.*植骨';

-- 4) 覆盖 → 覆盖螺丝
UPDATE "ImplantTooth"
SET abutment = '覆盖螺丝'
WHERE abutment = '覆盖';

-- 5) 愈合帽型号去字母：507R / 407M → 507 / 407
UPDATE "ImplantTooth"
SET abutment = regexp_replace(abutment, '[A-Za-z]+', '', 'g')
WHERE abutment ~ '^[0-9]+[A-Za-z]+$';
