# Changes in this package

This package was rebuilt from the v0.1 source zip, using the summary of commit `93e30ae`.
It was not produced from that commit itself, so expect differences if you merge it with
your deployed branch. Every change is in `git log`; the original upload is the `baseline` commit.

## Shared contract testing
- `tests/contract-vectors.json` holds 67 vectors in five groups: pagination, ranges and range results, mutations and dry runs, referential integrity, and burner cycles.
- Python runs them in `local/tests/test_contract_vectors.py` and the Worker in `scripts/test-contract.mjs`.
- The vectors exposed these inconsistencies, now fixed:
  - The Worker accepted `per_page=5.0` and `per_page=0x10`. Python accepted `per_page=1_0` and non-ASCII digits. Both now require ASCII digits.
  - The Worker parsed `0x10` as 16 in numeric ranges, and Python accepted `1_000`. Both now use one decimal grammar.
  - The Worker reported `kind[gt]` as an unknown parameter, while Python reported an invalid range. Both now return `invalid_range`.
  - Timestamps were `…00Z` in Python and `…00.000Z` in the Worker. Both now use millisecond precision, including the Python JSON encoder and mutation timestamps.
  - Python cycle inference trusted the input row order. Both engines now sort by time first.
- The Worker's cycle inference is now a pure `inferCycles(rows, profile)` function shared by the API and the tests.

## Composable frontend
- Every signal declares `metadata.role`, and the frontend locates signals by asset or zone plus role. No signal ID appears in `app.js`, and the composition suite enforces this.
- Manifold branch wiring is traced from connection records, with ports placed by direction rather than by naming convention. An incomplete branch is labelled "Not wired".
- Controller ports on the control layer are also taken from connection records.
- Simulation, recorded and live data live in separate stores:
  - Simulated values are keyed by role and don't depend on API ordering. Before this fix, the underfloor circuit showed the boiler's values.
  - Recorded values cover only the Viessmann signals that were actually polled.
  - Leaving live mode drops live events and cycles.
- Editing a connection in simulation or recorded mode uses `simulate=true` and changes only the local view. It used to write to the real configuration.
- Bug fix: the Edit/New connection dialog crashed because it called an undefined `button()` helper.
- Resource lists follow cursors, and telemetry is batched at 20 signals per request. Both behaviours already existed and are now tested.
- Grafana remains the chart engine; the client still draws no charts.

## API response validation
- `scripts/validate-responses.py` boots the Worker on SQLite, makes one mocked Viessmann poll, captures 19 real responses and validates each against `dist/openapi.json`.

## UniFi OS interaction patterns (palette unchanged)
- Top bar with a site switcher, an active app tab and a quiet centred wordmark.
- Icon-only rail with tooltips.
- Filter facets shown as "Label (n)", with zero counts muted.
- Flat 8px surfaces with hairline tables, a selected-row tint and pagination footers ("1-38 of 38 Devices").
- Segmented icon tabs in the drawer.
- A floating vertical toolbar for map zoom.
- 16px modals with a scrim and a slide-up animation.
- A 2px focus ring.
- Slashed, tabular numerals, and "-" for empty values.
- The CSS is one marked layer at the end of `dist/style.css`.

## Not done here
- Production TimescaleDB and the physical device integrations still need end-to-end testing.
- The connection contract accepts a link from a valve's outlet back to its own inlet. Consider rejecting connections whose two ports belong to the same asset.
