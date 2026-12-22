# Rooms and emitters: design research and the rating method

These notes record what the House page's Rooms and Emitters views were modelled on, and how they rate radiators and radiant floors. They cover the second rooms pass (December 2026).

## What other room views do

The research used screenshots of each product's own screens.

| Product | Screen | Takeaway applied |
| --- | --- | --- |
| tado° | Home tiles; Day Report | A room tile turns orange when the room is heating and says "Heating to 19°" rather than "Set to". The Day Report draws the room temperature over shaded bands for the hours the room called for heat. The plan view colours rooms by heat call and labels each room with its temperature and setpoint. The Day Report pattern is the next step for this page. |
| ecobee | Home, sensors per thermostat | A missing sensor reads "Unavailable" in red next to the others instead of disappearing. Rooms with no reading keep their place on the plan, in their own colour, and the cards say why. |
| Uponor Smatrix Pulse | Room cards | The current temperature is large and the setpoint small. A small flame shows that the room is heating. The plan labels follow the same order. |
| Viessmann ViCare | Home tiles | A short coloured bar under each temperature shows the state. The legend chips work the same way. |
| Home Assistant | 3D and 2D floorplan dashboards | 3D floorplans crowd labels on top of each other; the 2D plans drawn from the house stay legible. The Rooms view now opens on a 2D plan, and 3D is one click away. |
| UniFi Design Center | Floor plan with devices | The plan is muted grey, so the devices stand out. Floors are tabs, and devices are placed from a side panel. Here walls and fixtures are grey, rooms carry the colour, and radiators are placed from the inspector. |
| Niagara 4 (Tridium) UI | Building view | Equipment sits on a 2D plan. The status legend shows counts, and the right panel shows the details of whatever is selected. The legend here counts rooms by state, and a selected room opens the inspector. |
| Heat Engineer | Room-by-room heat loss | Every room's heat loss sits in a table, with the loss per area coloured. The emitters table lists every radiator with its size and output. |
| Heatpunk | Emitter report | Each room lists its radiators with their output at the chosen flow temperature, and a tick when they cover the loss. The Emitters view does this for every room at a supply temperature you set, and finds the lowest supply that heats every room. |

Both floors are drawn side by side with the street at the bottom, the way the Beegan drawings show them. The walls come from cutting the 3D models 3.5 ft above each floor, which is low enough to catch the knee walls upstairs. Fixtures are cut 1.25 ft above the floor.

## Rooms from the drawings

The outlines come from A1 (demo plans, the house as it is) and A2 rev 3 (08.25.26, the renovation). The model's interior walls were drawn from A2, so the walls the renovation keeps are taken from it. Today's plan adds the walls A1 shows and A2 removes: the second-floor bath, the closets and the knee walls of the front room. `analytics/config/rooms_plan.toml` holds each room per phase and the zone that heats it. For the renovation, it also says whether the room keeps its zone's emitters or gets a planned Warmboard floor. A test checks four things:

- every room sits inside its floor's walls;
- no two rooms overlap;
- every zone in `system.json` heats a room on today's plan;
- no strip of outer wall counts for two rooms.

The radiator positions are still guesses, placed under windows. The design model shows two units on the dining room's left wall, at about 23 ft and 33 ft from the street face, labelled "type unconfirmed". The dining zone has one radiator on record, so it takes the unit at 33 ft.

## Radiator output

Every emitter follows the same law: output = Q_ref × (ΔT / ΔT_ref)^n, where ΔT is the mean water temperature less the room's. Only the rating differs by type:

- **Cast iron.** EDR comes from the section tables, by columns or tubes, height and sections, or you enter it directly. One square foot of EDR gives 150 Btu/h at 170 °F mean water in a 70 °F room.
- **Steel panels.** Watts at ΔT50 under EN 442: 75 °C in, 65 °C out, 20 °C air.
- **Baseboard.** Btu/h per foot at 180 °F mean water and 65 °F entering air.
- **Anything else.** Any rated output, with the water and room temperatures it was rated at.

The exponent n is 1.3 for radiators and panels and 1.4 for fin-tube baseboard. Metallic paint multiplies output by 0.85: aluminium and bronze paint cut radiated heat, which is about a third of a cast-iron radiator's output. An enclosed cover multiplies it by 0.7, and an open-top cover by 0.9.

The old rule of thumb takes 20 Btu/h off each square foot of EDR for every 10 °F the mean water drops below 170 °F. The rule and the power law agree near 150–180 °F. Below that the straight line falls faster than radiators do. At 120 °F mean water in a 68 °F room, the power law gives 64 Btu/h per square foot, against 54 by the rule. At 105 °F mean water in a 65 °F room, Caleffi's idronics 25 reads 50 Btu/h per square foot from its cast-iron curve; the rule gives 30. A condensing boiler or heat pump runs in that range, so the rule would oversize everything. The Emitters table shows both figures for each radiator.

ASHRAE lists n = 1.2 for cast-iron radiators; EN 442 tests usually land near 1.3. The exponent can be set per radiator.

## Radiant floors

Floor output per square foot is (mean water − room) / (R_panel + R_cover + R_surface). It is held to the floor-surface limit. Warmboard's published chart is a straight line through room temperature with slope 1 / (R_cover + 0.5), so R_panel is close to zero and R_surface = 0.5, which is 2 Btu/h·ft²·°F at the surface. The mortar bed's R_panel of 0.6 is an assumption, since there is no test data for it. Each floor also has a heated share of its area (0.85 for Warmboard and 0.75 for the mortar bed) and a surface limit (85 °F, or 87 °F in bathrooms). All of these can be edited per floor.

## Room loads

A room's heat loss coefficient has three parts. The walls, windows and doors its outline touches use the envelope's U-values with the What if assumptions. Air leakage is 0.018 × ACH × volume. The ceiling counts for second-floor rooms. Today's assumptions are 0.6 ACH and a ceiling at about R-10; the renovation's are 0.35 ACH and R-30. Both are assumptions until a blower-door test and a look in the attic replace them. Once the learner publishes a room from live data, the check uses its figure for today's plan; simulated learner output from the test house is never used for this house.

## Sources

- tado° app screenshots (Energy Confidence, The Register, tado° product pages); ecobee app screenshot (Reddit); Uponor Smatrix Pulse (Nathan); Viessmann ViCare (Boiler Hut); Home Assistant community floorplan threads; UniFi Design Center (LazyAdmin, 4Gon); Niagara UI building view; Heat Engineer and Heatpunk report screenshots (Energy Confidence).
- Heating Help forum, EDR and hot-water output (150 Btu/h per EDR at 170 °F mean; the 20-per-10 °F rule).
- Columbia Heating Products, Cast Iron Radiator Heating Capacity Guide (EDR per section tables; the straight-line chart).
- Caleffi idronics 25, low-temperature hydronic systems (cast-iron example at 105 °F; panel exponent 1.33; baseboard exponent 1.4).
- Engineers Edge, after ASHRAE Handbook HVAC Systems and Equipment ch. 36 (n = 1.2 cast iron, 1.31 baseboard, 1.42 convectors, 1.1 floor heating).
- EN 442-2 rating at ΔT50 (Zehnder correction-factor note; OpenEnergyMonitor discussion of off-design ratings).
- Heating Help, Metal Paints and Radiators, and the US standards report on painting radiators (1935).
- Warmboard, Water Temperature Charts (floor output against mean water temperature by covering R-value).
