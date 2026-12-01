-- ADR-049: the blog is removed (posts, translations, categories/tags and their revision history);
-- Labs projects become a CMS collection kind.

-- Labs projects
ALTER TYPE "CollectionKind" ADD VALUE 'LABS_PROJECT';

-- Blog revision history: content_revisions is append-only, so its trigger is paused only for this
-- one-off removal of POST snapshots and restored right after.
ALTER TABLE "content_revisions" DISABLE TRIGGER "content_revisions_append_only";
DELETE FROM "content_revisions" WHERE "entity_type" = 'POST';
ALTER TABLE "content_revisions" ENABLE TRIGGER "content_revisions_append_only";

CREATE TYPE "RevisionEntity_new" AS ENUM ('PAGE');
ALTER TABLE "content_revisions" ALTER COLUMN "entity_type" TYPE "RevisionEntity_new" USING ("entity_type"::text::"RevisionEntity_new");
ALTER TYPE "RevisionEntity" RENAME TO "RevisionEntity_old";
ALTER TYPE "RevisionEntity_new" RENAME TO "RevisionEntity";
DROP TYPE "public"."RevisionEntity_old";

-- Menu links to the blog and “latest posts” page sections (drafts; published snapshots simply skip them)
DELETE FROM "navigation_items" WHERE "url" = '/blog' OR "url" LIKE '/blog/%' OR "url" LIKE '/blog?%';
DELETE FROM "page_blocks" WHERE "type" = 'POST_LIST';

-- Blog tables
ALTER TABLE "post_categories" DROP CONSTRAINT "post_categories_post_id_fkey";
ALTER TABLE "post_categories" DROP CONSTRAINT "post_categories_taxonomy_id_fkey";
ALTER TABLE "post_tags" DROP CONSTRAINT "post_tags_post_id_fkey";
ALTER TABLE "post_tags" DROP CONSTRAINT "post_tags_taxonomy_id_fkey";
ALTER TABLE "post_translations" DROP CONSTRAINT "post_translations_post_id_fkey";
ALTER TABLE "posts" DROP CONSTRAINT "posts_author_id_fkey";
ALTER TABLE "posts" DROP CONSTRAINT "posts_cover_media_id_fkey";
ALTER TABLE "taxonomy_translations" DROP CONSTRAINT "taxonomy_translations_taxonomy_id_fkey";
DROP TABLE "post_categories";
DROP TABLE "post_tags";
DROP TABLE "post_translations";
DROP TABLE "posts";
DROP TABLE "taxonomies";
DROP TABLE "taxonomy_translations";
DROP TYPE "TaxonomyKind";
