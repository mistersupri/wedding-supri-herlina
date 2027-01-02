-- CreateTable
CREATE TABLE "GuestCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuestCategory_name_key" ON "GuestCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "GuestCategory_token_key" ON "GuestCategory"("token");
