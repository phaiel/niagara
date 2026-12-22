CREATE EXTENSION IF NOT EXISTS timescaledb;

-- Stable physical identity is separate from signal identity and data provenance.
CREATE TABLE IF NOT EXISTS source (
  id text PRIMARY KEY, label text NOT NULL, kind text NOT NULL,
  last_ok timestamptz, last_error text, last_contact timestamptz
);
CREATE TABLE IF NOT EXISTS asset (
  id text PRIMARY KEY, name text NOT NULL, kind text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb, provisional boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS port (
  id text PRIMARY KEY, asset_id text NOT NULL REFERENCES asset(id),
  name text NOT NULL, medium text NOT NULL CHECK(medium IN ('water','control','telemetry')),
  direction text NOT NULL CHECK(direction IN ('in','out','bidirectional'))
);
CREATE TABLE IF NOT EXISTS connection (
  id text PRIMARY KEY, from_port text NOT NULL REFERENCES port(id), to_port text NOT NULL REFERENCES port(id),
  kind text NOT NULL CHECK(kind IN ('supply','return','control','measurement')),
  provisional boolean NOT NULL DEFAULT true, meta jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS room (
  id text PRIMARY KEY, name text NOT NULL, floor text, meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  provisional boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS zone (
  id text PRIMARY KEY, name text NOT NULL, room_id text REFERENCES room(id), manifold_id text REFERENCES asset(id),
  thermostat_id text REFERENCES asset(id), valve_id text REFERENCES asset(id),
  meta jsonb NOT NULL DEFAULT '{}'::jsonb, provisional boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS signal (
  id text PRIMARY KEY, asset_id text REFERENCES asset(id), zone_id text REFERENCES zone(id),
  label text NOT NULL, data_type text NOT NULL CHECK(data_type IN ('number','boolean','text')),
  unit text, expected_seconds integer NOT NULL DEFAULT 120 CHECK(expected_seconds > 0),
  source_id text REFERENCES source(id), binding jsonb NOT NULL DEFAULT '{}'::jsonb,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS observation (
  time timestamptz NOT NULL, signal_id text NOT NULL REFERENCES signal(id), source_id text NOT NULL REFERENCES source(id),
  source_time timestamptz, received_at timestamptz NOT NULL DEFAULT now(), value_number double precision,
  value_bool boolean, value_text text, quality text NOT NULL CHECK(quality IN ('good','stale','invalid','estimated')),
  CHECK(num_nonnulls(value_number,value_bool,value_text) <= 1), PRIMARY KEY(time,signal_id,source_id)
);
SELECT create_hypertable('observation','time',if_not_exists=>TRUE,chunk_time_interval=>INTERVAL '7 days');
CREATE INDEX IF NOT EXISTS observation_latest ON observation(signal_id,time DESC);
CREATE TABLE IF NOT EXISTS state_event (
  id bigserial PRIMARY KEY, time timestamptz NOT NULL, signal_id text REFERENCES signal(id),
  kind text NOT NULL, prior jsonb, state jsonb, source_id text REFERENCES source(id),
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS state_event_time ON state_event(time DESC);
CREATE TABLE IF NOT EXISTS firing_cycle (
  id bigserial PRIMARY KEY, start_time timestamptz NOT NULL, stop_time timestamptz,
  duration_seconds double precision, completeness text NOT NULL CHECK(completeness IN ('observed','partial','gap')),
  outside_f double precision, UNIQUE(start_time)
);
CREATE INDEX IF NOT EXISTS firing_cycle_start ON firing_cycle(start_time DESC);
-- Most recent good or bad observation is intentionally visible; no stale value is silently promoted.
CREATE OR REPLACE VIEW latest_observation AS
SELECT DISTINCT ON (signal_id) signal_id,source_id,time,source_time,received_at,
 value_number,value_bool,value_text,quality
FROM observation ORDER BY signal_id,time DESC,received_at DESC;

CREATE TABLE IF NOT EXISTS model_revision(id integer PRIMARY KEY CHECK(id=1), revision bigint NOT NULL DEFAULT 1);
INSERT INTO model_revision(id) VALUES(1) ON CONFLICT DO NOTHING;
