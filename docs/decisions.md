# Decisions

Newest first. A decision that is overturned stays, with a line saying what replaced it.

## 2026-12-25: One language, TypeScript

The house, its physics, the API and the screens are one set of types. The first app wrote the API rules in Python and again in JavaScript, and the radiator formula in both. Python stays where its libraries are the reason: the learner, and the offline geometry, sun and air solves. Rust would have added a language without removing one.

## 2026-12-25: The house is code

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
