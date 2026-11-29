-- AlterTable
ALTER TABLE "navigation_items" ADD COLUMN     "description" VARCHAR(160),
ADD COLUMN     "parent_id" UUID,
ADD COLUMN     "style" VARCHAR(16) NOT NULL DEFAULT 'DEFAULT';

-- CreateIndex
CREATE INDEX "navigation_items_parent_id_idx" ON "navigation_items"("parent_id");

-- AddForeignKey
ALTER TABLE "navigation_items" ADD CONSTRAINT "navigation_items_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "navigation_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
