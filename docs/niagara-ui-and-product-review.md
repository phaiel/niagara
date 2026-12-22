# Niagara Hydronics: UI and product review

Reviewed December 21, 2026, against the rebuilt source (`niagara-hydronics-93e30ae-rebuild.zip`), screenshots of every page in Simulation mode, and published guidance on condensing boilers, hydronic design and Grafana embedding. Each item below says what to change, why, and what it depends on.

## Summary

| # | Change | Type | Effort | Depends on |
|---|---|---|---|---|
| R1 | Overview leads with an efficiency verdict | Redesign | M | Return temperature, cycle data (both exist) |
| R2 | Performance works without Grafana | Redesign | M | Native charts (A1 below) |
| R3 | Events becomes a zone timeline | Redesign | S | Relative-time formatting |
| R4 | Map label collisions and drawer clean-up | Fix | S | None |
| A1 | Separator flow balance metric | Add | S | Boiler, radiator and underfloor flow signals (exist) |
| A2 | Load versus minimum fire | Add | S | Delivered BTU/h (exists), boiler minimum input |
| A3 | Weather-normalized gas use | Add | M | Daily gas, outdoor temperature (exist) |
| A4 | Outdoor reset view | Add | S | Supply and outdoor temperature (exist) |
| A5 | Alert rules with push delivery | Add | M | ntfy or Home Assistant |
| A6 | Sensor pair offsets and isothermal check | Add | M | Calibration UI, new calculation input |
| A7 | Maintenance log, retention and backups | Add | M | New collection, ops docs |
| X1 | Remove embedded Grafana iframes | Remove | M | Native charts |
| X2 | Retire one of the two collectors | Remove | L | Decision on hosted vs NAS |
| X3 | Demote Simulation from the default view | Remove | S | None |

## Redesign

### R1. Overview leads with an efficiency verdict

**Now.** The largest card on Overview is an embedded Grafana panel that reads "Not connected" until someone configures Grafana. The boiler card, heat delivery and heat demand sit in a narrow left column.

**Change.** Put one verdict at the top: is the boiler condensing, and is it cycling? Show boiler return temperature against a 130°F line, the share of the last 24 hours spent below it, and burner starts per hour. Move history charts below.

**Why.** Return water temperature decides condensing efficiency. Flue vapor starts condensing at roughly a 130°F return, and efficiency rises roughly linearly as the return drops further ([ACHR News](https://www.achrnews.com/articles/157465-condensing-boilers-maximizing-benefits)). Both inputs already exist as signals (`boiler.return`, burner state and starts).

### R2. Performance works without Grafana

**Now.** In Simulation mode the page shows three dashes, a "Grafana not connected" card and "No observed cycles". The cycle data that drives the burner-interval table only appears in Live mode, and every chart depends on Grafana.

**Change.** Draw these natively:
- a burn timeline with each cycle as a bar, with `observed`, `partial` and `gap` cycles styled differently (the contract vectors already define those cases)
- starts per hour against outdoor temperature
- weather-normalized gas use (A3)

Generate simulated cycles from roles so the page is meaningful in demo mode.

### R3. Events becomes a zone timeline

**Now.** Simulation rows print the word "Sample" in the Time column, and the Quality column is always "-".

**Change.** Group events by zone on a time axis, using relative times for recent events ("32 minutes ago") and absolute times for older ones. Pair each thermostat call with its valve proof and the burner response so a cold room can be traced from demand to heat. Drop the Quality column unless an event carries one.

### R4. Map collisions and drawer clean-up

- On the map, the flow meter reading ("1.65 gpm", "1.10 gpm") is drawn over the circuit's BTU/h and ΔT line. Move the reading below the meter glyph.
- The equipment drawer lists "Burner firing On" and "API common supply temperature" in addition to readings that already cover them. "Identity: Known" carries no information. Remove these three rows.

## Add

### A1. Separator flow balance

Show primary (boiler) flow against the sum of secondary flows. When boiler flow exceeds distribution flow, the excess bypasses through the separator and changes the temperatures on both sides ([PHCP Pros](https://www.phcppros.com/articles/21220-understanding-hydraulic-separation)). Mismatched flows make the boiler run hotter than the system needs, which cuts condensing efficiency ([Heat Geek](https://www.heatgeek.com/articles/distortion-factor-hydraulic-separation)). The simulated values show the pattern: 3.15 gpm primary against 2.75 gpm combined secondary. The metric is a `sum` and a `difference` over existing flow signals, so it fits the calculation model as configuration, without new code.

### A2. Load versus minimum fire

The Vitodens 100-W B1HE-120 has a minimum natural-gas input of 12,000 BTU/h on a 10:1 turndown ([Viessmann](https://www.viessmann-us.com/en/products/vitodens/vitodens-100-b1he.html)). Below that delivered load the boiler cannot modulate and must cycle. Plot delivered BTU/h with the minimum-fire line and report the share of heating hours spent below it. GBA's sizing guidance is that a boiler whose minimum fire exceeds the load at the median winter temperature will run outside its modulation range most of the season ([Green Building Advisor](https://greenbuildingadvisor.com/article/sizing-a-modulating-condensing-boiler)). The usual cause is a small zone calling alone, so break the metric down by which zones were calling.

### A3. Weather-normalized gas use

Plot daily gas against heating degree days. Practitioners report that the points fall close to a straight line, and the design-day load can be read off it for the coldest expected day ([HeatingHelp](https://forum.heatinghelp.com/discussion/comment/817054)). The slope is the building's heat loss per degree, and it shifts when the envelope or settings change. The data-opportunities document extends this into a change-point model.

### A4. Outdoor reset view

Plot boiler supply temperature against outdoor temperature to show the curve the boiler actually follows. Viessmann has said its heating curve feature is not exposed in the basic tier of its API ([Viessmann community](https://community.viessmann.de/t5/Getting-started-programming-with/Endpoint-missing-and-writing-method-not-quiet-clear/m-p/180729)). Check your plan; if the curve isn't exposed, infer slope and shift from the scatter.

### A5. Alert rules with push delivery

Nothing reaches the user unless the page is open. Add a small rule engine modelled on UniFi's Alarm Manager, starting with these rules:

| Rule | Condition (starting point) |
|---|---|
| Short-cycling streak | 4+ observed burns under 10 minutes in an hour |
| Not condensing | Boiler return above 130°F for 60 minutes while firing |
| Call without proof | Zone calling for 10+ minutes, valve end switch never closes |
| Stale sensor | Signal older than 2.5 × expected cadence (the existing stale rule) |
| Source error | Viessmann source reports an error or 429 backoff |

Deliver through ntfy. It is self-hostable and has a Home Assistant integration ([Home Assistant](https://www.home-assistant.io/integrations/ntfy/)), so it fits the existing local-first setup.

### A6. Sensor pair offsets and an isothermal check

For heat metering, the relative error between the flow and return sensors matters more than the absolute error of either one ([OpenEnergyMonitor](https://docs.openenergymonitor.org/emontx4/heatpumpmonitor.html)). Add a per-pair offset to the `water_heat` calculation and a guided check: pump running, burner off for 20+ minutes, both sensors should agree. Record the offset with a timestamp so history can be re-derived.

### A7. Maintenance log, retention and backups

- Add a `maintenance_records` collection for the annual combustion test, condensate neutralizer, strainer and dirt-separator cleaning, and sensor recalibration. Show the last entry for each on the boiler drawer.
- The README states that no retention or compression policy is enabled. Document one, with a backup of TimescaleDB, before the database holds a full season.

## Remove

### X1. Embedded Grafana iframes

Embedding requires Grafana's `allow_embedding` setting, which removes its clickjacking protection ([Grafana community](https://community.grafana.com/t/grafana-embed-clickjacking-attack-mitigation/114899)), and in practice it pushes installs toward anonymous viewer access. Grafana advises against embedded panels with anonymous viewers on self-managed servers ([Grafana community](https://community.grafana.com/t/asked-and-answered-grafana-cloud-embed-dashboard/92200/2)). Keep Grafana as a separate analysis tool reached by link, with its SELECT-only role. Draw the five or six core charts natively using the chart specs and validated palette in the UniFi catalog. This reverses the current "no client chart renderer" decision, deliberately.

### X2. Retire one of the two collectors

The contract document already warns against running the hosted and NAS collectors against one Viessmann account, because that doubles the API budget. Keeping two backends also doubled every fix in the 93e30ae rebuild: per-page validation, numeric parsing and timestamp precision each had to be corrected twice. If the NAS is the system of record, keep the hosted Worker for demos and recorded snapshots only.

### X3. Demote Simulation from the default view

Once a live source is detected, move the Simulation/Recorded/Live selector into settings and show a persistent banner whenever the page is not live. A convincing dashboard of simulated numbers is the most likely way to mislead someone looking at it.

## Order of work

R1 first: it uses data that already exists and changes what the product is for. A1 and A2 are configuration plus one card each and can ship alongside it. A5 needs R1's metrics to alert on. X1 and R2 go together, since removing the iframes requires native charts.
