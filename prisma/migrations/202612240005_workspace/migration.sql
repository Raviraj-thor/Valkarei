-- AlterTable
ALTER TABLE "CustomObject" ADD COLUMN     "demoData" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "CrmRecord" ADD COLUMN     "demoData" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "demoKey" TEXT;

-- CreateTable
CREATE TABLE "RecentView" (
    "userId" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecentView_pkey" PRIMARY KEY ("userId","module","recordId")
);

-- CreateIndex
CREATE INDEX "RecentView_userId_viewedAt_idx" ON "RecentView"("userId", "viewedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmRecord_demoKey_key" ON "CrmRecord"("demoKey");

-- AddForeignKey
ALTER TABLE "RecentView" ADD CONSTRAINT "RecentView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
