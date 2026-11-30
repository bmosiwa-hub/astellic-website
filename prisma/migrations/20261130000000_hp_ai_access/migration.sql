-- HP-Hub AI assistant: verified visitor emails, verification codes, usage log.
CREATE TABLE "HpAiUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HpAiUser_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HpAiUser_email_key" ON "HpAiUser"("email");

CREATE TABLE "HpAiCode" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HpAiCode_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "HpAiCode_email_createdAt_idx" ON "HpAiCode"("email", "createdAt");

CREATE TABLE "HpAiQuestion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "documentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HpAiQuestion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "HpAiQuestion_userId_createdAt_idx" ON "HpAiQuestion"("userId", "createdAt");
ALTER TABLE "HpAiQuestion" ADD CONSTRAINT "HpAiQuestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "HpAiUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
