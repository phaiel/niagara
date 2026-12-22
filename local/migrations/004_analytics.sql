-- 004: analytics snapshots. Idempotent; runs on every start after 001–003.
-- The analytics package writes versioned JSON documents here (python -m niagara_analytics snapshot --database ...);
-- the API serves the latest per kind at /api/analytics_snapshots/{kind}. Simulated snapshots are never stored.
-- Rows are appended, so earlier results stay available for comparison; nothing deletes them.
CREATE TABLE IF NOT EXISTS analytics_snapshot (
    kind text NOT NULL CHECK (kind IN ('house', 'envelope', 'solar', 'rooms')),
    computed_at timestamptz NOT NULL,
    source text NOT NULL CHECK (source IN ('house_model', 'live')),
    schema_version integer NOT NULL,
    payload jsonb NOT NULL,
    PRIMARY KEY (kind, computed_at)
);

-- Undo: DROP TABLE analytics_snapshot;
