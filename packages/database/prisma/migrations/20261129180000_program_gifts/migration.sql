-- AlterEnum
ALTER TYPE "EnrollmentSource" ADD VALUE 'GIFT';

-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "gift_of_id" UUID;

-- CreateTable
CREATE TABLE "program_gifts" (
    "program_id" UUID NOT NULL,
    "gift_program_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "program_gifts_pkey" PRIMARY KEY ("program_id","gift_program_id")
);

-- CreateIndex
CREATE INDEX "program_gifts_gift_program_id_idx" ON "program_gifts"("gift_program_id");

-- CreateIndex
CREATE INDEX "enrollments_gift_of_id_idx" ON "enrollments"("gift_of_id");

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_gift_of_id_fkey" FOREIGN KEY ("gift_of_id") REFERENCES "enrollments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "program_gifts" ADD CONSTRAINT "program_gifts_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "program_gifts" ADD CONSTRAINT "program_gifts_gift_program_id_fkey" FOREIGN KEY ("gift_program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
