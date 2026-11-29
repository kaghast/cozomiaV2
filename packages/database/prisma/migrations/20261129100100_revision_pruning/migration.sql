-- Content revisions stay append-only, except that old restore points may be pruned by the
-- retention sweep (ADR-036). Published / scheduled snapshots can never be deleted or changed.
CREATE OR REPLACE FUNCTION forbid_revision_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.kind = 'RESTORE_POINT' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS content_revisions_append_only ON "content_revisions";
CREATE TRIGGER content_revisions_append_only BEFORE UPDATE OR DELETE ON "content_revisions"
  FOR EACH ROW EXECUTE FUNCTION forbid_revision_change();
