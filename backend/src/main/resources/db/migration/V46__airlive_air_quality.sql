-- Latest-only snapshots from the previous feed use a different measurement contract.
DELETE FROM air_quality_reading;

ALTER TABLE air_quality_reading RENAME COLUMN observed_at TO updated_at;
ALTER TABLE air_quality_reading
    DROP COLUMN stations,
    ADD COLUMN aqi SMALLINT NOT NULL CHECK (aqi BETWEEN 0 AND 10000),
    ADD COLUMN pm25 NUMERIC(6,1) CHECK (pm25 BETWEEN 0 AND 10000),
    ADD COLUMN method TEXT NOT NULL CHECK (method IN ('GROUND_STATIONS', 'ATMOSPHERIC_MODEL'));

UPDATE automation_job
SET name = 'AirLive air quality', enabled = TRUE, running = FALSE, lease_token = NULL,
    failure_count = 0, next_run_at = CURRENT_TIMESTAMP, last_result = 'Waiting for the first AirLive refresh.'
WHERE job_key = 'aqi';
