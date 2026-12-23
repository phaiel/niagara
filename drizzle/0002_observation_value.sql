-- A good or estimated observation must carry a value. SQLite cannot add a CHECK
-- to an existing table, so inserts and updates are rejected by trigger.
CREATE TRIGGER IF NOT EXISTS observation_value_present_insert
BEFORE INSERT ON observation
WHEN NEW.quality IN ('good', 'estimated')
 AND NEW.value_number IS NULL AND NEW.value_bool IS NULL AND NEW.value_text IS NULL
BEGIN
  SELECT RAISE(ABORT, 'good observation requires a value');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS observation_value_present_update
BEFORE UPDATE ON observation
WHEN NEW.quality IN ('good', 'estimated')
 AND NEW.value_number IS NULL AND NEW.value_bool IS NULL AND NEW.value_text IS NULL
BEGIN
  SELECT RAISE(ABORT, 'good observation requires a value');
END;
