-- CreateTable
CREATE TABLE "MedicalRecordImage" (
    "recordId" INTEGER NOT NULL,
    "imageId" INTEGER NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MedicalRecordImage_pkey" PRIMARY KEY ("recordId","imageId")
);

-- CreateIndex
CREATE INDEX "MedicalRecordImage_imageId_idx" ON "MedicalRecordImage"("imageId");

-- AddForeignKey
ALTER TABLE "MedicalRecordImage" ADD CONSTRAINT "MedicalRecordImage_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalRecordImage" ADD CONSTRAINT "MedicalRecordImage_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "PatientImage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
