-- The guest reminder feature was removed
ALTER TABLE "InvitedGuest" DROP COLUMN "lastRemindedAt", DROP COLUMN "reminderCount";
