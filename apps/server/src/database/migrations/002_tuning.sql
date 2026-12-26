-- One row for each attempt to learn the house from its readings, adopted or not. Rows are only ever added: the model in
-- use is the newest one that was adopted.
CREATE TABLE tuning (
  made_at       timestamptz PRIMARY KEY DEFAULT now(),
  -- Which description of the house, and which physics, it was learned against. It means nothing for any other.
  basis         text NOT NULL,
  trained_from  timestamptz NOT NULL,
  tested_from   timestamptz NOT NULL,
  tested_to     timestamptz NOT NULL,
  adopted       boolean NOT NULL,
  traits        jsonb NOT NULL,
  before        jsonb NOT NULL,
  after         jsonb NOT NULL,
  CHECK (trained_from < tested_from AND tested_from < tested_to)
);
CREATE INDEX ON tuning (basis, made_at DESC);
