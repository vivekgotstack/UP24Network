CREATE TABLE youtube_feed_preferences (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    display_limit SMALLINT NOT NULL CHECK (display_limit BETWEEN 1 AND 9),
    overrides JSONB NOT NULL CHECK (jsonb_typeof(overrides) = 'array'),
    version BIGINT NOT NULL DEFAULT 0
);

INSERT INTO youtube_feed_preferences (id, display_limit, overrides) VALUES (1, 3, '[]');

UPDATE automation_job
SET name = 'YouTube channel feed', last_result = 'Refresh the channel feed to cache recent uploads.',
    next_run_at = CURRENT_TIMESTAMP
WHERE job_key = 'youtube';
