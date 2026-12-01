-- ADR-047: early-bird price tiers and special-day pricing rules.
ALTER TABLE "prices" ADD COLUMN "early_days" INTEGER;

CREATE TABLE "pricing_rules" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "percent" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "program_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pricing_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "pricing_rules_percent_check" CHECK ("percent" BETWEEN 1 AND 90),
    CONSTRAINT "pricing_rules_window_check" CHECK ("ends_at" > "starts_at")
);

CREATE INDEX "pricing_rules_is_active_starts_at_ends_at_idx" ON "pricing_rules"("is_active", "starts_at", "ends_at");
