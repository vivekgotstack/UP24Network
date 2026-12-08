-- Existing unclassified uploads remain in the library until an article purge
-- identifies them or an administrator explicitly removes them.
ALTER TABLE media_asset ADD COLUMN keep_in_library BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN orphan_cleanup_after TIMESTAMPTZ,
    ADD COLUMN reused_at TIMESTAMPTZ;
ALTER TABLE video_asset ADD COLUMN keep_in_library BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN orphan_cleanup_after TIMESTAMPTZ;

CREATE INDEX media_orphan_cleanup_idx ON media_asset(orphan_cleanup_after, id)
    WHERE NOT keep_in_library AND orphan_cleanup_after IS NOT NULL;
CREATE INDEX video_orphan_cleanup_idx ON video_asset(orphan_cleanup_after, id)
    WHERE NOT keep_in_library AND orphan_cleanup_after IS NOT NULL AND state IN ('READY','DELETING');

ALTER TABLE media_pending_deletion ADD COLUMN deletion_token UUID NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN object_deleted BOOLEAN NOT NULL DEFAULT FALSE;
