-- CreateTable
CREATE TABLE "WhatsappSetting" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "baseUrl" TEXT NOT NULL DEFAULT '',
    "instance" TEXT NOT NULL DEFAULT '',
    "apiKey" TEXT NOT NULL DEFAULT '',
    "minDelaySec" INTEGER NOT NULL DEFAULT 30,
    "maxDelaySec" INTEGER NOT NULL DEFAULT 90,
    "batchSize" INTEGER NOT NULL DEFAULT 8,
    "batchPauseMin" INTEGER NOT NULL DEFAULT 12,
    "dailyLimit" INTEGER NOT NULL DEFAULT 40,
    "warmup" BOOLEAN NOT NULL DEFAULT true,
    "startHour" INTEGER NOT NULL DEFAULT 8,
    "endHour" INTEGER NOT NULL DEFAULT 20,
    "checkNumbers" BOOLEAN NOT NULL DEFAULT true,
    "state" TEXT NOT NULL DEFAULT 'idle',
    "pausedReason" TEXT NOT NULL DEFAULT '',
    "nextSendAt" TIMESTAMP(3),
    "sentInBatch" INTEGER NOT NULL DEFAULT 0,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WhatsappSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappBlastItem" (
    "id" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "guestName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "error" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "WhatsappBlastItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WhatsappBlastItem_status_createdAt_idx" ON "WhatsappBlastItem"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "WhatsappBlastItem" ADD CONSTRAINT "WhatsappBlastItem_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "InvitedGuest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
