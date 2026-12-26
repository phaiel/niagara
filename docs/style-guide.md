# Style guide

Three kinds of rule. **Hard rules** fail `npm run check`, so a change that breaks one cannot be finished. **Defaults** are what to do unless there is a reason, given in the change. **Judgement** is what a reviewer looks for.

A rule moves up a level only when a tool can check it. A rule nobody can check does not belong under Hard rules.

## Hard rules

| Rule | Checked by |
| --- | --- |
| **Size** | |
| A file has at most 300 lines | `noExcessiveLinesPerFile` |
| A function has at most 60 lines and 4 parameters | `noExcessiveLinesPerFunction`, `useMaxParams` |
| A function has a cognitive complexity of at most 12 | `noExcessiveCognitiveComplexity` |
| **Types** | |
| No `any`, no `!`, no `@ts-ignore` | `noExplicitAny`, `noNonNullAssertion`, `noTsIgnore` |
| Reading an array or record by key may give `undefined`, and must be handled | `noUncheckedIndexedAccess` |
| No enums, namespaces or other syntax Node cannot strip | `erasableSyntaxOnly` |
| Every promise is awaited or handled | `noFloatingPromises`, `noMisusedPromises` |
| **Boundaries** | |
| A package imports only what its `package.json` lists, which keeps the order in [architecture](architecture.md) | `noUndeclaredDependencies` |
| `packages/` are pure: no network, browser, storage or Node | `noRestrictedGlobals`, `noNodejsModules` |
| A feature of the web app never imports another feature | `noRestrictedImports` |
| No import cycles | `noImportCycles` |
| `process.env` is read only in `environment.ts` | `noProcessEnv` |
| **Clarity** | |
| Named exports only | `noDefaultExport` |
| A number has a name, except 0, 1, 2 and the numbers in house data, drawings, the simulation and tests | `noMagicNumbers` |
| No nested ternaries, no reassigned parameters | `noNestedTernary`, `noParameterAssign` |
| Raw colors live only in `theme.css`; no inline styles | `noHexColors`, `noInlineStyles` |
| **Upkeep** | |
| Formatting is the formatter's | `biome check` |
| No unused file, export or dependency | `knip` |
| No named constant or outer function is written in two files, even under another name | `duplicates` |
| Every test passes, including the match with the first app's heat loss | `vitest` |
| **The loop** (`packages/physics/src/time`) | `time.test.ts` |
| The state is all there is: saved and loaded every minute, a day comes out the same | |
| A system never changes the state it is given | |
| Heat is neither made nor lost: what comes in is stored or leaves | |
| The order areas and emitters are listed in makes no difference | |
| Steps of 15 seconds find the same day as steps of a minute | |
| In steady weather it agrees with the steady model | |
| A recorded day drives it: the same valves give the same rooms | |
| Walls agree with ISO 13786's reference wall and with the exact answer to a sudden change | `slab.test.ts` |
| The sun is where pvlib puts it, and shade was worked out for every outside wall and window as the house now describes it | `sun.test.ts` |
| **Learning** (`packages/twin`) | `twin.test.ts` |
| A recorded week put through the house it came from gives the same rooms and heat | |
| A house that is not as described is found out, trait by trait, and predicted on days the tuner never saw | |
| Nothing measured can be tuned, and traits of 1 change nothing | `traits.test.ts` |
| **The house** | |
| The house is whole: every interior square foot in exactly one area, every name known, no field misspelled | contracts in `nickel/schema/` |
| What is exported is what the Nickel files give, and nobody edits it by hand | `house:check` |
| Nickel files have at most 300 lines and are laid out by `nickel format` | `house:check` |

An ignore comment needs a reason on the same line, and is a last resort.

## Defaults

**Naming.** Use the house's own words: area, emitter, valve, circuit. Put the unit in the name when the type does not say it (`outdoorF`, `heightFt`, `btuh`). A function that gives a value is named for the value (`uValue`), one that acts is named for the act (`migrate`). No abbreviations beyond units and `x`, `d`, `i`, `j`, `k`.

**Functions over classes.** A class is for an error type or something a library asks for. State lives in a closure or in React.

**Parse at the edge.** Anything from outside (network, environment, file, message) goes through a Zod schema where it comes in. Code past that point trusts its types and does not check again.

**One schema.** A type that also needs checking is written once, as a schema, and the type comes from it. The house's shapes are in Nickel; everything else is Zod.

**Nickel.** The house is built by merging, so write what is particular and merge it with a part.

- Put a fact in the lowest layer where it is true for every house above it. If both layers say the same thing, it belongs in `shared/`.
- Name parts in a record. Nickel will not merge two different lists, so a list is only for things whose order matters or that no layer will change: wall layers, points, rectangles.
- Work a value out where it is used (`rating.lengthFt = size.length`) and never copy the result.
- Use `| default` for a value a later layer may replace. `| force` belongs in `finish.ncl` and tests, not in a house.
- Use `include` when a field takes the value of a variable with its own name; `name = name` refers to itself.
- Contracts go on the finished house only. One of ours put on earlier settles values too soon, and what depends on them stops following.

**The loop.** It is built the way a game engine is, without the engine.

- What does not change goes in `World`, what does goes in `State`, and what the house does not decide goes in `Inputs`. The clock, the weather and the setpoints are inputs, never read from inside.
- A new behavior is a new system: a function from the state to the part of it that changes. Its place in `SYSTEMS` is the only place its order is written.
- Anything that switches needs a gap between on and off, or it will switch every step.
- Solve flows at the end of the step, not the start. A flow worked out from old temperatures swings when the step is long for it.

**Learning.** The physics is tuned, not replaced.

- Test a change to the tuner on a pretend house first: its traits are known, so a wrong answer shows. `@niagara/twin/pretend` makes one, with late, noisy and rounded sensors.
- Before blaming the tuner, put the pretend house's readings through the pretend house itself. If they disagree, the replay is wrong.
- Nothing in a replay may switch by itself. A thermostat left to the loop turns at a different minute each run, and that jitter hides the slope the tuner follows.
- Never judge a tuning on days it learned from.

**Fail loudly at the start, calmly while running.** A bad house or environment stops the program. A source that stops answering is recorded in `health` and tried again.

**Unknown is a value.** Use `null` for "nobody knows" and show it as "–". Never put in a likely number. Where something cannot be drawn without one, as a heated room nobody reads on the map, the screen says it is estimated.

**Tests.** They sit beside the code as `*.test.ts`, and their names say what is true (`a floor gives no more than its surface limit allows`). Test behavior through the public function. Prefer a real database to a mock of one. Check physics by what must hold (energy in equals energy out) as well as by numbers.

**Comments** say why, or give the source of a number or formula. Code says what. Every constant from a book or standard names it.

**CSS** is a module beside its component and takes every value from the theme.

## Judgement

- **Would this be simpler as data?** A new room, wall or thermostat should be a change to `nickel/niagara/`, with no new code.
- **Is there one reason to change it?** A file that changes for two unrelated reasons is two files.
- **Has it earned its abstraction?** Wait for the third use. Two similar pieces are often better left alone.
- **Is it smaller than what it replaces?** Fewer lines is a goal; fewer ideas is a better one.
- **Would a stranger find it?** If the place for something is not obvious, fix the layout and not the search.
- **Is the change small enough to review?** One idea to a commit. Moves and formatting go on their own.

## Where these come from

- [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html): named exports, no `any`, comments
- [Nickel user manual](https://nickel-lang.org/user-manual/syntax/): merging, priorities, `include`
- [Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/): one fixed step, never tied to the screen
- [Game Programming Patterns, Update Method](https://gameprogrammingpatterns.com/update-method.html): what order hides
- [Factorio, Desynchronization](https://wiki.factorio.com/Desynchronization): saving and loading every tick to find hidden state
- [EnergyPlus, Summary of Time Marching Solution](https://bigladdersoftware.com/epx/docs/9-6/engineering-reference/summary-of-time-marching-solution.html): why every zone steps together
- [Chen et al., 2023, on identifying single- and multi-zone grey-box models](https://discovery.ucl.ac.uk/10178839/): tuned physics for homes with water heating, trained and validated on separate days
- [Google Engineering Practices](https://google.github.io/eng-practices/review/reviewer/looking-for.html): what review is for; comments explain why
- [typescript-eslint, strict configuration](https://typescript-eslint.io/users/configs): the promise and type-safety rules, here through Biome's versions
- [Node.js, type stripping](https://nodejs.org/api/typescript.html): why syntax is limited to what can be erased
- [Node.js Best Practices](https://github.com/goldbergyoni/nodebestpractices): checked environment, structured logs, clean shutdown
- [Bulletproof React](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md): folders by feature, no imports across them

The sizes (300, 60, 4, 12) are this repo's own choice. 300 lines is also ESLint's default.
