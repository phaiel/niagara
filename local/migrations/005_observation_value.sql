-- 005: a good or estimated observation must carry exactly one value.
-- The collector already stores a missing reading as quality invalid. This keeps a
-- direct insert from recording a blank sample as a real one.
-- Idempotent: the constraint is added only when it is absent.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'observation_value_present'
  ) THEN
    ALTER TABLE observation ADD CONSTRAINT observation_value_present
      CHECK (
        quality NOT IN ('good', 'estimated')
        OR num_nonnulls(value_number, value_bool, value_text) = 1
      );
  END IF;
END $$;

-- Undo: ALTER TABLE observation DROP CONSTRAINT IF EXISTS observation_value_present;
