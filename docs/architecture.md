# Architecture

## The shape

```text
         house  ◄────── physics
           ▲               ▲
           │               │
       telemetry ◄─────── twin
           ▲               ▲
           ├───────────────┤
         server ◄┄┄┄┄┄┄ web app
        ▲   ▲   ▲    HTTP, read only
 Viessmann MQTT weather
```

Arrows point at what is imported; a package may also use anything below what it points at. The server keeps its readings in TimescaleDB. Beneath them all, and left out of the drawing, `basics` has units of time and angle and sums. The packages are a functional core: data in, data out, nothing else touched. The two apps are the shell that does the reading, storing and drawing. The rule holds because each package lists its dependencies and the linter refuses any other.

The point of the split is that a question about the house can be answered, and tested, without a server, a browser or a boiler.

## The house

`packages/house` describes the house as components. It holds no physics and no readings.

| Component | Is | Holds |
| --- | --- | --- |
| **House** | Everything about one house | Site, floors, constructions, areas, doors, plant |
| **Construction** | What a wall or roof is made of | Layers with their resistance |
| **Area** | Space at one temperature | Outline, walls, ceilings, thermostat, emitters, room labels |
| **Room** | A label on the plan | A name and a place |
| **Thermostat** | One control | Its zone valves |
| **Emitter** | A radiator or a warm floor | The one valve that feeds it, its size and rating |
| **Plant** | Boiler, separator, circuits | Pumps, mixing and meters |

- An area is as big as the space that shares one temperature. A closet behind a shut door is its own area; an open kitchen and living room are one.
- An area without a thermostat finds its own temperature. The basement, attic and sunroom are areas like any other, marked `buffer`.
- An emitter names its valve, and several may name the same one. `null` means nobody knows yet, and Settings lists it.
- A thermostat and its valves are two components and one control. The screens show them together, through `controlOf`.

It is written in [Nickel](https://nickel-lang.org) and exported to JSON. The app reads the JSON and never runs Nickel.

```text
materials, parts ─► shared ─┬─► today ───┐
     assumptions ─►         └─► planned ─┴─► what-if ─► finish ─► contracts ─► generated/
```

| In `packages/house` | Holds |
| --- | --- |
| `nickel/niagara/shared` | What is true of both houses |
| `nickel/niagara/today`, `planned` | What is particular to one; each is merged with `shared` |
| `nickel/niagara/parts.ncl`, `materials.ncl` | Unfinished pieces that repeat: a brick wall, a window, a radiator |
| `nickel/niagara/assumptions.ncl` | What nobody has measured: a question, its answers and the one in use |
| `nickel/finish.ncl` | Names to ids, records to lists, usual values filled in |
| `nickel/schema` | The shapes and the whole-house rules |
| `generated` | The JSON and its TypeScript types. Written by `npm run house`, never by hand |

A layer may hold part of an area. Merging puts the parts together, and anything worked out from a changed value is worked out again: the basement's air follows the house's air changes.

Plan offers each open question as a what-if. Nickel works out every answer beforehand and exports only what it changes, so the browser swaps values and works nothing out about the house itself. A house that has decided an answer (the planned one insulates the attic to R-30) is not asked.

## The physics

Each step reads the house and the step before it.

1. `heatPaths` lists every way heat leaves: each wall, window, ceiling and leak, with its conductance and what is on the far side.
2. `calibrationFactor` scales them all to what the boiler burned over a known stretch of weather.
3. `buildNetwork` lays the plan out as half-foot cells, links them, and factors the result once.
4. `steadyState` holds some areas at a temperature and finds everything else: the heat they need, the flow through each door, every other temperature.
5. `flowsByArea` adds the flows up by area; `temperatureMap` works out how each spot feels.

`coldestDay` and `houseNow` ask step 4 the two questions the app has. An area's heat is the sum of its cells, and the house's is the sum of its areas.

### In time

`time/` runs the same house minute by minute. It uses the same heat paths and doors, and adds what each thing holds.

```text
World  (house, never changes) ─┐
Inputs (weather, setpoints) ───┼─► weather ► sunshine ► valves ► thermostats ► burner ► heat ► sensors ─► next State
State  (this minute) ──────────┘
```

- **State** is plain data: temperatures, valves, burner, clock, meters. Save it, load it, carry on.
- **Heat** is one balance over the areas and the boiler water, solved at the end of the minute. Each wall is a chain of pieces, thick layers cut into several, and each emitter a store between water and room; both touch only two unknowns, so they are worked out of the balance first and put back after.
- **Simulation**, a what-if and a replay are the same loop with different `Inputs`. A replay gives the recorded valves and water; the thermostats and the boiler then decide nothing.
- **Sunshine** works out where the sun is, how much of each window and wall it reaches, and what comes in. A tenth warms the room's air and the rest its walls and floors. On an outer wall it is the same as warmer air outside. Shade comes from `results/shade.json`, ray-cast from the 3D model and the neighbors' buildings by `python -m niagara_analytics shade`.

Two things are filled in where the house does not know them. A radiator nobody has measured is taken to be the size that holds its area on the coldest day, so the loop cannot say whether it is too small. An emitter whose valve is unknown runs as though its area had its own thermostat.

The heat map is not part of the loop. It is worked out for the one moment on screen.

The air pattern in `results/` comes from a 3D solve in `analytics/`. It feeds the temperature map and is never shown.

## Learning the house

`packages/twin` joins readings and physics, in both directions and by the same signal names. `sensed` turns a state into what the sensors would say, which is how Simulation mode works. `replayOf` turns what the sensors said into the loop's `Inputs`. Nothing past that point can tell a real house from a simulated one.

```text
reading ─► recording ─► replay ─► rehearse ─► least squares ─► judge ─► tuning
           35 days     Inputs,    run the      traits that      better on    one row
           by signal   usable     loop, note   miss least       unseen days?  a night
                       days       the misses
```

- **Traits** (`packages/physics/src/traits.ts`) are what readings may correct: heat loss, heat held, people and appliances, sun, and each emitter nobody has rated. Each multiplies what the house files say, so 1 is "as described". `traitsOf(house)` works the list out. What someone has measured has no trait.
- **A day is usable** when weather, sunlight and every area's valve, call or setpoint were known for 95% of it. Two usable days must come before it; the rooms are held at their readings through those, so the walls start with the heat they really had.
- **The nightly try** needs 7 days to learn from and keeps the latest 3 back. It runs on its own thread. The new traits replace the old only if they miss by a tenth less on the 3 days they never saw.
- **A tuning belongs to a description.** Each row carries a fingerprint of the untuned house and the physics. Edit either and older tunings no longer apply; the next night starts again from what is now described.
- **Traits apply everywhere**: Plan, Simulation, and the planned house, which keeps today's corrections for the parts it shares.

Trust the predictions before the parts. When something in the house files is wrong, or happens that the model has no word for, such as an open window, the traits take up the slack: rooms can be predicted to half a degree while "People and appliances" is far from the truth. The ranges cover noise and drift, not a wrong fact.

## The data

Signals are worked out from the house: a thermostat brings its temperature, setpoint and call; a valve brings its position. A signal's id is its name in the database and does not change once used.

One table, `reading`, holds what every source said. Events, burner cycles and averages are worked out from it when asked for, so there is nothing to fall out of step. Heat from a water meter is the exception: it is stored, marked `estimated`. So is what the weather service says, which is a model of the weather near the house and not a reading of it.

A second table, `tuning`, holds one row for each night's try, adopted or not. Rows are only added. The model in use is the newest adopted row for the house as described.

A reading is `good`, `estimated` or `invalid` for ever. Whether it is `stale` depends on the clock, so that is decided when it is read.

The API has five routes, all of them reads. Its shapes are in `packages/telemetry/src/api.ts`: the server checks requests with them, the web app checks answers with them, and `/api/openapi.json` is generated from them.

## How to

**Add a room or change a wall.** Edit `packages/house/nickel/niagara/`, in `shared/` if both houses have it, and run `npm run house`. It says if the floor has a gap. Its place on the plan, its heat loss and its signals follow.

**Record a radiator's size.** Give it a `rating`; the part it is made from has none. Heat supply then shows what it can give.

**Answer an open question.** Set it in the layer that knows, such as `assumptions.windows.answer = "single"` in `today/house.ncl`. Everything built on it follows, and Plan stops asking.

**Give the house a new field.** Add it to its shape in `nickel/schema/house.ncl`, then to the house. The type follows.

**Add something that acts over time.** Write a system and put it in `SYSTEMS`. If it remembers anything, that goes in `State`.

**Let readings correct something new.** Add a trait and use it where the physics makes that value. The tuner, the storage and the Model page work from `traitsOf`.

**Move a window or a wall.** Afterwards run `python -m niagara_analytics shade` in `analytics/`. It stops if the 3D model in `analytics/house_model/` has the opening somewhere else or another size, and a test fails until it has been run. The model itself is still the first app's export: Nickel has no roof, eaves or neighbors yet. Its place and bearing come from Nickel.

**Add a kind of reading.** Add it to `signalsOf`. The collector subscribes to it, the API serves it and storage takes it.

**Add a screen.** Add a folder to `apps/web/src/features/`, a route in `main.tsx` and a line in `Shell.tsx`.

**Change the database.** Add a numbered file to `migrations/`. Never edit one that has run.

## Not here yet

- The screen for replay: a recorded day beside what the loop makes of it. `rehearse` already works it out.
- Learning what the physics leaves over, such as when people are home. People and appliances are steady through the day.
- Wind. Air leaks at one rate, whatever the weather.
- The sun layer and the 3D view of the first app have not been rebuilt.
- Radiators and thermostats are placed in the house files. The first app's on-screen editor is gone.
