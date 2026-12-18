-- CreateTable
CREATE TABLE "LabCase" (
    "id" SERIAL NOT NULL,
    "patientId" INTEGER NOT NULL,
    "impressRecordId" INTEGER,
    "impressVisitId" INTEGER,
    "teeth" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'fixed',
    "status" TEXT NOT NULL DEFAULT 'pending_send',
    "impressedAt" TEXT NOT NULL,
    "sentAt" TEXT,
    "returnedAt" TEXT,
    "seatedAt" TEXT,
    "labName" TEXT NOT NULL DEFAULT '',
    "labOrderNo" TEXT NOT NULL DEFAULT '',
    "expectedReturnDate" TEXT,
    "doctor" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabCase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabCase_patientId_status_idx" ON "LabCase"("patientId", "status");

-- CreateIndex
CREATE INDEX "LabCase_status_impressedAt_idx" ON "LabCase"("status", "impressedAt");

-- CreateIndex
CREATE INDEX "LabCase_impressRecordId_idx" ON "LabCase"("impressRecordId");

-- AddForeignKey
ALTER TABLE "LabCase" ADD CONSTRAINT "LabCase_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabCase" ADD CONSTRAINT "LabCase_impressRecordId_fkey" FOREIGN KEY ("impressRecordId") REFERENCES "MedicalRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
