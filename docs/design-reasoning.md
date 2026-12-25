# Niagara Hydronics: design reasoning for the heating screens

Source: the Claude Doc at https://claude.ai/artifact/R9QYijrySKhXBoHwW3CNsy (copied 2026-12-23). The doc is the master copy.

Dec 23, 2026 · @Eric Theiss

## The proposal

Niagara should open on a plan of the house that answers “is every room warm?” in one look, and put everything else one click behind it. Today the screens are laid out by data source, one page or layer per thing the app measures or models. People arrive with questions instead, and the most common question has no single home.

Seven changes carry the redesign:

1. **No sentences on screen.** Labels, values, units and icons only: no subtitles, captions, hints or narrative notes.
2. **Home is the house plan.** Each room shows its temperature against its setpoint. Colour appears only where a room is off target or a device has failed.
3. **An explicit status readout, never a verdict sentence.** It sits top left and holds values only: rooms in range (8 / 8), heat source (OK, or the fault and its device), data age. An off-target room also shows its offset as a number (−1.8°), so colour never carries meaning alone, and stale data reads as stale instead of looking calm.
4. **One side panel holds the detail for whatever is selected.** With nothing selected it shows the heat source. With a room selected it shows that room’s last 24 hours, its equipment, and its state as fields: call, valve, trend.
5. **Design work moves to a Plan screen** drawn on the same map. It answers in temperatures: what each room would hold on a −10 °F day, and, in the room’s panel, the water temperature that room needs. The model behind it (heat loss, sun, what-ifs) is a set of layers on the same plan.
6. **Eight pages become five.** Home, System, History, Plan, Settings. Each question gets one place, and no number appears twice on a screen.
7. **Each house is its own entry, picked in the top bar.** The renovation is a planned house beside today’s, not a switch on it.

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
| Planning | Eric, sometimes with a contractor | An hour, a few times a year | Will each room stay warm on the coldest day? What water temperature does this room need? Do the first-floor radiators cover the heated sunroom? What radiator does this room need? Where does the house lose heat? | Plan |

The glance is the most frequent visit and the least served today. It decides what sits at the top of the first screen.

The three visits look at different moments. A glance is about now, and a check-in covers the last day or week. Planning is about a hypothetical −10 °F day, sometimes in a house that has not been built yet. When live and hypothetical values share a page, a reader cannot tell which one is real. On today’s House page the living room reads 68.5° in one layer and 91% in the next, and nothing says the second describes a day that has not happened. So the time frame picks the mode, and the question picks the component within it.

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

The app splits by time frame into live screens and one planning screen: Plan, with the model's results as layers. Every question is answered within two steps of the rail.

| Rail item | What it answers | What it takes over |
| --- | --- | --- |
| Home | Is the house warm? Is the heat on? Is anything wrong? Why is this room off? | The Overview page’s room counts, the Rooms page, the House page’s Rooms layer |
| System | What is the equipment doing? | The Overview page’s boiler card and distribution table, System map, Equipment, Events |
| History | How did the house do over days and weeks? | Performance, plus each room’s longer trends |
| Plan | Will each room stay warm on the coldest day? | The House page’s Emitters layer |
| Settings | Where does the data come from? What is missing from the model? | Data sources, the Grafana setup, and radiators without a size, counted per room |

*Diagram: Every question sits two steps from the rail (Display levels · five rail items, two levels each)*

Rail\
Level 1: the screen\
Level 2: the side panel\
Live: now and the recent past\
Home · Status readout and house plan · each room's temperature vs setpoint · colour only where something is off · The selection · a room: 24 h trend, call, valve · a room: its equipment, heat in Btu/h · nothing selected: heat source, recent events\
System · Schematic · boiler, circuits, valves, sensors · live readings on the drawing · Selected device · readings, state, recent events · links back to the rooms it serves\
History · Days and weeks · time each room spent below setpoint · gas use, boiler cycles · Selected day · each room's temperature and calls · boiler firing, outdoor temperature\
Planning: the coldest day and the model behind it, for the house picked in the top bar\
Plan · Design-day plan · temperature each room would hold · short rooms tinted, with the shortfall · Selected room · holds, water needed, design load · radiator sizes, to edit and save · move a radiator (planned house only)\
Plan layers · heat loss, on the plan or the 3D house · where the house loses heat · what-ifs, sun by facade · learned rooms (live house only) · Selected surface · area, U-value, UA · heat at design in Btu/h

Each row reads left to right: the rail item opens a Level 1 screen, and selecting something on it fills the Level 2 panel. Live screens and the planning screens never share a page.

Home and Plan draw the same house plan, so people learn where the rooms are once. Plan still has to look different enough that no one takes a design-day figure for a reading. Its heading reads Coldest day, 0 °F outside, its floor frames are dashed, and it shows no live values.

System keeps the schematic as its Level 1 because equipment questions are about flow and connection, which the schematic already shows. Rooms appear on it only as the loads at the end of each circuit, and their temperatures stay on Home.

### Houses

The top bar picks the house. Today’s house and the renovation are separate houses, each with its own rooms and radiators. The renovation is a planned house with no readings, so its rail holds only Plan and Settings, and a link to a live page opens Plan. Switching houses clears the selection.

## Now mode: the components

Home has four components, and each one answers one question. Every label on screen is a noun, a value or a short state; none is a sentence.

| Component | Question it answers | At rest | Hover | Click | Detail goes to |
| --- | --- | --- | --- | --- | --- |
| Status readout | Is anything wrong? | Rooms in range 8 / 8 · Heat source Firing 109° · Outside 45° · Data 12 s | Names of the off-target rooms; fault code | Rooms field: steps through off-target rooms. Heat source field: selects the house. | Side panel |
| House plan | Is every room warm? Is the heat on? | One tile per heated room, both floors | Preview card next to the room: temperature, setpoint, call, valve, 6 h sparkline | Selects the room (accent outline) | Side panel |
| Side panel | Why is this room off? What is the heat source doing? | The house: heat source, recent events | Row highlight | Opens the linked room or device | Itself, or System for a device |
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
2. **Recent.** The last five events as rows: time, room or device, event (Call on, Valve open, Reached 69°). A row selects its room.

### Side panel, room selected

1. **Header.** Room name, floor, close.
2. **Now.** Temperature (large), setpoint, offset. Fields: Call (On since 6:02), Valve (Open, proven), Trend (▲ 0.6°/h), To setpoint (≈ 7:10, only when the trend supports an estimate).
3. **Last 24 hours.** Room temperature against the setpoint band, with the hours of heat call shaded. Outdoor temperature sits in a thin strip underneath with its own scale, never on a second axis.
4. **Equipment.** Thermostat (reading age), valve (state, linking to the valve on System), and each radiator or floor with its size. A room whose radiators have no size shows their count; Settings › Model lists the missing sizes.
5. **Heat (collapsed).** In now and loss now, in Btu/h, each with its basis: Learned · 14 nights, or Modeled.
6. **Links.** System map for the valve, and Plan for this room.

## Plan: the components

Plan answers one question for the house picked in the top bar: how much heat each room takes to hold its thermostat on a −10 °F day. Today's rooms are taken to hold, because they do. For a planned house it also answers which rooms would fall short. Each room’s panel adds the water temperature that room needs.

| Component | Question it answers | At rest | Hover | Click |
| --- | --- | --- | --- | --- |
| Heading | Which day is this? | Coldest day · −10 °F outside | None | None |
| Design-day plan | Which rooms fall short? | Each tile shows the temperature the room would hold at 0° out. A short room adds the cool tint and its shortfall (−3°). No heat on a room with no emitters; the name only on a room without radiator sizes. | Holds, water needed | Selects the room |
| Side panel | What does this room need? | The selected room’s load, radiators and sizes. Nothing selected: the house, plus spare radiators on a planned house | Row highlight | Edits sizes; moves a radiator (planned house only) |

### Why held temperature, not percent

Percent of load forces the reader to work out what 91% feels like, and anything over 100% carries no action. The held temperature is the consequence itself: 65° in the living room on the coldest night. Covered rooms read 68° in neutral, so only the short rooms draw the eye. Btu/h stays in the side panel, where sizing a radiator needs it.

### Side panel, room selected

1. **Header.** Room name. Holds 65° · Needs 166° water.
2. **Heat flow.** Where the room's heat comes from and where it goes, in Btu/h: emitters, walls, windows, air leakage, ceiling and the rooms around it. The two sides are equal.
3. **Radiators.** One row each: type and size fields, output at the design supply from config, and the old-rule figure in small type. The old rule appears only here.
4. **To cover it.** Shown only for a short room: the EDR still needed at the design supply, with one matching size, such as +26 ft² EDR ≈ 3-column 26″ × 7.
5. **Move a radiator here.** Shown only for a planned house. Moves are labelled What-if and are never saved to the equipment record.
6. **Edit sizes, then Save sizes or Discard.** Sizes are equipment data and saved explicitly, as today.

### Worked example: the sunroom question

These numbers come from the current check with example living-room sizes entered for the screenshots. They are not Eric’s radiators.

| Room, after the renovation | Design load | Emitters at 160° | Holds at 0° out | Needs |
| --- | --- | --- | --- | --- |
| Living room, radiator 3 moved out | 8,550 Btu/h | 7,823 Btu/h | 65° | 166° water |
| TV room, radiator 3 moved in | 2,976 Btu/h | 4,631 Btu/h | 68° | Below 160° |
| Entry | 975 Btu/h | None | No heat | A radiator, or open to the TV room |

On the renovation house, Plan shows this as one cool tile (living room, 65°, −3°) and one tile outlined in blue (entry, No heat).

## Analytics: layers on the plan

Analytics was a page beside Plan that answered the same questions about the same rooms, so it is now part of Plan. The plan shows one layer at a time, and the panel shows the results for the selected room or the house.

| Layer | Each room shows | On the walls | Now and coldest day |
| --- | --- | --- | --- |
| Temperature | The reading, where there is a sensor; everything else is color | Sensors at their places, and the doors, which open and close with a click | Both |
| Heat loss | Btu/h out through its walls, windows, air and ceiling | Each wall and window by Btu/h·ft² | Both |
| Heat supply | Now: the meter's heat. Coldest day: what it needs, and what its emitters can give | | Both |
| Sun | January kWh through its windows, walls and ceiling | Each window and wall by kWh/ft² | January |

Heat loss and Sun also open on the 3D house. A room's panel lists where its heat comes from and where it goes, and the two sides are equal.

### How the heat map is calculated

Both floors are a grid of 6-inch cells. Each cell trades heat with the cells beside, above and below it, and with outdoors through the walls, windows, ceiling and air leakage it touches. That is one linear system per house (about 8,000 cells), solved directly in the page in well under a second.

This is a zonal model: between one temperature per room, which hides the gradients, and full airflow simulation, which is far too slow for a page. The gradient inside each room comes from a 3D airflow model run once for today's house, radiators on and off, and stored (`python -m niagara_analytics air`). The page adds it to each room's calculated temperature, and it shrinks with the difference to outdoors. The planned house has no such run and keeps the zonal gradient. The airflow itself is for calculation and is never drawn.

- **Readings set the level.** A sensor with a place fixes the temperature at that spot; a thermostat without one fixes the room's average.
- **Emitters shape the gradient.** While a valve is open the heat starts at the radiators or the floor panels. Otherwise it is heat stored in the room.
- **The learner refines it.** Once it publishes a room's heat loss from live readings, that replaces the figure from the drawings.
- **The picture is what each spot feels.** Air mixes well, so a room's air is nearly one temperature, and a map of it is a map of blocks. People do not feel only air: half of what a seated person feels is the surfaces around them. So each cell looks around in 72 directions, through open doors, to the first face it meets: a window, brick, a partition, a radiator. It adds the ceiling above and the floor below, each weighted by how much of the view it fills, and averages that with its air (operative temperature, ASHRAE 55). The numbers in the panel stay air temperatures, which is what a thermostat reads.
- **A Gaussian of 1.25 ft smooths the picture** and goes through open doorways. It stops at walls: when it crossed them, the sunroom colored the living room while the outdoors, which has no cells, colored nothing. It changes only the picture.
- **Colors go by the degree.** White is the target and the scale runs 8° to either side, so equal differences look equal. The target is the average setpoint now, and 68° on the coldest day.
- **Doorways carry most of the heat between rooms.** Warm air leaves at the top and cool air comes back at the bottom, and the heat grows with the 1.5 power of the temperature difference (Brown and Solvason). A closed door passes only what leaks around it. Opening or closing one re-solves in a few milliseconds.
- **Rooms with too little emitter settle.** Where every size is known, the room's temperature is where its emitters' heat plus what comes through its doors equals its loss.
- **Assumed, until sensors tune them:** how freely air mixes inside a room, the discharge coefficient of a doorway, the leak around a closed door, and which doors are usually closed. They are in `rooms_plan.toml`.
- **Checked against the boiler.** Every heat path is scaled so the house loses what one gas reading says it does (`docs/house-model.md`).
- **Left out:** heat stored in the walls, and the sun in the heat now. The coldest day is a steady −10° that real nights rarely last long enough to reach.

## Numbers, units and colour

Every quantity has one unit, one precision and a fixed set of places where it may appear. Percentages leave the house screens entirely.

| Quantity | Unit, precision | May appear on |
| --- | --- | --- |
| Room temperature | °F, one decimal | Home tiles, room panel, History |
| Setpoint | °F, whole | Beside every room temperature, never alone |
| Offset from setpoint | °F, one decimal, signed | Off-target tiles, room panel, list view |
| Water temperature | °F, whole | House panel, System, Plan room panel |
| Outdoor temperature | °F, whole | Status readout, house panel, History |
| Held temperature (design day) | °F, whole | Plan room panel |
| Heat flow | Btu/h, to the nearest 10 | Room panel’s Heat section, Plan room panel, Plan’s Heat loss and Heat supply layers, System circuits; never on Home’s plan |
| Heat loss coefficient | Btu/h·°F | Plan room panel, modeled and learned; the house panel of the Heat loss layer, for the whole house and its parts |
| Percent | None on house screens | Boiler modulation stays on System as the boiler’s own reading |

The unit °F appears once per figure, in its axis or header. Values elsewhere carry only °. When two sources exist for one quantity, such as learned and modelled heat loss, the screen shows the one in use and names its basis. The other appears only on Analytics.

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

*Diagram: Bar, plan, panel: the same reading order in both modes (Layout and reading order · Now and Plan)*

Now (Home)\
Rail\
1 · Status readout · 8 / 8 in range · heat source · data age\
2 · House plan, both floors · First floor · Second floor\
3 · Side panel · house: heat source and · recent events · room: now, 24 h, equipment · heat in Btu/h, collapsed\
Plan, drawn dashed\
Rail\
1 · Heading · Coldest day · −10 °F outside\
2 · Design-day plan, same map · what each room would hold · First floor · Second floor\
3 · Selected room · holds, water needed · design load and its parts · radiator sizes, save · move here (planned house)

Both modes share the skeleton: a bar at the top left, the plan as the largest figure, the panel on the right. On Home the bar is the status readout; on Plan it is the design-day heading, and every frame is dashed.

### Rules

1. **One selection, shared.** The plan, the list view and the status readout all select through the same state. Nothing selected means the house.
2. **Hover previews, click selects.** The hover card sits beside the room and never changes the panel. Escape, or a click on empty space, returns to the house.
3. **The panel is a fixed column.** It never overlays the plan and never pushes it. Today’s drawer shrinks the plan by 39% on every click; this layout removes that.
4. **Switching modes keeps the selection.** Living room in Now becomes living room in Plan, so the two answers sit one click apart.
5. **The address carries mode and selection,** for example #home/living or #plan/living. A link opens the same view of the house picked in the top bar.
6. **Edits happen only in Plan’s panel.** Sizes save explicitly; what-if moves are labelled What-if and stay in the browser.
7. **The rail shows a label under each icon.** Five nouns replace eight unlabelled icons; a planned house shows two: Plan, Settings.

### Sizes at 1440 × 900

| Region | Width | Holds |
| --- | --- | --- |
| Rail | 72 px | Six icons, each with its label |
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
| House layers Rooms, Emitters, Heat loss, Sun | Home (live), Plan (design), Plan layers (heat loss and sun) | Modes follow the time frame, not the data source |
| Phase control on the House page | The house picker in the top bar; the renovation is its own planned house | A renovation is a different house, not a view of this one |
| Plan and 3D toggle on the live view | 3D lives only on Plan’s Heat loss and Sun layers | Surfaces matter for heat loss, not for room status |
| “Right now” card: Calling, Valves open, Heating and Satisfied | Status readout (rooms in range) and the house panel (heat source) | One count instead of three |
| Rooms list in the right column | Removed; the plan and its list view carry it | It repeated the plan |
| Legend chips with counts | Removed; tiles carry their own labels | No legend to memorize |
| “set 69° · Satisfied” sublines | Set 69°, or Heating to 69° | One state label |
| “0 in · 5,083 out” and its bars | Room panel’s Heat section, collapsed | Btu/h is Level 2 |
| Percentages on the Emitters plan | Held temperature | A consequence, not a ratio |
| Radiator table under the plan | Plan’s room panel, one room at a time | Each room’s radiators sit with its load |
| Inspector’s Demand block (learned, modelled, at design, water needed) | One design load with its basis, in Plan’s room panel | One number per quantity |
| Card subtitles, hints and footnotes (“Click a room for details”, “Simulated values”, the assumptions note) | Removed; the mode badge says Simulation | No sentences on screen |
| Header meta “House model · 12/22/2026 · Jan 2026 weather” | Plan’s house panel, as two labelled fields | Model provenance is planning detail |
| Supply controls and the lowest workable supply on the Emitters layer | Removed; design supplies come from config, and each room’s panel shows the water it needs | A value set once is not a control |
| Missing radiator sizes on the plan | Settings › Model, counted per room | A gap in configuration, not daily status |

## Decisions for Eric

Eight choices shape the build; each has a recommendation.

| Decision | Options | Recommendation |
| --- | --- | --- |
| Landing page | Home plan; keep Overview | Home plan |
| Comfort band | ±0.5°, ±1°, ±2° around setpoint | ±1°, set in config |
| How heating shows | Glyph and warm radiators; room fill as today | Glyph and warm radiators, so fill stays for offset |
| Plan’s big number | Held temperature; water temperature needed | Held temperature on the plan, water needed in the room panel |
| Rail | Six items; keep eight | Five: Home, System, History, Plan, Settings |
| Main device | Desktop; phone; wall tablet | Desktop and phone first; a wall tablet changes the type sizes |
| Tonight’s low on Home | Add a forecast source; leave it out | Add one only if a free source fits the read-only rule |
| Renovation | A switch on today’s house; a separate house | A separate house, picked in the top bar |

Two inputs still block real Plan numbers: each radiator’s size and wall (Settings › Model lists 8 radiators without a size, in 6 rooms), and whether the second-floor bath has heat today.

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
