CREATE TYPE "FlowType" AS ENUM ('RECORD', 'SCHEDULED', 'MANUAL', 'SCREEN');

CREATE TYPE "RunState" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED');

CREATE TABLE "Flow" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "FlowType" NOT NULL,
    "target" TEXT NOT NULL,
    "customId" TEXT,
    "draft" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "active" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "creatorId" TEXT NOT NULL,
    "modifierId" TEXT NOT NULL,

    CONSTRAINT "Flow_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FlowVersion" (
    "flowId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "authorId" TEXT NOT NULL,
    "published" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlowVersion_pkey" PRIMARY KEY ("flowId","version")
);

CREATE TABLE "FlowSchedule" (
    "flowId" TEXT NOT NULL,
    "nextAt" TIMESTAMP(3),
    "minutes" INTEGER NOT NULL,
    "cursor" TEXT,

    CONSTRAINT "FlowSchedule_pkey" PRIMARY KEY ("flowId")
);

CREATE TABLE "FlowExecution" (
    "id" TEXT NOT NULL,
    "flowId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "actorId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "state" "RunState" NOT NULL DEFAULT 'QUEUED',
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readyAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "retries" INTEGER NOT NULL DEFAULT 0,
    "steps" TEXT[],
    "reason" TEXT,
    "payload" JSONB,

    CONSTRAINT "FlowExecution_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FlowItem" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "done" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FlowItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Flow_type_target_active_idx" ON "Flow"("type", "target", "active");

CREATE INDEX "FlowSchedule_nextAt_idx" ON "FlowSchedule"("nextAt");

CREATE INDEX "FlowExecution_state_readyAt_idx" ON "FlowExecution"("state", "readyAt");

CREATE INDEX "FlowExecution_flowId_queuedAt_idx" ON "FlowExecution"("flowId", "queuedAt");

CREATE UNIQUE INDEX "FlowExecution_flowId_eventKey_key" ON "FlowExecution"("flowId", "eventKey");

CREATE INDEX "FlowItem_userId_kind_createdAt_idx" ON "FlowItem"("userId", "kind", "createdAt");

ALTER TABLE "Flow" ADD CONSTRAINT "Flow_customId_fkey" FOREIGN KEY ("customId") REFERENCES "CustomObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Flow" ADD CONSTRAINT "Flow_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Flow" ADD CONSTRAINT "Flow_modifierId_fkey" FOREIGN KEY ("modifierId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FlowVersion" ADD CONSTRAINT "FlowVersion_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES "Flow"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FlowVersion" ADD CONSTRAINT "FlowVersion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FlowSchedule" ADD CONSTRAINT "FlowSchedule_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES "Flow"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FlowExecution" ADD CONSTRAINT "FlowExecution_flowId_version_fkey" FOREIGN KEY ("flowId", "version") REFERENCES "FlowVersion"("flowId", "version") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FlowExecution" ADD CONSTRAINT "FlowExecution_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FlowItem" ADD CONSTRAINT "FlowItem_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "FlowExecution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FlowItem" ADD CONSTRAINT "FlowItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Flow" ADD CONSTRAINT "active_flow_version" FOREIGN KEY ("id","active") REFERENCES "FlowVersion"("flowId","version") DEFERRABLE INITIALLY DEFERRED,
ADD CHECK (("customId" IS NULL AND "target" IN ('accounts','contacts','leads','opportunities')) OR ("customId" IS NOT NULL AND "target"="customId"));
ALTER TABLE "FlowSchedule" ADD CHECK ("minutes" BETWEEN 0 AND 525600);
ALTER TABLE "FlowItem" ADD CHECK ("kind" IN ('TASK','NOTIFICATION'));
