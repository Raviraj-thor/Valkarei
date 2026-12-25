-- CreateTable
CREATE TABLE "PageLayout" (
    "id" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "customId" TEXT,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "defaultFor" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PageLayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LayoutSection" (
    "layoutId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "columns" INTEGER NOT NULL,

    CONSTRAINT "LayoutSection_pkey" PRIMARY KEY ("layoutId","position")
);

-- CreateTable
CREATE TABLE "LayoutFieldPlacement" (
    "layoutId" TEXT NOT NULL,
    "sectionIndex" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "column" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL,
    "readOnly" BOOLEAN NOT NULL,
    "visible" BOOLEAN NOT NULL,

    CONSTRAINT "LayoutFieldPlacement_pkey" PRIMARY KEY ("layoutId","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "PageLayout_defaultFor_key" ON "PageLayout"("defaultFor");

-- CreateIndex
CREATE UNIQUE INDEX "PageLayout_objectKey_name_key" ON "PageLayout"("objectKey", "name");

-- CreateIndex
CREATE UNIQUE INDEX "LayoutFieldPlacement_layoutId_sectionIndex_position_key" ON "LayoutFieldPlacement"("layoutId", "sectionIndex", "position");

-- AddForeignKey
ALTER TABLE "PageLayout" ADD CONSTRAINT "PageLayout_customId_fkey" FOREIGN KEY ("customId") REFERENCES "CustomObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LayoutSection" ADD CONSTRAINT "LayoutSection_layoutId_fkey" FOREIGN KEY ("layoutId") REFERENCES "PageLayout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LayoutFieldPlacement" ADD CONSTRAINT "LayoutFieldPlacement_layoutId_sectionIndex_fkey" FOREIGN KEY ("layoutId", "sectionIndex") REFERENCES "LayoutSection"("layoutId", "position") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PageLayout" ADD CONSTRAINT "valid_assignment" CHECK (
  ("customId" IS NULL AND "objectKey" IN ('leads','accounts','contacts','opportunities'))
  OR ("customId" IS NOT NULL AND "customId" = "objectKey")
), ADD CONSTRAINT "active_default" CHECK ("defaultFor" IS NULL OR ("active" AND "defaultFor" = "objectKey"));
ALTER TABLE "LayoutSection" ADD CHECK ("columns" IN (1,2));
ALTER TABLE "LayoutFieldPlacement" ADD CHECK ("column" IN (1,2));
