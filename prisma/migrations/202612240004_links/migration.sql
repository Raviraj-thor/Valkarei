-- CreateEnum
CREATE TYPE "RelationKind" AS ENUM ('LOOKUP', 'MASTER_DETAIL');

-- CreateEnum
CREATE TYPE "DeletionPolicy" AS ENUM ('RESTRICT', 'SET_NULL');

-- CreateTable
CREATE TABLE "Relationship" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "targetId" TEXT,
    "label" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" "RelationKind" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "multiple" BOOLEAN NOT NULL DEFAULT true,
    "policy" "DeletionPolicy" NOT NULL DEFAULT 'RESTRICT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Relationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordLink" (
    "relationshipId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "parentId" TEXT,
    "accountId" TEXT,
    "contactId" TEXT,
    "leadId" TEXT,
    "opportunityId" TEXT,

    CONSTRAINT "RecordLink_pkey" PRIMARY KEY ("relationshipId","childId")
);

-- CreateIndex
CREATE INDEX "Relationship_target_enabled_idx" ON "Relationship"("target", "enabled");

-- CreateIndex
CREATE INDEX "Relationship_targetId_idx" ON "Relationship"("targetId");

-- CreateIndex
CREATE UNIQUE INDEX "Relationship_sourceId_key_key" ON "Relationship"("sourceId", "key");

-- CreateIndex
CREATE INDEX "RecordLink_childId_idx" ON "RecordLink"("childId");

-- CreateIndex
CREATE INDEX "RecordLink_parentId_idx" ON "RecordLink"("parentId");

-- CreateIndex
CREATE INDEX "RecordLink_leadId_idx" ON "RecordLink"("leadId");

-- CreateIndex
CREATE INDEX "RecordLink_accountId_idx" ON "RecordLink"("accountId");

-- CreateIndex
CREATE INDEX "RecordLink_contactId_idx" ON "RecordLink"("contactId");

-- CreateIndex
CREATE INDEX "RecordLink_opportunityId_idx" ON "RecordLink"("opportunityId");

-- AddForeignKey
ALTER TABLE "Relationship" ADD CONSTRAINT "Relationship_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "CustomObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relationship" ADD CONSTRAINT "Relationship_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "CustomObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordLink" ADD CONSTRAINT "RecordLink_relationshipId_fkey" FOREIGN KEY ("relationshipId") REFERENCES "Relationship"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordLink" ADD CONSTRAINT "RecordLink_childId_fkey" FOREIGN KEY ("childId") REFERENCES "CrmRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordLink" ADD CONSTRAINT "RecordLink_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "CrmRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordLink" ADD CONSTRAINT "RecordLink_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordLink" ADD CONSTRAINT "RecordLink_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordLink" ADD CONSTRAINT "RecordLink_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordLink" ADD CONSTRAINT "RecordLink_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RecordLink" ADD CONSTRAINT "one_target" CHECK (num_nonnulls("accountId","contactId","leadId","opportunityId","parentId") = 1);
ALTER TABLE "Relationship" ADD CONSTRAINT "valid_policy" CHECK (("kind" <> 'MASTER_DETAIL' OR required) AND (NOT required OR policy = 'RESTRICT'));
ALTER TABLE "Relationship" ADD CONSTRAINT "valid_target" CHECK ("sourceId" <> target AND (("targetId" IS NOT NULL AND "targetId" = target) OR ("targetId" IS NULL AND target IN ('accounts','contacts','leads','opportunities'))));
