-- CreateTable
CREATE TABLE "PatientImage" (
    "id" SERIAL NOT NULL,
    "patientId" INTEGER NOT NULL,
    "visitId" INTEGER,
    "category" TEXT NOT NULL DEFAULT 'other',
    "takenDate" TEXT NOT NULL,
    "takenTime" TEXT NOT NULL DEFAULT '',
    "originalName" TEXT NOT NULL DEFAULT '',
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "remark" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PatientImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PatientImage_storageKey_key" ON "PatientImage"("storageKey");

-- CreateIndex
CREATE INDEX "PatientImage_patientId_takenDate_idx" ON "PatientImage"("patientId", "takenDate");

-- CreateIndex
CREATE INDEX "PatientImage_patientId_category_idx" ON "PatientImage"("patientId", "category");

-- CreateIndex
CREATE INDEX "PatientImage_visitId_idx" ON "PatientImage"("visitId");

-- AddForeignKey
ALTER TABLE "PatientImage" ADD CONSTRAINT "PatientImage_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientImage" ADD CONSTRAINT "PatientImage_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "PatientVisit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
