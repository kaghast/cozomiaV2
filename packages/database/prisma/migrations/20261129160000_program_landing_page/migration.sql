-- AlterTable
ALTER TABLE "programs" ADD COLUMN     "landing_page_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "programs_landing_page_id_key" ON "programs"("landing_page_id");

-- AddForeignKey
ALTER TABLE "programs" ADD CONSTRAINT "programs_landing_page_id_fkey" FOREIGN KEY ("landing_page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
