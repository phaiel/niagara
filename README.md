# Niagara

Read-only monitoring and a heat model for the hydronic heating at one house. It shows whether every room is warm, what the boiler and its circuits are doing, and where the heat goes on the coldest day. Every night it corrects the heat model by the house's own readings. It never commands equipment.

## Run it

On the NAS or any Docker host:

```sh
cp .env.example .env            # set POSTGRES_PASSWORD; add the Viessmann client ID and the broker when ready
docker compose up -d --build
docker compose run --rm niagara node apps/server/src/viessmann/authorize.ts   # once, to sign in to Viessmann
```

`WEATHER=open-meteo` in `.env` lets the server fetch the sunlight and weather that the model learns with. It sends Open-Meteo the house's place to two decimals, about a kilometre. Without it nothing is learned.

Open `http://127.0.0.1:8080`. It listens on loopback only, because the readings show when people are home. To reach it from elsewhere, put an authenticated HTTPS proxy in front.

## Work on it

Needs Node 22.18 or later. Changing the house also needs [Nickel](https://nickel-lang.org) 1.19: `cargo install nickel-lang-cli --version 1.19.0 --locked`, or a package manager's copy of that version.

```sh
npm install
npm run dev -w @niagara/web     # the web app alone; pick Simulation in the sidebar
npm run check                   # everything a change must pass
npm run fix                     # formats, and fixes what can be fixed safely
npm run house                   # after a change to the house: checks it and exports it for the app
npm run report                  # the coldest day, area by area, in the terminal
npm run sync-dist               # refresh dist/, the folder the hosted copy is published from
```

Without Nickel, `check` only makes sure the exported house is as new as its files. CI works it out again.

The storage tests run when `TEST_DATABASE_URL` names a TimescaleDB they may empty. CI always runs them.

## Where things are

```text
packages/basics      units of time and angle, sums
packages/house       what the house is: areas, walls, emitters, valves, plant
packages/physics     what heat does in it: loss, flows between areas, the temperature map
packages/telemetry   what it reports: signals, readings, and the API's shapes
packages/twin        joins the two: replays readings through the physics, and tunes it to match
apps/server          collects readings, stores them, serves them, learns from them every night
apps/web             the screens
analytics            Python: offline geometry, shade and air solves. Its learner is the first app's; packages/twin replaces it
dist                 the hosted copy of the web app, from `npm run sync-dist`
```

- [Style guide](docs/style-guide.md): the rules, and which are enforced
- [Architecture](docs/architecture.md): how the parts fit, and how to add to them
- [Decisions](docs/decisions.md): what was chosen and why
- [Display standard](docs/display-standard.md): colors, states and numbers on screen
