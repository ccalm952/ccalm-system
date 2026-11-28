-- 胶原蛋白 → 分期植骨；去掉「无需植骨」
UPDATE "ImplantTooth"
SET abutment = NULL,
    graft = '分期植骨'
WHERE abutment = '胶原蛋白';

UPDATE "ImplantTooth"
SET graft = NULL
WHERE graft = '无需植骨';
