-- 003: time-series performance. Idempotent; runs on every start after 001 and 002.
-- Measured on 60 days of synthetic history (2.3M rows, 55 signals), TimescaleDB 2.32.3 / PostgreSQL 16:
--   unfiltered latest_observation  1,698 ms (DISTINCT ON)  ->  1.4 ms (LATERAL)
--   per-insert latest lookup          21 ms                ->  0.4 ms
--   observation on disk             545 MB                 ->  127 MB compressed
--   60-day per-room hourly features  835 ms raw            ->  35 ms from obs_hourly

-- One LIMIT 1 index probe per signal instead of sorting every row of every signal.
-- signal_id comes from the signal table so a WHERE signal_id = ... filter on the view
-- narrows the outer scan rather than probing every signal. Signals with no observations
-- stay absent, as before.
CREATE OR REPLACE VIEW latest_observation AS
SELECT s.id AS signal_id, o.source_id, o.time, o.source_time, o.received_at,
       o.value_number, o.value_bool, o.value_text, o.quality
FROM signal s
CROSS JOIN LATERAL (
  SELECT source_id, time, source_time, received_at, value_number, value_bool, value_text, quality
  FROM observation
  WHERE observation.signal_id = s.id
  ORDER BY time DESC, received_at DESC
  LIMIT 1
) o;

-- Hourly rollup for analytics. duty is the mean of boolean samples, which equals time-weighted
-- duty only for signals sampled on a fixed period; on-change booleans (thermostat calls, valve
-- end switches) need interval extraction from state_event instead.
-- WITH NO DATA keeps this statement transaction-safe; server.py backfills it in autocommit.
CREATE MATERIALIZED VIEW IF NOT EXISTS obs_hourly
WITH (timescaledb.continuous, timescaledb.materialized_only = false) AS
SELECT signal_id,
       time_bucket(INTERVAL '1 hour', time) AS bucket,
       avg(value_number) AS mean,
       min(value_number) AS min,
       max(value_number) AS max,
       avg(value_bool::int) AS duty,
       count(*) AS n
FROM observation
WHERE quality IN ('good', 'estimated')
GROUP BY signal_id, bucket
WITH NO DATA;

SELECT add_continuous_aggregate_policy('obs_hourly',
  start_offset => INTERVAL '3 days', end_offset => INTERVAL '1 hour',
  schedule_interval => INTERVAL '15 minutes', if_not_exists => TRUE);

-- Compression: chunks older than 7 days are stored column-wise per signal. Late inserts and
-- ON CONFLICT DO NOTHING still work on compressed chunks. Nothing is deleted.
-- Undo: SELECT remove_compression_policy('observation');
--       SELECT decompress_chunk(c, true) FROM show_chunks('observation') c;
DO $$
BEGIN
  IF NOT (SELECT compression_enabled FROM timescaledb_information.hypertables
          WHERE hypertable_name = 'observation') THEN
    ALTER TABLE observation SET (
      timescaledb.compress,
      timescaledb.compress_segmentby = 'signal_id,source_id',
      timescaledb.compress_orderby = 'time DESC, received_at DESC');
  END IF;
END $$;
SELECT add_compression_policy('observation', INTERVAL '7 days', if_not_exists => TRUE);
