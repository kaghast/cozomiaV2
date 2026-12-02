-- ADR-057: customer requests (Hesabım → Taleplerim) as a form type with status, replies and rating.
CREATE TYPE "SupportRequestStatus" AS ENUM ('AWAITING_REPLY', 'ANSWERED', 'RESOLVED');

ALTER TABLE "form_submissions"
    ADD COLUMN "user_id" UUID,
    ADD COLUMN "request_status" "SupportRequestStatus",
    ADD COLUMN "answered_at" TIMESTAMPTZ(3),
    ADD COLUMN "resolved_at" TIMESTAMPTZ(3),
    ADD COLUMN "rating" INTEGER,
    ADD COLUMN "rating_comment" VARCHAR(1000),
    ADD CONSTRAINT "form_submissions_rating_check" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5),
    ADD CONSTRAINT "form_submissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "form_submissions_user_id_created_at_idx" ON "form_submissions"("user_id", "created_at" DESC);
CREATE INDEX "form_submissions_request_status_idx" ON "form_submissions"("request_status");

CREATE TABLE "form_submission_replies" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "author_id" UUID,
    "from_staff" BOOLEAN NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_submission_replies_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "form_submission_replies_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "form_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "form_submission_replies_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "form_submission_replies_submission_id_created_at_idx" ON "form_submission_replies"("submission_id", "created_at");

-- The request form type itself (the API also creates it on first use).
INSERT INTO "form_definitions" ("id", "key", "title", "success_message", "is_active", "created_at", "updated_at")
VALUES (gen_random_uuid(), 'support-request', 'Müşteri talebi', 'Talebiniz alındı. Yanıtımızı Hesabım → Taleplerim sayfasından takip edebilirsiniz.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
