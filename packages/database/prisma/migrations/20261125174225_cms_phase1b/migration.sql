-- CreateEnum
CREATE TYPE "CollectionKind" AS ENUM ('FAQ', 'TESTIMONIAL', 'EVENT', 'PROJECT', 'SERVICE');

-- AlterTable
ALTER TABLE "media" ADD COLUMN     "focal_x" SMALLINT NOT NULL DEFAULT 50,
ADD COLUMN     "focal_y" SMALLINT NOT NULL DEFAULT 50;

-- CreateTable
CREATE TABLE "collection_items" (
    "id" UUID NOT NULL,
    "kind" "CollectionKind" NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "title" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(200),
    "summary" VARCHAR(500),
    "group" VARCHAR(60),
    "cover_media_id" UUID,
    "starts_at" TIMESTAMPTZ(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "data" JSONB NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "collection_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "collection_items_kind_status_sort_order_idx" ON "collection_items"("kind", "status", "sort_order");

-- CreateIndex
CREATE INDEX "collection_items_kind_starts_at_idx" ON "collection_items"("kind", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "collection_items_kind_slug_key" ON "collection_items"("kind", "slug");

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_cover_media_id_fkey" FOREIGN KEY ("cover_media_id") REFERENCES "media"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Manual
ALTER TABLE "media" ADD CONSTRAINT media_focal_range CHECK ("focal_x" BETWEEN 0 AND 100 AND "focal_y" BETWEEN 0 AND 100);
