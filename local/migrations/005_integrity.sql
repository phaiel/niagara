-- 005: the database refuses what the collectors already avoid. Idempotent; runs on every start after 001-004.
-- drizzle/0002_integrity.sql is the hosted twin; tests/contract-vectors.json#storage runs against both.

-- A good or estimated reading carries exactly one value. 001 already caps every row at one.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'observation_value_present') THEN
    UPDATE observation SET quality = 'invalid'
    WHERE quality IN ('good', 'estimated') AND num_nonnulls(value_number, value_bool, value_text) = 0;
    ALTER TABLE observation ADD CONSTRAINT observation_value_present
      CHECK (quality NOT IN ('good', 'estimated') OR num_nonnulls(value_number, value_bool, value_text) = 1);
  END IF;
  -- Rules that need a second table (medium, direction, same asset) stay in model_rules.py.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'connection_edge_unique') THEN
    ALTER TABLE connection ADD CONSTRAINT connection_edge_unique UNIQUE (from_port, to_port, kind);
  END IF;
END $$;

-- Same tie-break as the hosted engine: newest time, then newest receipt, then source ID.
CREATE OR REPLACE VIEW latest_observation AS
SELECT s.id AS signal_id, o.source_id, o.time, o.source_time, o.received_at,
       o.value_number, o.value_bool, o.value_text, o.quality
FROM signal s
CROSS JOIN LATERAL (
  SELECT source_id, time, source_time, received_at, value_number, value_bool, value_text, quality
  FROM observation
  WHERE observation.signal_id = s.id
  ORDER BY time DESC, received_at DESC, source_id DESC
  LIMIT 1
) o;

-- Written on every model change and never read; model_configuration.revision is the counter in use.
DROP TABLE IF EXISTS model_revision;
