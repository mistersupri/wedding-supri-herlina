-- Institution / company name of an invited guest
ALTER TABLE "InvitedGuest" ADD COLUMN "organization" TEXT NOT NULL DEFAULT '';
