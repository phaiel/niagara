# Display standard

How the app states a color, a state, a reading and a number. The rules are the tables in `dist/lib/display.js`; this page gives the reasons. Settings › Key shows the same tables in the app.

## Where the rules come from

| Rule | Source | How it is used here |
| --- | --- | --- |
| Gray is normal; color is kept for what needs attention; color never works alone | ISA-101 and the *High Performance HMI Handbook* | Followed, with the two exceptions below |
| "Off" is never red. Show running as a bulb that is lit or not, with its word | The same | The status light |
| Red for faults, amber for abnormal, green for normal | IEC 60073 | Red, amber and green |
| Status words for a reading: ok, stale, down, fault, unknown | Project Haystack `curStatus` | The words, unchanged |
| A shape as well as a color for each severity | IBM Carbon status indicators | Triangle for amber, circle for red, filled or ring for the light |

Two exceptions, both on purpose:

- **On is green.** Strict ISA-101 practice shows running equipment in white or a brighter gray, because a control room watches hundreds of machines. A house has a dozen, and green for on is what people expect.
- **Heat and cold have colors.** Supply and return water are the subject of the drawing, so they keep orange and blue.

ISA-101 leaves exact colors to each site. The hex values are ours.

## Color

| Color | Means |
| --- | --- |
| Gray | Normal, at rest, structure |
| Ink | Readings, and what is selected or can be pressed |
| Green | On |
| Orange | Heat, supply water, above setpoint |
| Blue | Cold, return water, below setpoint |
| Amber | Stale |
| Red | Fault, down |
| Yellow | Sun |

Controls have no hue, so a control can never be mistaken for a reading. The logo is the one exception: it is always orange.

## State

An on/off point is a light and a word: filled green for on, a gray ring for off.

| Point | On | Off |
| --- | --- | --- |
| Burner | On | Off |
| Call | On | Off |
| Valve | Open | Closed |

- The word may be dropped only where a reading takes its place, as in "Heat source ● 109°".
- In a list the light comes before the word. At the right edge of a row it comes after, so the lights line up.
- An unknown state is "–", never "Off".
- A drawing shows heat with the thing itself: an orange radiator, an orange valve, the heat glyph.

## Reading status

| Status | Means | Shown as |
| --- | --- | --- |
| OK | Current | Nothing, or "OK" in a table |
| Stale | Older than its limit | Amber triangle |
| Down | No contact with the device | Red circle |
| Fault | The device reports a problem | Red circle |
| Unknown | Nothing connected | Gray word |

A quality the table does not list shows as Fault, so new bad data never looks good.

## Numbers

| Quantity | Written | Rounded to |
| --- | --- | --- |
| Room temperature | 68.5° | 0.1° |
| Temperature difference | −0.5°, 13.0° | 0.1° |
| Setpoint, water, outdoors | 109° | 1° |
| Heat | 10,730 Btu/h | 10 Btu/h |
| Flow | 1.7 gpm | 0.1 gpm |
| Modulation | 13% | 1% |
| Hours, starts | 471 h, 778 | 1 |
| No value | – | |

A temperature on the plan is a number only where a sensor reads it. Everything calculated is color, on a scale the legend gives; on the coldest day the room panel gives the whole degree a room settles near.

- Temperatures carry ° alone. "°F" appears once per figure or form.
- The setpoint always reads "Set 69°", whatever the room is doing.
- A difference from a target always has its sign.

## Alignment

- Every card and panel insets its content by `--pad`. Text above a card starts at the same inset; a control above a card meets the card's edge.
- Every label-and-value line is `row()`: label left, value right, `--line` tall.
- In a table, numbers align right with their header, and words and lights align left.
- An icon beside centered text is centered with it.

## Checks

`lint-display` fails a page that writes a state word, a status word, a missing value or a unit itself, a theme color with no meaning or two, a color with no dark value, and a text color below its contrast floor. `test-display` checks the formats, and that every unit in the model has a rule. Alignment has no automatic check yet.
