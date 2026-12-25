CREATE EXTENSION IF NOT EXISTS timescaledb;

-- One row for each thing a source said. On/off points are 1 and 0. Everything else (events, burner cycles, averages)
-- is worked out from these rows when it is asked for. Nothing deletes them.
CREATE TABLE reading (
  signal    text NOT NULL,
  at        timestamptz NOT NULL,
  value     double precision,
  quality   text NOT NULL CHECK (quality IN ('good', 'estimated', 'invalid')),
  PRIMARY KEY (signal, at),
  CHECK ((value IS NULL) = (quality = 'invalid'))
);
SELECT create_hypertable('reading', 'at', chunk_time_interval => INTERVAL '7 days');

ALTER TABLE reading SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'signal',
  timescaledb.compress_orderby = 'at DESC'
);
SELECT add_compression_policy('reading', INTERVAL '7 days');
