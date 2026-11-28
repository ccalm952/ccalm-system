-- 无植体且无螺丝/基台 → 分期植骨；有植体但无螺丝/基台的保持 abutment 为空（不补覆盖螺丝）
UPDATE "ImplantTooth"
SET graft = '分期植骨'
WHERE COALESCE(BTRIM("implantBrand"), '') = ''
  AND COALESCE(BTRIM("implantModel"), '') = ''
  AND COALESCE(BTRIM(abutment), '') = '';
