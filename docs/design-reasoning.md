# Niagara Hydronics: design reasoning for the heating screens

Source: the Claude Doc at https://claude.ai/artifact/R9QYijrySKhXBoHwW3CNsy (copied 2026-12-22). The doc is the master copy.

Dec 22, 2026 · @Eric Theiss

## The proposal

Niagara should open on a plan of the house that answers “is every room warm?” in one look, and put everything else one click behind it. Today the screens are laid out by data source, one page or layer per thing the app measures or models. People arrive with questions instead, and the most common question has no single home.

Six changes carry the redesign:

1. **No sentences on screen.** Labels, values, units and icons only: no subtitles, captions, hints or narrative notes.
2. **Home is the house plan.** Each room shows its temperature against its setpoint. Colour appears only where a room is off target or a device has failed.
3. **An explicit status readout, never a verdict sentence.** It sits top left and holds values only: rooms in range (8 / 8), heat source (OK, or the fault and its device), data age. An off-target room also shows its offset as a number (−1.8°), so colour never carries meaning alone, and stale data reads as stale instead of looking calm.
4. **One side panel holds the detail for whatever is selected.** With nothing selected it shows the heat source. With a room selected it shows that room’s last 24 hours, its equipment, and its state as fields: call, valve, trend.
5. **Design work moves to a Plan mode drawn on the same map.** It answers in temperatures: what each room would hold on a 0 °F day, and what water temperature each room needs.
6. **Eight pages become five.** Each question gets one place, and no number appears twice on a screen.

## What the current screens get wrong

The current app answers each question in several places, in different units, and sometimes with different numbers. The audit below comes from screenshots of every page at 1440 × 900 in Simulation mode.

### Each question is scattered across pages

| Question | Where it is answered today | What goes wrong |
| --- | --- | --- |
| Is every room warm? | Rooms table, House plan, System map room chips | The landing page (Overview) shows no room temperature. The three versions show different fields. |
| Is the heat on? | Overview (burner, heat delivery), House “Right now”, System map circuit labels | The same 10,725 Btu/h appears in three layouts. |
| Is anything wrong? | Nowhere as a status; Events lists raw transitions | The reader has to scan every room and decide. |
| Why is this room cold? | House room inspector, in parts | The heat-loss figures in it disagree with each other (finding 3 below). |
| Will rooms be warm after the renovation? | House, Emitters layer, After renovation | Answers in percent and Btu/h. No room temperature appears. |
| How is the boiler doing over time? | Performance | A “Grafana not connected” card is the largest thing on the page, and on Overview too. |

The landing page answers a service technician’s questions: burner modulation, operating hours and burner starts. Those are Level 3 equipment facts (the levels are defined in the research section). Opening on them tells everyone that they matter most.

### The House page buries its own answers

1. **Three mode controls change the meaning of every number.** Four layers, two phases and Plan/3D make 16 states. The phase control disappears on the Rooms layer. A reader has to know which state they are in before any value makes sense.
2. **The Rooms layer shows each room’s state four times.** It is in the room’s fill, its label, the list row and the inspector. None of the four is the main one.
3. **The same room’s heat loss has five values.** The living-room inspector shows 8,342 Btu/h now, 363 Btu/h·°F learned, 170 Btu/h·°F modelled and 24,663 Btu/h at design. The Emitters layer gives the same room 11,553 Btu/h on the design day. Once two figures disagree, a reader stops trusting any of them.
4. **The Emitters layer mixes units and drops temperature.** The plan shows percent (91%, 156%, 422%) while the list, table and inspector show Btu/h. A walk-in closet at 422% calls for no action, and no room temperature appears anywhere on the layer.
5. **Normal operation is the loudest colour.** A heating room fills orange, which is its normal job. Red marks a hot radiator in one layer and a room that is short in another. A real fault has nothing left to stand out with.
6. **The plan’s text is too small, and it shrinks further.** At full width, room names render at 11.5 px and the setpoint lines at 8.9 px. The first-floor bath’s name is 7.1 px and its setpoint line 5.5 px. Selecting a room narrows the plan from 974 px to 594 px, so every label shrinks by 39% and every room moves.
7. **The detail opens far from what was clicked.** The inspector sits at the right edge, about 800 px from the living room. The eye has to jump across the screen and find its place again.
8. **List rows use unexplained terms.** “0 in · 5,083 out” sits over two unlabelled bars.
9. **Legends ask for memorization.** The Rooms layer has seven legend chips and the Emitters layer eight.
10. **The “Right now” card counts one thing three ways.** It shows Calling 3 of 8, Valves open 3, and Heating 3 · Satisfied 5.
11. **There is no history on the House page.** A room at 67.8° could be recovering or falling, and nothing on the screen says which.

## Who looks, and what they want to know

Three kinds of visit cover nearly every reason to open the app. Each one has its own time frame, and the screens should split along those lines.

| Visit | Who | How long, how often | What they want to know, in their words | Where it gets answered |
| --- | --- | --- | --- | --- |
| Glance | Anyone in the house, often on a phone | Seconds, several times a day | Is it warm? Is the heat on? Is anything wrong? | Home: the plan |
| Check-in | Eric | Minutes, daily or when a room feels off | Why is the front bedroom cold? Did the rooms recover this morning? Is a valve or sensor failing? Is the boiler short-cycling? | Home’s room panel, then System or History |
| Planning | Eric, sometimes with a contractor | An hour, a few times a year | Will each room stay warm on the coldest day? What is the lowest water temperature that works? Do the first-floor radiators cover the heated sunroom? What radiator does this room need? Where does the house lose heat? | Plan mode |

The glance is the most frequent visit and the least served today. It decides what sits at the top of the first screen.

The three visits look at different moments. A glance is about now, and a check-in covers the last day or week. Planning is about a hypothetical 0 °F day, sometimes in a house that has not been built yet. When live and hypothetical values share a page, a reader cannot tell which one is real. On today’s House page the living room reads 68.5° in one layer and 91% in the next, and nothing says the second describes a day that has not happened. So the time frame picks the mode, and the question picks the component within it.

The same person can be all three. Eric glancing at his phone in the morning wants the household’s answer, not the engineer’s. The design gives every visit its answer at the depth it needs and lets the next visit go one level deeper.

## What the research says, applied to this house

Control-room display standards and field studies of home thermostats point the same way: one overview of everything, values shown against what is good, colour kept for trouble, and detail only on request. A home heating system is a small process plant, so the process-control literature fits it better than generic dashboard advice. The household’s thermostat studies supply the vocabulary.

| What the research found | What Niagara does with it |
| --- | --- |
| Information seeking runs overview first, then zoom and filter, then details on demand. Details come from selecting an item. ([Shneiderman 1996](https://webspace.science.uu.nl/~telea001/uploads/VACourse/Shneiderman96.pdf)) | Home shows every room at once, and reading it needs no click. Detail appears only for the room you select. |
| Process displays form a hierarchy. Level 1 shows the operator’s whole area for awareness, and control actions are not made there. Level 2 covers one unit, Level 3 one piece of equipment, Level 4 single sensors. ([Hollifield, ISA](https://www.automation.com/article/the-high-performance-hmi)) | Home is Level 1: the whole house. A room or the heat source is Level 2. Valves, sensors and events are Level 3, on the System page. Today’s House page mixes all four levels on one screen. |
| Each value should show its normal or desired range. Analog indicators let operators scan dozens of values in seconds and catch a drift before it alarms. ([Hollifield](https://www.automation.com/article/the-high-performance-hmi)) The bullet graph pairs a measure with a target and qualitative ranges in intensities of one hue. ([Few](http://www.perceptualedge.com/articles/misc/Bullet_Graph_Design_Spec.pdf)) | A room’s temperature always sits against its setpoint and a comfort band. On the plan, the fill encodes how far a room is from its setpoint, not its heating state. |
| Use grey and muted colours, and keep bright colour for abnormal conditions. A plain screen then means nothing is wrong. ([Control.com](https://control.com/technical-articles/going-gray/)) Alarm colours are never used for anything else, and alarms are coded by shape and text as well as colour. ([Hollifield](https://www.automation.com/article/the-high-performance-hmi)) | Heating is normal, so it gets a glyph and words, not a room fill. Red appears only for a fault, always with an icon and a word. |
| Embed trends with the desirable range in the graphics; “trend on demand” works poorly. ([Hollifield](https://www.automation.com/article/the-high-performance-hmi)) | The room panel opens on the room’s last 24 hours against its setpoint band, without a button to press. |
| Situation awareness has three levels: perception, comprehension and projection. Each depends on the ones below, so a misread value spoils the interpretation built on it. ([IEEE, after Endsley](https://technav.ieee.org/topic/situational-awareness/)) | Comprehension shows as a derived value, not prose: −1.8° from setpoint with a trend arrow. Projection is a value too, such as time to setpoint, where the model supports one. Each quantity has one source per screen, because two disagreeing figures spoil both. |
| Whatever appears on the first display tells users it is important. Designs with more than two disclosure levels usually test poorly, and the way to the second level must be obvious. ([NN/g](https://www.nngroup.com/articles/progressive-disclosure/)) | There are two levels: the house, then the selection. How a number was calculated is a labelled section inside the panel, not a third panel. Burner starts and operating hours leave the landing page. |
| A shared boundary groups items, but too many decorative boxes add clutter and can create false floors. Whitespace alone groups with less visual noise. ([NN/g](https://www.nngroup.com/articles/common-region/)) | Home drops the card-per-topic layout and keeps one panel with aligned rows. |
| Fixations gather at the top and the left, and the first words of a line get the most attention. ([NN/g](https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/)) | The status readout sits top left, where scanning starts: rooms in range, heat source, data age. |
| When a thermostat showed one temperature, users read the current value as the setpoint. Users also mixed up “set to heat” with “the furnace is running”, and words like setpoint and hold confused them. ([Peffer et al. 2012](https://faculty.washington.edu/aragon/pubs/Peffer_Ergonomics_2012.pdf)) | Both temperatures are always shown, sized apart and labelled. Separate labels tell a room that asks for heat (thermostat calling) from one that gets it (valve proven open). |
| In a field study, the Nest “made no attempt to explain or account for its behavior”. Users relied on its energy history, and the authors recommend explaining the system in small pieces during routine use. ([Yang & Newman 2013](https://www.mwnewman.people.si.umich.edu/fulltext/ubicomp2013-learningtherm.pdf)) | A room’s state shows as fields (call, valve, trend) that a reader can check, never as an explanation. The panel’s 24-hour trend is the history people come back to. |
| tado’s room tiles make the room temperature the large number and put “Heating to 20°” under it (tado app screenshots, image search). | Niagara uses the same wording and the same order of size on each room. |

One caveat carries over from the control room. Operators often dislike grey screens at first and come round with use ([Control.com](https://control.com/technical-articles/going-gray/)). A family is not trained operators, so Niagara keeps its own palette for the frame and applies the colour discipline to the plan and its values.

## Structure: two modes on one map, two levels deep

The app splits by time frame into live screens and one planning screen. Every question is answered within two steps of the rail.

| Rail item | What it answers | What it takes over |
| --- | --- | --- |
| Home | Is the house warm? Is the heat on? Is anything wrong? Why is this room off? | The Overview page’s room counts, the Rooms page, the House page’s Rooms layer |
| System | What is the equipment doing? | The Overview page’s boiler card and distribution table, System map, Equipment, Events |
| History | How did the house do over days and weeks? | Performance, plus each room’s longer trends |
| Plan | Will the house stay warm on the coldest day, today and after the renovation? | The House page’s Emitters, Heat loss and Sun layers |
| Settings | Where does the data come from? | Data sources and the Grafana setup |

*Diagram: Every question sits two steps from the rail (Display levels · four rail items, two levels each)*

Rail\
Level 1: the screen\
Level 2: the side panel\
Live: now and the recent past\
Home · Status readout and house plan · each room's temperature vs setpoint · colour only where something is off · The selection · a room: 24 h trend, call, valve · a room: its equipment, heat in Btu/h · nothing selected: heat source, outside\
System · Schematic · boiler, circuits, valves, sensors · live readings on the drawing · Selected device · readings, state, recent events · links back to the rooms it serves\
History · Days and weeks · time each room spent below setpoint · gas use, boiler cycles · Selected day · each room's temperature and calls · boiler firing, outdoor temperature\
Hypothetical: a 0 °F design day, for today's house or the renovation\
Plan · Design-day plan · temperature each room would hold · water temperature each room needs · tabs: Radiators, Envelope · Selected room · design load and where it goes · radiator sizes, to edit and save · move a radiator (renovation only)

Each row reads left to right: the rail item opens a Level 1 screen, and selecting something on it fills the Level 2 panel. Live screens and the Plan screen never share a page.

Home and Plan draw the same house plan, so people learn where the rooms are once. Plan mode still has to look different enough that no one takes a design-day figure for a reading. Its header says “Planning · 0 °F design day”, its frame is dashed, and it shows no live values.

System keeps the schematic as its Level 1 because equipment questions are about flow and connection, which the schematic already shows. Rooms appear on it only as the loads at the end of each circuit, and their temperatures stay on Home.

## Now mode: the components

Home has four components, and each one answers one question. Every label on screen is a noun, a value or a short state; none is a sentence.

| Component | Question it answers | At rest | Hover | Click | Detail goes to |
| --- | --- | --- | --- | --- | --- |
| Status readout | Is anything wrong? | Rooms in range 8 / 8 · Heat source Firing 109° · Outside 45° · Data 12 s | Names of the off-target rooms; fault code | Rooms field: steps through off-target rooms. Heat source field: selects the house. | Side panel |
| House plan | Is every room warm? Is the heat on? | One tile per heated room, both floors | Preview card next to the room: temperature, setpoint, call, valve, 6 h sparkline | Selects the room (accent outline) | Side panel |
| Side panel | Why is this room off? What is the heat source doing? | The house: heat source, outside, recent events | Row highlight | Opens the linked room or device | Itself, or System for a device |
| List view (toggle with the plan) | Which room is furthest off? | Sortable rows: room, temperature, setpoint, offset, call, valve, since | Row highlight | Selects the room | Side panel |

The list view replaces today’s Rooms page. It is the same selection on a different figure, not a second copy on screen.

### Room tile states

A tile holds three things: the room name (small), the temperature (large, one decimal), and one state label. The fill carries only the offset from setpoint; faults use an icon and a red outline, never the fill.

| State | Condition | Fill | Mark | State label |
| --- | --- | --- | --- | --- |
| In range | Within the comfort band | None | None | Set 69° |
| Heating, in range | Valve proven open | None | Heat glyph; the room’s radiators drawn warm | Heating to 69° |
| Below | More than the band below setpoint | Cool tint, two steps | Offset as a number, −1.8° | Heating to 69° or Set 69° |
| Above | More than the band above setpoint | Warm tint, two steps | Offset, +1.6° | Set 69° |
| Call not answered | Calling longer than the proving time, end switch still open | None | Fault icon, red outline | Valve not open |
| No reading | Last reading older than the stale limit | Grey hatch | Fault icon | No reading · 25 min |
| Unheated | No zone serves it | Architecture only | None | Name only |

The comfort band, the proving time and the stale limit go in config, with tests, like every other threshold in the app. A tile too small for three lines (a closet, a bath) shows the temperature only and moves the rest into the hover card. No text on the plan renders below 11 px.

### Side panel, house selected

1. **Heat source.** Boiler: Firing or Standby, or the fault code. Radiators: 109° → 96°. Floors: 92° → 84°.
2. **Outside.** Now, plus tonight’s low if a forecast source is connected.
3. **Recent.** The last five events as rows: time, room or device, event (Call on, Valve open, Reached 69°). A row selects its room.

### Side panel, room selected

1. **Header.** Room name, floor, close.
2. **Now.** Temperature (large), setpoint, offset. Fields: Call (On since 6:02), Valve (Open, proven), Trend (▲ 0.6°/h), To setpoint (≈ 7:10, only when the trend supports an estimate).
3. **Last 24 hours.** Room temperature against the setpoint band, with the hours of heat call shaded. Outdoor temperature sits in a thin strip underneath with its own scale, never on a second axis.
4. **Equipment.** Thermostat (reading age), valve (state), and each radiator or floor (its size, or No size linking to Plan).
5. **Heat (collapsed).** In now and loss now, in Btu/h, each with its basis: Learned · 14 nights, or Modelled.
6. **Links.** System map for the valve, and Plan for this room.

## Plan mode: the components

Plan mode answers two questions on one screen: which rooms would fall short on a 0 °F day, and what water temperature the house needs. It answers both in degrees, so it speaks the same unit as Home.

| Component | Question it answers | At rest | Hover | Click |
| --- | --- | --- | --- | --- |
| Scenario bar | Which house, at what water temperature? | Planning · 0° out · 68° in · Today’s house / After renovation · Radiators 160° · Floors 120° · Lowest that works 166° (Living room) | None | Toggle the scenario; drag a supply value; Use sets the lowest that works |
| Status readout | How many rooms hold setpoint? | Rooms holding 68° 7 / 13 · Short 1 · No heat 1 · No size 4 | Room names per count | Steps through those rooms |
| Design-day plan | Which rooms fall short? | Each tile shows the temperature the room would hold at 0° out | Held temperature, water needed, load | Selects the room |
| Water temperature strip | What water temperature does each room need? | One row per circuit; a dot per room at the supply it needs; a line at the chosen supply | Room, water needed | Selects the room; dragging the line changes the supply |
| Side panel | What does this room need? | The selected room’s load, radiators and sizes | Row highlight | Edits sizes; moves a radiator (renovation only) |
| Radiator schedule (toggle with the plan) | What is installed, and what does it give? | Rows: room, radiator, size, EDR, output at the chosen supply, room holds | Row highlight | Selects the room |

### Why held temperature, not percent

Percent of load forces the reader to work out what 91% feels like, and anything over 100% carries no action. The held temperature is the consequence itself: 65° in the living room on the coldest night. Covered rooms read 68° in neutral, so only the short rooms draw the eye. Btu/h stays in the side panel, where sizing a radiator needs it.

### The water temperature strip

The strip is the one chart in Plan mode. Its axis runs from 90° to 190°, the supply range in config. Radiators and floors get separate rows because the mixing valve gives the floors their own supply.

- A dot left of the line is a room the chosen supply covers. A dot right of it is a room that would fall short, drawn in the cool tint and labelled with its name.
- The rightmost dot is the room that sets the boiler temperature. Adding radiator capacity to that room moves its dot left and lowers the whole system’s water temperature.
- Rooms without radiator sizes sit at the end of the row under No size, never as a guessed dot.

Each comparison is a position on one shared scale, so a reader sees which room drives the supply without reading a single number.

### Side panel, room selected

1. **Header.** Room name. Holds 65° · Needs 166° water.
2. **Design load.** One figure in Btu/h, with a stacked bar of its parts: walls and windows, air leakage, ceiling. The assumptions sit beside it (0.35 ACH, R-30 ceiling) and link to the Envelope tab.
3. **Radiators.** One row each: type and size fields, output at the chosen supply, and the old-rule figure in small type. The old rule appears only here.
4. **To cover it.** Shown only for a short room: the EDR still needed at the chosen supply, with one matching size, such as +26 ft² EDR ≈ 3-column 26″ × 7.
5. **Move a radiator here.** Shown only for the renovation scenario. Moves are labelled What-if and are never saved to the equipment record.
6. **Save sizes and Discard.** Sizes are equipment data and saved explicitly, as today.

### Envelope tab

The 3D model, heat loss by surface, the what-if assumptions and sun by facade move here. These inputs change every room’s design load, so they belong with planning. Daily use never needs them.

### Worked example: the sunroom question

These numbers come from the current check with example living-room sizes entered for the screenshots. They are not Eric’s radiators.

| Room, after the renovation | Design load | Emitters at 160° | Holds at 0° out | Needs |
| --- | --- | --- | --- | --- |
| Living room, radiator 3 moved out | 8,550 Btu/h | 7,823 Btu/h | 65° | 166° water |
| TV room, radiator 3 moved in | 2,976 Btu/h | 4,631 Btu/h | 68° | Below 160° |
| Entry | 975 Btu/h | None | No heat | A radiator, or open to the TV room |

Plan mode would show this as one cool tile (living room, 65°), one outlined tile (entry, No heat) and the living-room dot just right of the 160° line.

## Numbers, units and colour

Every quantity has one unit, one precision and a fixed set of places where it may appear. Percentages leave the house screens entirely.

| Quantity | Unit, precision | May appear on |
| --- | --- | --- |
| Room temperature | °F, one decimal | Home tiles, room panel, History |
| Setpoint | °F, whole | Beside every room temperature, never alone |
| Offset from setpoint | °F, one decimal, signed | Off-target tiles, room panel, list view |
| Water temperature | °F, whole | House panel, System, Plan strip and scenario bar |
| Outdoor temperature | °F, whole | Status readout, house panel, History |
| Held temperature (design day) | °F, whole | Plan tiles, Plan room panel |
| Heat flow | Btu/h, to the nearest 10 | Room panel’s Heat section, Plan room panel, radiator schedule, System circuits; never on a Level 1 figure |
| Heat loss coefficient | Btu/h·°F | Plan room panel only, as the basis of the design load |
| Percent | None on house screens | Boiler modulation stays on System as the boiler’s own reading |

The unit °F appears once per figure, in its axis or header. Values elsewhere carry only °. When two sources exist for one quantity, such as learned and modelled heat loss, the screen shows the one in use and names its basis. The other appears only in a calibration view.

### Colour roles

| Role | Colour | Used for | Never used for |
| --- | --- | --- | --- |
| Structure | Greys | Walls, fixtures, labels, in-range values | Status |
| Below target | Cool blue, two intensities | Rooms colder than the band now; rooms that would fall short on the design day | Water or pipes |
| Above target | Warm tint, two intensities | Rooms warmer than the band | Heating state |
| Fault | One red, always with an icon and a label | Stale sensor, valve not proving, boiler fault | Hot radiators, short rooms in Plan |
| Heat flowing | Muted terracotta on radiator symbols | Radiators whose valve is proven open | Room fills |
| Selection | The app’s accent, as an outline | The selected room, dot or row | Status |
| Hypothetical | Dashed strokes | Moved radiators, the Plan frame | Live values |

Blue means colder than wanted in both modes, now or on the design day. The fault red and the heat terracotta sit close for some colour-blind readers, so faults always carry an icon and a label. The final palette goes through the palette validator against both light and dark surfaces before it ships.

## Interaction and layout

One thing is selected at a time, and one fixed panel shows it. The plan never moves or resizes when the selection changes.

*Diagram: Status, plan, panel: the same reading order in both modes (Layout and reading order · Now and Plan)*

Now (Home)\
Rail\
1 · Status readout · 8 / 8 in range · heat source · data age\
2 · House plan, both floors · First floor · Second floor\
3 · Side panel · house: heat source, outside, · recent events · room: now, 24 h, equipment · heat in Btu/h, collapsed\
Plan, drawn dashed\
Rail\
1 · Scenario bar and status · Today / Renovation · supplies · lowest that works · 7 / 13\
2 · Design-day plan, same map · temperature each room would hold · First floor · Second floor\
3 · Water temperature strip · each room's need vs your supply · supply · short\
4 · Selected room · holds, water needed · design load and its parts · radiator sizes, save · move here (renovation)

Both modes share the skeleton: status at the top left, the plan as the largest figure, the panel on the right. Plan mode adds the water temperature strip under its plan and draws every frame dashed.

### Rules

1. **One selection, shared.** The plan, the list view, the strip and the status readout all select through the same state. Nothing selected means the house.
2. **Hover previews, click selects.** The hover card sits beside the room and never changes the panel. Escape, or a click on empty space, returns to the house.
3. **The panel is a fixed column.** It never overlays the plan and never pushes it. Today’s drawer shrinks the plan by 39% on every click; this layout removes that.
4. **Switching modes keeps the selection.** Living room in Now becomes living room in Plan, so the two answers sit one click apart.
5. **The address carries mode and selection,** for example #home/living or #plan/renovation/living. A link opens the same view.
6. **Edits happen only in Plan’s panel.** Sizes save explicitly; what-if moves are labelled What-if and stay in the browser.
7. **The rail shows a label under each icon.** Five nouns replace eight unlabelled icons.

### Sizes at 1440 × 900

| Region | Width | Holds |
| --- | --- | --- |
| Rail | 72 px | Five icons, each with its label |
| Status readout | Plan width, 40 px tall | Fields only |
| Plan | About 920 px | Both floors side by side, street at the bottom; text never below 11 px |
| Side panel | 400 px | The selection |

Below 1100 px the floors stack and the panel becomes a bottom sheet. On a phone, tap selects and there is no hover card.

## What gets cut

Everything below leaves its current place; nothing the app measures is lost.

| Today | Goes to | Why |
| --- | --- | --- |
| Overview page | Home replaces it; the boiler card and distribution table go to System | The landing page should answer the most frequent question |
| Grafana “Not connected” cards on Overview and Performance | Settings | An empty integration is not news |
| Rooms page | Home’s list view | Same objects, same selection |
| Equipment and Events pages | System, as its device list and event log | Level 3 detail belongs under the schematic |
| House layers Rooms, Emitters, Heat loss, Sun | Home (live), Plan (design), Plan’s Envelope tab | Modes follow the time frame, not the data source |
| Phase control on the House page | Plan’s scenario toggle | Only design work has two houses |
| Plan and 3D toggle on the live view | 3D lives only in the Envelope tab | Surfaces matter for heat loss, not for room status |
| “Right now” card: Calling, Valves open, Heating and Satisfied | Status readout (rooms in range) and the house panel (heat source) | One count instead of three |
| Rooms list in the right column | Removed; the plan and its list view carry it | It repeated the plan |
| Legend chips with counts | Removed; tiles carry their own labels | No legend to memorize |
| “set 69° · Satisfied” sublines | Set 69°, or Heating to 69° | One state label |
| “0 in · 5,083 out” and its bars | Room panel’s Heat section, collapsed | Btu/h is Level 2 |
| Percentages on the Emitters plan | Held temperature | A consequence, not a ratio |
| Radiator table under the plan | Plan’s radiator schedule, as a toggle | One figure at a time |
| Inspector’s Demand block (learned, modelled, at design, water needed) | One design load with its basis, in Plan’s room panel | One number per quantity |
| Card subtitles, hints and footnotes (“Click a room for details”, “Simulated values”, the assumptions note) | Removed; the mode badge says Simulation | No sentences on screen |
| Header meta “House model · 12/22/2026 · Jan 2026 weather” | Envelope tab, as two labelled fields | Model provenance is planning detail |

## Decisions for Eric

Seven choices shape the build; each has a recommendation.

| Decision | Options | Recommendation |
| --- | --- | --- |
| Landing page | Home plan; keep Overview | Home plan |
| Comfort band | ±0.5°, ±1°, ±2° around setpoint | ±1°, set in config |
| How heating shows | Glyph and warm radiators; room fill as today | Glyph and warm radiators, so fill stays for offset |
| Plan mode’s big number | Held temperature; water temperature needed | Held temperature on the plan, water needed on the strip |
| Rail | Five items; keep eight | Five: Home, System, History, Plan, Settings |
| Main device | Desktop; phone; wall tablet | Desktop and phone first; a wall tablet changes the type sizes |
| Tonight’s low on Home | Add a forecast source; leave it out | Add one only if a free source fits the read-only rule |

Two inputs from the earlier pass still block real Plan numbers: each radiator’s size and wall, and whether the second-floor bath has heat today.

## Sources

- Ben Shneiderman, [The Eyes Have It: A Task by Data Type Taxonomy for Information Visualizations](https://webspace.science.uu.nl/~telea001/uploads/VACourse/Shneiderman96.pdf), 1996
- Bill Hollifield, [The High Performance HMI](https://www.automation.com/article/the-high-performance-hmi), Automation.com / ISA
- [Going Gray: A New HMI Standard](https://control.com/technical-articles/going-gray/), Control.com
- Stephen Few, [Bullet Graph Design Specification](http://www.perceptualedge.com/articles/misc/Bullet_Graph_Design_Spec.pdf), Perceptual Edge
- [Situational Awareness](https://technav.ieee.org/topic/situational-awareness/), IEEE TechNav, after Endsley 1995
- Jakob Nielsen, [Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/), Nielsen Norman Group
- [The Principle of Common Region](https://www.nngroup.com/articles/common-region/), Nielsen Norman Group
- [F-Shaped Pattern of Reading on the Web](https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/), Nielsen Norman Group
- Peffer, Perry, Pritoni, Aragon and Meier, [Facilitating energy savings with programmable thermostats](https://faculty.washington.edu/aragon/pubs/Peffer_Ergonomics_2012.pdf), Ergonomics, 2012
- Rayoung Yang and Mark Newman, [Learning from a Learning Thermostat](https://www.mwnewman.people.si.umich.edu/fulltext/ubicomp2013-learningtherm.pdf), UbiComp 2013
- Screens viewed for this pass: tado° app room tiles and a RealPars high-performance HMI example, through Bing image search; every Niagara page, screenshotted at 1440 × 900 in Simulation mode
- Earlier screenshot pass: `docs/rooms-design-notes.md` in the repo (tado°, ecobee, Uponor, ViCare, Home Assistant, UniFi Design Center, Niagara 4, Heat Engineer, Heatpunk)
