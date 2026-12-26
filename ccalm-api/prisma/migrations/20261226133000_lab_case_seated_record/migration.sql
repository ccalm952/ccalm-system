-- AlterTable
ALTER TABLE "LabCase" ADD COLUMN "seatedRecordId" INTEGER;

-- CreateIndex
CREATE INDEX "LabCase_seatedRecordId_idx" ON "LabCase"("seatedRecordId");

-- AddForeignKey
ALTER TABLE "LabCase" ADD CONSTRAINT "LabCase_seatedRecordId_fkey" FOREIGN KEY ("seatedRecordId") REFERENCES "MedicalRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
