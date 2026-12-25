# What Niagara's data can tell you

December 21, 2026 (revised the same evening to use the house's 3D model). This document starts from the signals Niagara already collects and asks what can be measured from them, combined with weather and the house's 3D model. The headline is per-room heat loss. It is achievable without new hardware, though not as directly as a heat meter on every loop. The method learns each room's share of its manifold's heat from how the rooms respond, starting from geometry-based priors and narrowing with every heating cycle. The sections below explain where each number comes from and how much to trust it.

## What is measured today

| Level | Signals | Cadence |
|---|---|---|
| Boiler | Burner state, modulation %, start counter, operating hours, common supply, daily and yearly gas (m³), outdoor temperature | ~120 s (Viessmann API) |
| Primary loop | Boiler supply, return and flow | MQTT, minutes |
| Each manifold | Supply, return and flow, giving ΔT and BTU/h | MQTT, minutes |
| Each zone (8) | Room temperature, setpoint, thermostat call, valve end-switch proof | ~180 s |

The gap is that heat is metered per manifold, not per room. Six radiator zones share one manifold meter and two underfloor zones share the other. Everything below about rooms works around that gap rather than pretending it isn't there.

## The physics every analysis rests on

A room in steady conditions balances:

```
Q_heat + Q_solar + Q_internal = UA · (T_room − T_out) + Q_infiltration + C · dT_room/dt
```

- `UA` is the conductive heat loss coefficient (BTU/h·°F).
- `C` is the room's thermal capacitance; `C/UA` is its time constant.
- `Q_solar` depends on orientation, glazing and the ground below the windows.
- `Q_infiltration` rises with wind and with the indoor–outdoor temperature difference.

Grey-box RC models fit this structure to measured data. Researchers have applied a 2R2C version to thermostat data from 2,958 U.S. homes and found the estimated time constants tracked climate zone, building age and heating stages as physics would predict ([Kim et al.](https://experts.illinois.edu/en/publications/application-of-simple-2r2c-model-on-large-scale-smart-thermostat-/)). Niagara's thermostats give room temperature and call state. The hard part is `Q_heat` per room, which needs the next section.

## Getting heat per room without a meter per room

### Step 1: single-zone windows

Whenever exactly one zone on a manifold has a proven-open valve, that manifold's metered BTU/h is that zone's heat input, less a small pipe loss. A house with six radiator zones produces these windows routinely: on mild days, at night, and when one room recovers from a setback. Each window gives a clean sample of heat delivered at a known mean water temperature and room temperature.

### Step 2: fit each emitter's output curve

From the single-zone samples, fit each emitter to the standard rating form:

```
Q = K · (T_mean_water − T_room)^n
```

For panel radiators an exponent of about 1.3 is conventional ([Caleffi](https://www.caleffi.com/en-us/node/12922)). Radiators generally fall between 1.25 and 1.4, and panel or floor heating between 1.0 and 1.1 ([Springer reference](https://rd.springer.com/referenceworkentry/10.1007/978-3-540-77877-6_123)). Fitting `K` and `n` from Niagara's own data matters because published ratings use test conditions far from how the system runs. One measurement study found the EN 442 approach unreliable for type-22 radiators across supply temperatures and flow rates ([REHVA Journal](https://www.rehva.eu/rehva-journal/chapter/can-we-still-trust-in-en-442-new-operating-definitions-for-radiators-part-1-measurements-and-simulations)).

### Step 3: learn the split from the rooms' responses

When several zones are open, don't fix the split in advance. Treat each open room's share of the manifold's heat as unknown, and solve for the shares that make every room's temperature response consistent. There are two constraints on the shares at every time step:

```
Σ q_z(t) over open zones  =  Q_manifold(t)                                  (metered)
q_z(t)  =  UA_z·(T_z − T_out) + C_z·dT_z/dt − A_sol,z·I_facade,z − gains_z   (each room's balance)
```

A room that warms quickly for its known heat loss took a larger share; a room that barely moves took less. Each new combination of open zones adds equations. Rooms that are sometimes open alone, or open with different partners, become separable, and their shares, emitter curves and heat loss converge together. This is machine learning on a physics model. Each room is an air node and a structure node, the standard two-node grey-box model in building identification, and a Kalman filter (dynamax) tracks the structure temperature that no sensor measures. Heat loss, both capacities, the air-to-structure coupling, the emitter constant, a scale on the geometry-computed solar gain, a small constant internal gain, and the sensor, process and meter noise are all learned as distributions. Published work learns multi-zone thermal networks the same way, with filters that learn quickly during periods of known loads ([Radecki & Hencey](https://arxiv.org/pdf/1601.02947v1.pdf)). The single-zone windows from Step 1 are those known-load periods.

The learner keeps a memory between nights: it refits the recent nights jointly and folds older ones into a Gaussian prior. `analytics-build-plan.md` has the design and its tunables, and `analytics-evaluation.md` has the results against a deliberately different simulated house.

The 3D model supplies the solar gain directly, plus priors that matter while rooms can't yet be separated.

### What would make this exact

One cheap temperature probe on each loop's return at the manifold. Combined with the manifold supply temperature, it gives each loop's ΔT. Per-loop flow still needs either a flow indicator on the manifold or the Step 2 allocation, but the loop ΔT removes most of the guesswork about which room absorbed the heat.

## From heat per room to heat loss per room

With hourly `Q_heat` per room, fit the balance equation per room on hourly or daily data:

- **Overnight, no call.** With no solar gain and no heat input, the cooling rate gives the time constant directly: `C/UA = (T_room − T_out) / (−dT/dt)` ([US patent 10204182](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10204182)).
- **Daily totals.** Summing over a day removes most of the capacitance term, leaving a linear regression of heat input on temperature difference, solar and wind. This is the "integrated coheating" approach: deriving a dwelling's heat loss coefficient from its own heating system plus a solar aperture coefficient ([Farmer et al.](https://salford-repository.worktribe.com/OutputFile/1489149)).

Data selection matters. A study that fed smart-meter data to a first-order RC model got its best fit from the coldest periods, and found that coarse data weakened the heat capacitance estimate ([TU Delft](https://repository.tudelft.nl/file/File_aa258e8c-9de5-438e-bd9f-3491463b5470)). In practice, fit `UA` on cold, cloudy days and `C` on hourly nights. Expect a few weeks of winter with a range of outdoor temperatures before the per-room numbers settle.

One caveat changes how to read the result. Rooms exchange heat through interior walls and floors, so a per-room `UA` is an effective value: it includes what the room loses to cooler neighbours and gains from warmer ones. Recording which rooms are adjacent, and their floor, lets the model add coupling terms. Without them, a bedroom over an unheated garage and one between two heated rooms will both look unusual for reasons that are not about their own walls.

## Weather beyond the outdoor sensor

The boiler's outdoor sensor gives one temperature, often in a shaded or sheltered spot. Pulling a gridded weather source adds the drivers the balance equation needs.

**Source.** Open-Meteo's archive endpoint returns historical weather by location and date range ([Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api?models=era5)). Its variables include:
- global horizontal radiation as an hourly mean ([Open-Meteo](https://open-meteo.com/en/docs?past_days=1))
- direct normal irradiance
- wind at the standard 10 m height

Its database is published under CC-BY 4.0 ([AWS Open Data](https://registry.opendata.aws/open-meteo/)). Ingest it as a third source next to Viessmann and MQTT, with signals for each variable, so the existing freshness, quality and contract machinery covers it.

### Solar gain by facade

Horizontal radiation is not what a window sees. `pvlib.irradiance.get_total_irradiance` transposes direct, diffuse and ground-reflected components onto any plane given its tilt and azimuth, with ground albedo as an input ([pvlib](https://pvlib-python.readthedocs.io/en/latest/reference/generated/pvlib.irradiance.get_total_irradiance.html)). Use a 90° tilt and each facade's compass azimuth to get hourly irradiance on that wall, as facade studies do ([arXiv 2510.00797](https://arxiv.org/pdf/2510.00797)).

Reflectivity matters in two places, and they are not equally important:

1. **Ground albedo, the large effect.** In northern winters, low sun and snow make the ground-reflected component significant, and snow reflectance can reach 0.9 ([Taylor & Francis](https://www.taylorfrancis.com/books/9780080474410/chapters/10.4324/9780080474410-18)). The PV industry models albedo as 0.8 with snow present and 0.2 otherwise ([Sandia](https://www.sandia.gov/app/uploads/sites/243/dlm_uploads/2024/05/RileyPVPMC2024_SAND2024-05797C-.pdf)). Pull snow depth with the weather and switch albedo on it. A sunny day after snowfall can deliver noticeably more gain through south and east glass than the same sun over bare ground.
2. **Facade and roof absorptance, a second-order effect in heating season.** It changes how warm sunlit opaque walls and the roof run, which slightly reduces conduction loss. You don't need to model it explicitly: the fitted solar aperture for each room lumps glazing area, glass transmittance and opaque absorptance into one coefficient in square feet. If you know a room's window area, a fitted aperture far from expectations points at shading, a wrong orientation, or blinds.

### Wind

Infiltration grows with wind and with the stack effect. The ASHRAE form of the Sherman–Grimsrud model combines them under a square root, `I ∝ √(Cs·|ΔT| + Cw·V²)` ([OSTI](https://www.osti.gov/servlets/purl/1820748)), and wind tends to dominate in low-rise houses ([ORNL](https://info.ornl.gov/sites/publications/Files/Pub144212.pdf)). Without a blower-door number you can't get absolute air-change rates. You can still fit a per-room wind coefficient, split by whether the wind is hitting that room's facade. Rooms whose heat loss jumps on windy days from one direction are where air sealing will pay. That ranking is useful even without an absolute leakage figure.

## The 3D model as prior and simulator

A 3D model of the house removes most of the guesswork that data alone has to resolve. It does three jobs.

### 1. Geometry the data can't provide

From the model, compute for each room:
- exterior wall, window and roof areas, each with its true azimuth and tilt
- room volume, used to turn infiltration into air changes
- the shared area with each neighbouring room, which sets the interzone coupling terms
- the floor and ceiling boundary: ground, heated room, or unheated space
- stack height from floor to floor

With construction assumptions attached, these give a prior for each room's `UA`, `C` and coupling conductances. The prior should carry wide uncertainty, for example ±40%, because the assembly R-values are guesses until the data corrects them.

### 2. Solar gain with real shading

pvlib projects sun onto a plane but knows nothing about eaves, porches, neighbouring walls or the building shading itself. Ray-tracing against the model gives, for every window and every hour, the sunlit fraction of the glass. Multiplied by the facade irradiance from the weather source, that is the solar input the room equation needs. The fitted solar aperture then only has to correct glass properties and blinds, not geometry, so it converges faster and means something physical.

### 3. A simulation that gets calibrated

Export the model's geometry to an energy simulator, with each Niagara room as its own thermal zone. The two common exchange formats behave differently:
- **gbXML** carries only surfaces described by boundary loops ([MDPI](https://mdpi.com/1501430)).
- **IFC** also supports swept and solid geometry.

OpenStudio imports gbXML directly ([OpenStudio](https://openstudiocoalition.github.io/tutorials/tutorial_gbxmlimport/)) and runs EnergyPlus. Of the information these formats carry, HVAC systems transfer worst ([eScholarship](https://escholarship.org/content/qt1899g42q/qt1899g42q.pdf?t=rxniae)). That doesn't matter here, because Niagara supplies measured heat input per room instead of a modelled heating system.

Drive the simulation with recorded weather and Niagara's per-room heat estimates. Compare simulated room temperatures with the thermostats, and adjust the uncertain inputs until the two agree. ASHRAE Guideline 14 judges a calibrated model by two statistics: the coefficient of variation of RMSE and the normalized mean bias error ([Burman et al.](https://discovery-pp.ucl.ac.uk/10117731/3/Burman_2020_BPA_SimBuild_JainN.pdf)). For a sense of what's achievable, one calibrated EnergyPlus model predicted hourly room air temperature within ±1°C for 93.2% of the year ([Ramos Ruiz et al.](https://ui.adsabs.harvard.edu/abs/2015EneBu..94..109R/abstract)).

Once calibrated, the simulation is what answers the expensive questions with numbers you can check against the following winter:
- What does insulating one wall save?
- Which radiator is undersized at a 120°F supply?
- What would a heat pump need to supply on the design day?

### What format matters

| Model source | What you get | Extra work |
|---|---|---|
| BIM (Revit, ArchiCAD) → gbXML or IFC | Spaces, surfaces, openings, often constructions | Map spaces to Niagara rooms |
| SketchUp or similar CAD | Surfaces and openings | Define thermal zones; classify surfaces |
| LiDAR or photogrammetry mesh (OBJ, USDZ) | Accurate geometry only | Segment rooms; detect windows; all constructions assumed |

Trees and neighbouring buildings shade the house too. If they aren't in the model, add them as simple boxes; they matter most on low winter sun.

### A UI the model makes possible

Render the model in Niagara with each room shaded by a selected quantity:
- fitted heat loss per square foot
- current temperature against setpoint
- today's solar gain
- emitter headroom

The same view can scrub through a day as a Time Machine, with the sun moving across the facades. It replaces the floor-plan view that UniFi Access uses for doors, and it is where per-room findings become obvious at a glance.

## How precise it gets, and what stops it

You're right that the math is mostly simple. In a fixed operating regime the room equations are linear in the parameters. The emitter exponent is the only nonlinear term, and constraining it by emitter type (about 1.3 for radiators, 1.0 to 1.1 for floor heating) keeps it well behaved. With more data, the random error in each parameter shrinks steadily. Two things don't shrink on their own, and the design has to handle them.

**Bias from heat the model doesn't see.** People, cooking, appliances, doors left open between rooms, and sun through shading the model lacks are all heat. An online estimator absorbs intermittent unmeasured gains into the RC parameters, which distorts both the dynamics and the stated uncertainty. One paper calls this "parasitic learning" ([KIT](https://publikationen.bibliothek.kit.edu/1000195916/187086946)). The mitigations:
- Fit `UA` on overnight and cloudy periods, when gains are smallest.
- Model a daily internal-gain profile per room as its own parameter.
- Use the 3D shading so solar error isn't absorbed into the envelope parameters.
- Watch for parameters that drift with the time of day, which signals an unmodelled gain.

**Rooms that always heat together can't be separated.** If two zones always call at the same time, any split between them fits the data equally well. More data from the same pattern doesn't help. Studies of thermostat-controlled buildings found that even a simple 2-zone house needed deliberate excitation to learn its parameters, and concluded that most buildings will need some ([Radecki & Hencey](https://arxiv.org/pdf/1512.08169)). The 3D priors keep such zones sensible while they're confounded. To separate them, run occasional "identification nights": stagger setpoints so each zone calls on its own for an hour. Niagara stays read-only. It proposes the schedule, and the user applies it through the thermostats or Home Assistant. Each night adds the clean single-zone windows the fit needs.

**Show the learning state in the UI.** Report a credible interval per parameter per room, and the error in predicting the coming week's room temperatures. A room's heat-loss number should show as provisional until its interval narrows. That's the same honesty the app already applies to provisional plumbing.

## Whole-house analyses to build first

These need no per-room work and use data already stored.

**Change-point model.** Fit daily gas against outdoor temperature with a three-parameter heating model, as in PRISM and ASHRAE Guideline 14 ([MSU](https://innovationcenter.msu.edu/wp-content/uploads/2021/06/Development-and-analysis-of-residential-change-point-models-from-smart-meter-data.pdf)). Two numbers come out:
- the balance point, the outdoor temperature where heating starts
- the slope, gas per degree below that point

Hold the slope across seasons to see whether changes worked. Daily data with a varying base temperature fits better than a fixed 65°F degree-day base ([Meng et al.](https://discovery-pp.ucl.ac.uk/id/eprint/10052306/1/Wei_08401887.pdf)).

**Measured seasonal efficiency.** Divide delivered heat (the sum of manifold BTU/h from the flow meters) by fuel energy in. At the U.S. average of 1,037 Btu per cubic foot ([AGA](https://www.aga.org/wp-content/uploads/2023/09/2022-GFAPPENDIX-B-CONVERSION-TABLE.pdf)), 1 m³ is about 36,600 Btu. Two checks before trusting the ratio:
- **Is the gas figure metered?** Confirm whether the boiler's gas readings are metered or calculated from modulation. If calculated, a gas meter pulse reader is worth adding.
- **Domestic hot water.** Remove any DHW use from the gas figure.

Tracking the ratio against return temperature turns R1's condensing verdict from a rule of thumb into a measured curve for this boiler.

**Design-day load.** Extrapolate the change-point line to the local 99% design temperature. Comparing that load to the boiler's 12,000 BTU/h minimum and roughly 113,000 BTU/h rated output shows how much of the season sits below minimum fire. Doing the same per zone shows which zones cause short cycling when they call alone.

## What per-room numbers unlock

**Index room and the real reset curve.** For each room, its `UA` and emitter `K, n` give the mean water temperature needed to hold setpoint at any outdoor temperature. The room needing the hottest water sets the curve. A heat-pump forum describes the same logic: since a heat pump makes one water temperature at a time, the coldest room sets the minimum flow temperature for the whole house ([Renewable Heating Hub](https://renewableheatinghub.co.uk/forums/thermostats-trvs-pumps-valves/balancing-radiators/paged/2/)). Niagara can compute that curve instead of the occupant discovering it by turning the boiler down.

**Lower supply temperature, sized by data.** A Nesta-commissioned test at the Salford Energy House found that reducing flow temperature from 80°C to 60°C cut space-heating gas by 12% ([Drayton](https://draytoncontrols.co.uk/news/boiler-flow-temperature-testing)). Niagara can find how low this house can go, room by room, before any room misses setpoint.

**Heat pump readiness.** The same per-room model answers whether each emitter can carry its design load at heat-pump water temperatures. Using measured system data to judge readiness could reduce how many radiators get replaced, which design practice otherwise tends to replace wholesale ([CIBSE BSERT](https://sage.cnpereading.com/doi/10.1177/01436244241306591)). The output is a list naming the rooms that need a larger emitter, with the output shortfall in BTU/h for each.

**Retrofit targeting.** Rank rooms by `UA` per square foot of exterior wall, by wind sensitivity and by solar aperture. That separates insulation problems, air leakage and orientation effects, which a whole-house number cannot.

**Recovery time and pre-heating.** `C` and `UA` per room give setback recovery time at a given outdoor temperature. With a 24-hour forecast from the same weather source, Niagara can predict tomorrow's heat demand, gas use and hours below minimum fire. For the underfloor zones, the slowest to respond, it can say when to start charging the slab before a cold night. Niagara stays read-only; this becomes a recommendation or a Home Assistant automation the user chooses to enable.

## Diagnostics that fall out of the same data

| Signal pattern | Diagnosis |
|---|---|
| Room drops several degrees in minutes, no call change | Open window or door. One commercial radiator valve treats a 6°C drop within 4 minutes as a window opening ([SwitchBot](https://support.switch-bot.com/hc/en-us/articles/39148204480919-How-Does-the-Window-Detect-Feature-of-SwitchBot-Smart-Radiator-Thermostat-Work)) |
| Call with no end-switch proof | Valve actuator or wiring fault |
| Proof with no room temperature rise | Air-bound loop, closed balancing valve, or failed emitter |
| Zone takes much longer to satisfy than its model predicts | Hydraulic imbalance or partially closed lockshield |
| Flow and return disagree with the burner off and pump running | Sensor drift (the A6 isothermal check) |
| Manifold flow near zero while zones call | Circulator failure or air |
| Fitted `UA` jumps between weeks with similar weather | Window left open, insulation disturbed, or a model input wrong |

## What to add to the model

- **Rooms.** Floor area, ceiling height, and exterior walls as `{azimuth, area}` pairs, with window area per wall, adjacent rooms, and whether the space below or above is heated. This extends the existing `rooms` collection's metadata.
- **Site.** Latitude and longitude for weather and solar position. Keep it on the server, not in the browser.
- **Building model.** The imported 3D file plus a mapping from its spaces to Niagara room IDs, and derived surfaces (area, azimuth, tilt, boundary condition, construction prior with a range). Store derived geometry as configuration so the estimator, the simulation and the UI all read the same surfaces.
- **Weather source.** Open-Meteo signals for temperature, wind speed and direction, direct, diffuse and global radiation, cloud cover and snow depth.
- **Thermal model resource.** One record per room per fitting window, holding:
  - `UA`, `C`, solar aperture per facade and wind coefficient, each with a confidence interval
  - the data window and the number of single-zone samples used

  These are projections with provenance, like `interval_summary`, not editable configuration.

Learning runs nightly on the NAS in Python (JAX, dynamax, SciPy, river and pvlib), and results land in TimescaleDB. The browser only reads them.

## How to know the numbers are right

Extend the contract-vector approach that already exists. Build a synthetic house with known per-room `UA`, `C`, solar apertures and emitter curves. Simulate a winter of hourly data from real Open-Meteo weather, then run the fitting pipeline and require it to recover the parameters within stated tolerances. Add cases for the confounders: shared manifolds, interior coupling, an open-window event and a drifted sensor. Each case then documents what the method can and cannot see.

## Phasing

| Phase | Builds | New hardware |
|---|---|---|
| 1 | Open-Meteo source; change-point model; measured efficiency; design-day load; single-zone window detection | None |
| 2 | 3D model import and room mapping; geometry priors; per-window shading by hour; synthetic validation house built from the real geometry | None |
| 3 | Nightly Bayesian learner with memory for manifold shares, emitter curves and per-room `UA`, `C` and solar aperture; identification nights; learning-state UI; 3D heat-loss view | Optional: return probe per loop |
| 4 | Calibrated EnergyPlus model; index room and reset curve; heat-pump readiness; retrofit what-ifs; forecast and pre-heat recommendations | Optional: gas meter pulse reader |

The synthetic house in Phase 2 should come from the real 3D model: generate a winter of data from the simulation with parameters you choose, run Niagara's estimator on it, and check it recovers them. That turns the house model into the test fixture for the learning code, before any real data has to be trusted.

Phase 1 is worth doing even if Phase 2 never happens: it replaces the dashboard's current single number for heating gas with a weather-adjusted baseline. Every later phase depends on that baseline.
