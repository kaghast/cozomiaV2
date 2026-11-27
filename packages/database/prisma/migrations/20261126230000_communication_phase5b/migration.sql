-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('SENT', 'ACCEPTED', 'DISMISSED', 'EXPIRED');

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "external_id" VARCHAR(128);

-- CreateTable
CREATE TABLE "chat_invitation_rules" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "delay_seconds" INTEGER NOT NULL DEFAULT 20,
    "page_patterns" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "min_page_views" INTEGER NOT NULL DEFAULT 1,
    "returning_only" BOOLEAN NOT NULL DEFAULT false,
    "message" VARCHAR(300) NOT NULL,
    "max_per_day" INTEGER NOT NULL DEFAULT 1,
    "cooldown_hours" INTEGER NOT NULL DEFAULT 24,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chat_invitation_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_invitations" (
    "id" UUID NOT NULL,
    "rule_id" UUID,
    "visitor_id" UUID NOT NULL,
    "sent_by_id" UUID,
    "message" VARCHAR(300) NOT NULL,
    "path" VARCHAR(500),
    "status" "InvitationStatus" NOT NULL DEFAULT 'SENT',
    "conversation_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(3),

    CONSTRAINT "chat_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_templates" (
    "id" UUID NOT NULL,
    "external_id" VARCHAR(64),
    "name" VARCHAR(512) NOT NULL,
    "language" VARCHAR(16) NOT NULL,
    "category" VARCHAR(32) NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "body" TEXT NOT NULL,
    "param_count" INTEGER NOT NULL DEFAULT 0,
    "components" JSONB NOT NULL,
    "synced_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" VARCHAR(1000) NOT NULL,
    "p256dh" VARCHAR(200) NOT NULL,
    "auth" VARCHAR(100) NOT NULL,
    "user_agent" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "iys_syncs" (
    "consent_record_id" UUID NOT NULL,
    "type" VARCHAR(10) NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "transaction_id" VARCHAR(100),
    "error" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMPTZ(3),

    CONSTRAINT "iys_syncs_pkey" PRIMARY KEY ("consent_record_id")
);

-- CreateIndex
CREATE INDEX "chat_invitations_visitor_id_created_at_idx" ON "chat_invitations"("visitor_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "chat_invitations_rule_id_created_at_idx" ON "chat_invitations"("rule_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_templates_name_language_key" ON "whatsapp_templates"("name", "language");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- CreateIndex
CREATE INDEX "iys_syncs_status_created_at_idx" ON "iys_syncs"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "messages_external_id_key" ON "messages"("external_id");

-- AddForeignKey
ALTER TABLE "chat_invitations" ADD CONSTRAINT "chat_invitations_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "chat_invitation_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_invitations" ADD CONSTRAINT "chat_invitations_sent_by_id_fkey" FOREIGN KEY ("sent_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

