# Conventions

Each rule here has a check. `python scripts/check.py` runs them all, and a change is done when it passes. A rule without a check is a preference, so add the check when you add the rule.

## One source for each fact

| Fact | Source | Generated or read from it |
| --- | --- | --- |
| The house: assets, ports, zones, signals, views | `local/config/system.json` | `dist/system.json`, `mqtt-bindings.json` |
| API and model rules: fields, limits, media, name mapping, allowed references | `local/config/api-contract.json` | `local/contract.py`, the worker, `dist/lib/contract.js`, OpenAPI |
| Rooms, doorways, stairs and heat-map settings | `analytics/config/rooms_plan.toml` | `dist/analytics/house.json` (`python -m eval.build_app_snapshots` in `analytics/`) |
| Behaviour both engines share | `tests/contract-vectors.json` | the Python, worker, SQLite and TimescaleDB tests |

Run `python scripts/sync.py` after changing a source. Never edit a generated file; `sync.py --check` fails when one has drifted.

## Where a rule goes

- **A constant both engines need** goes in the contract.
- **A rule about one record or the whole model** goes in `local/model_rules.py` and `worker/rules.js`, with a vector. API writes, collector start-up and the lint all call it, so it is never written a second time.
- **A rule one row can prove** also goes in the database: a new `local/migrations/NNN_*.sql` and `drizzle/NNNN_*.sql`, with a `storage` vector. A rule that needs a second table stays in the rule modules.
- **A rule only the shipped seed must keep** goes in `scripts/lint_model.py`.

## Two engines

TimescaleDB with Python on the NAS and SQLite with the worker on the hosted site stay separate programs. They agree because they run the same vectors. Change behaviour in this order: vector, Python, worker.

They differ on purpose in one place: only the hosted worker reports a source as `authorized`, because only it holds the Viessmann sign-in before the first reading.

## Database changes

- NAS migrations are idempotent, because every start runs all of them. Guard a constraint with a `pg_constraint` lookup.
- A migration that adds a rule first repairs the rows that break it, and has a test that starts from such a row.
- Inserts name the conflict they ignore (`ON CONFLICT(...) DO NOTHING`). `INSERT OR IGNORE` also hides failed checks.

## Browser code

- **Markup:** every value joined into markup goes through `esc()`. `lint-html` follows values through variables and functions; `--fix` adds the call. Functions that return markup may be passed around; build attributes where the tag is written.
- **Snapshots:** a view lists what it needs in `snapshots` and calls `needHouse()`. Only `dist/lib/snapshots.js` fetches them.
- **Layers:** what the model says about a room is a row of `LAYERS` in `dist/views/layers.js`. A new result is a new row, not a new page.
- **Heat:** `dist/lib/heatflow.js` solves the grid and knows nothing of the app; `dist/lib/roomheat.js` gives it the house. Rooms must cover each floor with no gap; the config loader checks.
- **Dead code:** `lint-dead` fails on a top-level name nothing uses, and on a name nothing declares. A helper only tests need belongs in `scripts/ui-harness.mjs`.
- **On screen:** labels, values, units and icons. Missing configuration is listed in Settings, not on Home or Plan.

## Look

`dist/theme.css` is the only place for a raw colour, type size or weight. `lint-css` fails on one anywhere else, on text under 11 px, on an undefined variable and on a rule for a class no page produces.

- **Stating things:** a state, status, quantity or missing value comes from `dist/lib/display.js`, following `docs/display-standard.md`. `lint-display` checks. Each color has one meaning, listed there.
- **Type:** six sizes and three weights. A new size needs a reason to join the scale.
- **Density:** a list row is `--row`, a control is `--control-h`. Both change in one place.

## Formatting

New files are formatted with Prettier or Ruff and listed in `scripts/check.py`. Older dense files join the list when they are next reworked, with the formatting in its own commit.
