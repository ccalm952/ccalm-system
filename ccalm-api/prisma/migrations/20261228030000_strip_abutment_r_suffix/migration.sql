-- 愈合帽型号去掉 R：505R → 505
UPDATE "ImplantTooth"
SET abutment = regexp_replace(abutment, '[Rr]$', '')
WHERE abutment ~ '^[0-9]+[Rr]$';
