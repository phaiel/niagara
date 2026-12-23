-- The hosted twin of local/migrations/005_integrity.sql. SQLite cannot add a CHECK to a table, so it is rebuilt.
-- There are no foreign keys: the hosted model is one JSON document, so there is no signal table to reference.
CREATE TABLE observation_checked (
 time INTEGER NOT NULL, signal_id TEXT NOT NULL, source_id TEXT NOT NULL,
 source_time TEXT, received_at INTEGER NOT NULL, value_number REAL, value_bool INTEGER, value_text TEXT,
 quality TEXT NOT NULL CHECK(quality IN ('good','invalid','stale','estimated')),
 CHECK((value_number IS NOT NULL) + (value_bool IS NOT NULL) + (value_text IS NOT NULL) <= 1),
 CHECK(quality NOT IN ('good','estimated') OR (value_number IS NOT NULL) + (value_bool IS NOT NULL) + (value_text IS NOT NULL) = 1),
 PRIMARY KEY(time,signal_id,source_id)
);
--> statement-breakpoint
INSERT INTO observation_checked(time,signal_id,source_id,source_time,received_at,value_number,value_bool,value_text,quality)
SELECT time,signal_id,source_id,source_time,received_at,value_number,value_bool,value_text,
 CASE WHEN COALESCE(value_number,value_bool,value_text) IS NULL AND quality IN ('good','estimated') THEN 'invalid' ELSE quality END
FROM observation;
--> statement-breakpoint
DROP TABLE observation;
--> statement-breakpoint
ALTER TABLE observation_checked RENAME TO observation;
--> statement-breakpoint
CREATE INDEX observation_signal_time ON observation(signal_id,time DESC);
