CREATE TABLE IF NOT EXISTS reconcile_status (
    node text PRIMARY KEY,
    finished_at timestamptz NOT NULL,
    duration_ms integer NOT NULL,
    missing integer NOT NULL,
    pending integer NOT NULL
);
-- A retired home keeps its history after an offline port release.
ALTER TABLE homes ALTER COLUMN reverse_port DROP NOT NULL;
ALTER TABLE homes ADD CONSTRAINT live_home_port CHECK (status='revoked' OR reverse_port IS NOT NULL);
