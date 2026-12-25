-- CreateEnum
CREATE TYPE "BuilderKind" AS ENUM ('HOME', 'RECORD', 'LIST', 'APP');

-- CreateTable
CREATE TABLE "BuilderPage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "BuilderKind" NOT NULL,
    "target" TEXT,
    "customId" TEXT,
    "draft" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "slot" TEXT,
    "liveVersion" INTEGER,
    "createdBy" TEXT NOT NULL,
    "modifiedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuilderPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuilderRelease" (
    "pageId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedBy" TEXT NOT NULL,

    CONSTRAINT "BuilderRelease_pkey" PRIMARY KEY ("pageId","version")
);

-- CreateIndex
CREATE UNIQUE INDEX "BuilderPage_slot_key" ON "BuilderPage"("slot");

-- CreateIndex
CREATE INDEX "BuilderPage_kind_target_idx" ON "BuilderPage"("kind", "target");

-- CreateIndex
CREATE INDEX "BuilderPage_updatedAt_idx" ON "BuilderPage"("updatedAt");

-- AddForeignKey
ALTER TABLE "BuilderPage" ADD CONSTRAINT "BuilderPage_customId_fkey" FOREIGN KEY ("customId") REFERENCES "CustomObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuilderPage" ADD CONSTRAINT "BuilderPage_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuilderPage" ADD CONSTRAINT "BuilderPage_modifiedBy_fkey" FOREIGN KEY ("modifiedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuilderRelease" ADD CONSTRAINT "BuilderRelease_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "BuilderPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuilderRelease" ADD CONSTRAINT "BuilderRelease_activatedBy_fkey" FOREIGN KEY ("activatedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BuilderPage" ADD CHECK (("slot" IS NULL) = ("liveVersion" IS NULL)),
ADD CHECK (("kind" IN ('HOME','APP') AND "target" IS NULL AND "customId" IS NULL) OR
("kind" IN ('LIST','RECORD') AND "target" IS NOT NULL AND
(("customId" IS NULL AND "target" IN ('accounts','contacts','opportunities','leads')) OR ("customId" IS NOT NULL AND "target"="customId"))));
ALTER TABLE "BuilderPage" ADD CONSTRAINT "active_snapshot" FOREIGN KEY ("id","liveVersion") REFERENCES "BuilderRelease"("pageId","version") DEFERRABLE INITIALLY DEFERRED;
