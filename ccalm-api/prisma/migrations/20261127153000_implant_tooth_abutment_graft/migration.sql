-- 覆盖螺丝/愈合帽、植骨独立字段；旧 toothRemark 原样迁到 abutment，graft 留空
ALTER TABLE "ImplantTooth" ADD COLUMN "abutment" TEXT;
ALTER TABLE "ImplantTooth" ADD COLUMN "graft" TEXT;

UPDATE "ImplantTooth"
SET "abutment" = "toothRemark"
WHERE "toothRemark" IS NOT NULL;

ALTER TABLE "ImplantTooth" DROP COLUMN "toothRemark";
