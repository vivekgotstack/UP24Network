-- Old readings use a different index and cannot be relabelled as CPCB data.
DELETE FROM air_quality_reading;

ALTER TABLE air_quality_reading
    DROP COLUMN aqi,
    DROP COLUMN provider,
    ADD COLUMN stations JSONB NOT NULL CHECK (jsonb_typeof(stations) = 'array');

UPDATE automation_job
SET name = 'CPCB air quality', next_run_at = CURRENT_TIMESTAMP,
    last_result = 'Set CPCB_API_KEY to fetch official station readings.'
WHERE job_key = 'aqi';
