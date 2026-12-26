# For anyone, person or agent, changing this repo

1. Read [docs/style-guide.md](docs/style-guide.md) and [docs/architecture.md](docs/architecture.md) first.
2. Put a fact in the one place that owns it. If you are about to write a number or a name a second time, import it: units of time and angle, sums and averages are in `packages/basics`.
3. The house is in `packages/house/nickel/`. After changing it, run `npm run house` and commit `generated/` with it. Never edit `generated/`.
4. Run `npm run check` before you call anything done. Never weaken a rule in `biome.json`, or add an ignore comment, to get past it; change the code, or propose the rule change on its own.
5. The app only reads equipment. Do not add a way to write to it.
6. Never put a credential in code, tests, logs or the web app.
