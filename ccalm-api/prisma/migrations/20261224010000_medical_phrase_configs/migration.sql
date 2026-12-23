-- 电子病历自动填充词条：按字段覆盖默认词条
CREATE TABLE "MedicalPhraseConfig" (
    "field" TEXT NOT NULL,
    "groups" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MedicalPhraseConfig_pkey" PRIMARY KEY ("field")
);
