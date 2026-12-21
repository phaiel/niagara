CREATE TABLE observation (
 time INTEGER NOT NULL, signal_id TEXT NOT NULL, source_id TEXT NOT NULL,
 source_time TEXT, received_at INTEGER NOT NULL, value_number REAL, value_bool INTEGER, value_text TEXT,
 quality TEXT NOT NULL CHECK(quality IN ('good','invalid','stale','estimated')),
 PRIMARY KEY(time,signal_id,source_id)
);
--> statement-breakpoint
CREATE INDEX observation_signal_time ON observation(signal_id,time DESC);
--> statement-breakpoint
CREATE TABLE source_status (id TEXT PRIMARY KEY, last_ok INTEGER, last_error TEXT, last_attempt INTEGER, next_due INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE oauth_state (state TEXT PRIMARY KEY, verifier_encrypted TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE oauth_credentials (id TEXT PRIMARY KEY, encrypted TEXT NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE state_event (id INTEGER PRIMARY KEY AUTOINCREMENT, time INTEGER NOT NULL, signal_id TEXT NOT NULL, kind TEXT NOT NULL, prior TEXT, state TEXT, details TEXT);
--> statement-breakpoint
CREATE INDEX event_time ON state_event(time DESC);
