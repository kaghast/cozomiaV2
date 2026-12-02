-- ADR-059: ad traffic. Keyword/ad content from UTM tags and the Google Ads click id (gclid,
-- gbraid, wbraid) of the landing page, stored on the session like the other UTM fields.
ALTER TABLE "visitor_sessions"
  ADD COLUMN "utm_term" VARCHAR(150),
  ADD COLUMN "utm_content" VARCHAR(150),
  ADD COLUMN "ad_click_type" VARCHAR(10),
  ADD COLUMN "ad_click_id" VARCHAR(255);
