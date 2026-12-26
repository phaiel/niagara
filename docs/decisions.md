# Decisions

Newest first. A decision that is overturned stays, with a line saying what replaced it.

## 2026-12-26: The house learns from its readings

Every night the physics is tuned to the last few weeks and the result is used only if it does better on days it never saw. Tuned physics was chosen over a model learned from data alone because each number still means something: it can say what new windows would do, and it needs far less data. Machine learning may later take what the physics leaves over.

What the search settled, all of it on pretend houses whose answers were known:

- Rooms are held at their readings for the two days before a comparison. Settled guesses left the brick walls so wrong that even the true house started 1.2° off.
- The one radiator on no known valve runs when most others do. Given a thermostat of its own it kept 68° through every setback, and its circuit seemed to use 20 to 40% too much heat overnight.
- Rooms miss together and for hours on end, so their misses are not counted as separate evidence. Counted that way, ranges came out several times too narrow.
- Water temperature is given as recorded. A guessed boiler curve would be learned as radiator size.

The learning runs in the server on its own thread. The first app's Python learner did a similar job on its own description of the house; keeping it would have meant two.

## 2026-12-26: Sunlight comes from Open-Meteo

Nothing in the house measures it, and without it the tuner would learn sunny afternoons as insulation. It is off unless `WEATHER` names it, because it sends the house's place, to a kilometre, to someone else.

## 2026-12-25: The house runs in time

The steady model says where temperatures settle. How long recovery takes, or how often the boiler cycles, needs heat to be stored, so the physics now also steps through time. Simulation mode runs on it; its rooms used to be fixed numbers and its history a sine wave.

It follows a game engine's rules (one fixed step, state apart from behavior, systems in one written order) and uses no engine or entity library. Those exist to update thousands of things sixty times a second, and this is 21 areas once a minute.

The step is backward Euler, a minute long. Danish measurements of one house found responses from 40 seconds to 19 hours, and a method that works from the start of the step would need steps short enough for the quickest of them.

What is stored where comes from published densities, and two unknowns are questions: what the old walls are finished with, and how much water the old radiators hold. Neither changes the heat the house needs.

## 2026-12-25: The house is Nickel

Replaces "The house is code". The house is layers of Nickel merged together: what both houses share, then what is particular to today's or the planned one, then a what-if. A value worked out from another follows it through every layer, two layers that disagree stop the export, and a house file can hold only data.

It is written once. Each shape in `nickel/schema/house.ncl` gives the contract, and through JSON Schema the TypeScript type. Nickel's own record contracts would give the first but not the second. The export is JSON, committed, so running the app needs no Nickel.

The planned house sits beside today's on the shared layer and not on top of it, because a layer cannot take away what one below it put in.

## 2026-12-25: One language, TypeScript

The physics, the API and the screens are one set of types. The first app wrote the API rules in Python and again in JavaScript, and the radiator formula in both. Python stays where its libraries are the reason: the learner, and the offline geometry, sun and air solves. Rust would have added a language without removing one.

## 2026-12-25: The house is code

Replaced by "The house is Nickel". The shape does not need writing twice.

House files are TypeScript, checked by a schema. Nickel was the other candidate. It would have needed the same shape written twice, once as its contracts and once as TypeScript types, and what it offers here (merging, checks) functions and Zod already give. A program in another language can read the parsed house as JSON.

## 2026-12-25: An area is space at one temperature

Lumping the left bedroom with its closet, and the halls together, put that bedroom's heat 16% off. This is also how EnergyPlus defines a zone.

## 2026-12-25: Walls are stated, not measured from a mesh

The first app took wall areas from a 3D export. The house files give each wall a length, an average height and its openings. The two agree within 1% for the house and 3% for any area, and the files can be read and corrected by hand.

## 2026-12-25: The ground has its own temperature

The first app put the soil under the basement at outdoor air temperature. ISO 13370's steady flow is a yearly average, so it belongs with the year's average temperature, about 51 °F. On a −10 °F day this moves the basement from 19 to 35 °F and the house from 37,600 to 36,500 Btu/h. The calibration was redone with it.

## 2026-12-25: No hosted copy

The hosted worker repeated the API over a second database and held boiler data only.

## 2026-12-25: Nothing in the app writes

The house changes in code, with its checks and history, so there is no editor, no admin token and no write route.

## 2026-12-25: Readings are the only stored fact

Events and cycles are worked out when asked for. The first app kept them in their own tables, updated as readings arrived, which needed locks and a rule for every gap.
