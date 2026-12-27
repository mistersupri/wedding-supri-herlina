-- AlterTable
ALTER TABLE "Invitation" ADD COLUMN "singleDevice" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "InvitedGuest" ADD COLUMN "deviceId" TEXT NOT NULL DEFAULT '',
ADD COLUMN "deviceBoundAt" TIMESTAMP(3);
