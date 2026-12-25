"""Generate docs/house-model.md from the house model, so its numbers can't drift from the code.

python -m eval.solar_january          # January solar results (eval/results/solar_january.json)
python -m eval.house_model_report     # writes ../docs/house-model.md
"""

from __future__ import annotations
import json
import pathlib
from niagara_analytics import geometry as G, rooms_plan as RP

HERE = pathlib.Path(__file__).resolve().parent
DOC = HERE.parents[1] / "docs" / "house-model.md"
SOLAR = HERE / "results" / "solar_january.json"
GROUPS = [
    "Masonry wall",
    "Wood wall",
    "windows",
    "doors",
    "through the unheated sunroom",
    "sunroom floor",
    "ceilings",
    "knee walls",
    "air leakage",
    "through the basement",
]
BASEMENT = [
    "basement walls above grade",
    "basement walls below grade",
    "basement floor",
    "basement windows",
    "basement air leakage",
]
INSULATION = {
    "none": "None (as built)",
    "spray_foam_2in": "2″ closed-cell foam",
    "spray_foam_2in_rockwool_2x4": "2″ foam + Rockwool in a 2×4 wall",
}


def pct(x):
    return f"{x * 100:+.0f}%".replace("-0%", "0%").replace("+0%", "0%")


def basement_parts(cfg, **options):
    """What the basement itself loses, by part, and the house total with it."""
    out = dict.fromkeys(BASEMENT, 0.0) | dict(total=G.breakdown(cfg, "current", **options)["total"])
    for c in G.components(cfg, "current", **options):
        key = "basement windows" if c.name.startswith("basement window") else c.name.split(",")[0]
        if key in out:
            out[key] += c.ua
    return out


def f0(x):
    return f"{x:,.0f}"


def main():
    cfg = G.load()
    table = G.compare(cfg)
    base = table[table.case == "base"].set_index("phase")
    now, after = base.loc["current"], base.loc["renovated"]
    parts = G.components(cfg, "current")
    hl = G.heat_loss(parts)
    sun, k = hl["through"]["the unheated sunroom"], G.calibration(cfg)
    c = cfg.calibration
    bnow = G.building(cfg, "current")
    u = {sys_: G.wall_u(cfg, layers) for sys_, layers in bnow.wall_layers.items()}
    u_new = G.wall_u(cfg, G.building(cfg, "renovated").wall_layers["Wood"])
    u_r11 = G.wall_u(cfg, bnow.wall_layers["Wood"], G.chosen(cfg, existing_cavity="r11_batt"))
    below = basement_parts(cfg)
    base_bsmt = sum(below[g] for g in BASEMENT)
    ins = {k: basement_parts(cfg, basement_insulation=k) for k in cfg.unknowns.basement_insulation}
    bsmt = lambda d: sum(d[g] for g in BASEMENT)
    ins_rows = "\n".join(
        f"| {INSULATION.get(k, k)} | {f0(d['basement walls above grade'])} | {f0(d['basement walls below grade'])} | "
        f"{f0(d['basement floor'])} | {f0(bsmt(d))} | {f0(d['total'])} |"
        for k, d in ins.items()
    )
    foam, both = ins["spray_foam_2in"], ins["spray_foam_2in_rockwool_2x4"]
    walls = lambda d: d["basement walls above grade"] + d["basement walls below grade"]
    ground_now = below["basement walls below grade"] + below["basement floor"]
    alt = {
        k: basement_parts(cfg, **{name: k})
        for name in ("foundation_wall", "basement_depth_ft")
        for k in getattr(cfg.unknowns, name)
        if k != getattr(cfg.scenario, name)
    }
    depth = cfg.unknowns.basement_depth_ft
    width, length = bnow.roof["shell_m"]
    b_area, b_perim = width * length / G.M2_PER_FT2, 2 * (width + length) / G.M_PER_FT
    sunroom_glass = sum(o.area_ft2 for o in bnow.openings if o.boundary == G.SUNROOM_OUTDOORS and o.kind == "window")
    walls_now, walls_after = now["Masonry wall"] + now["Wood wall"], after["Masonry wall"] + after["Wood wall"]
    solar = json.loads(SOLAR.read_text())
    s_now, s_after = solar["current"], solar["renovated"]
    sh = lambda k: s_now[k]["total"]
    az = G.facade_azimuths(cfg)

    (front, rear), air = G.attics(cfg, "current"), G.design_air(cfg, "current", G.house_volume(cfg, "current"))
    air_after, tested = (
        cfg.air_leakage.assumed_ach["renovated"],
        lambda q: G.load(air_leakage={"blower_door": {"current": {"cfm50": q, "date": ""}}}),
    )
    per_cfm50 = G.design_air(tested(1000.0), "current", G.house_volume(cfg, "current"))["ach"] / 1000
    insulated = G.breakdown(cfg, "current", vented_attic_insulation="r38")["total"]
    ft2 = lambda a, kind: sum(c.ft2 for c in a.covers if c.name.startswith(kind))
    batts = next(c for c in rear.covers if "batts" in c.name)
    solid = s_now["walls and roof"]
    material = {"masonry": "Brick", "wood": "Siding", "roof": "Roof"}
    solid_rows = "\n".join(
        f"| {material[k.split(':')[0]]}{', ' + k.split(':')[1] if ':' in k else ''} | {f0(v)} |"
        for k, v in solid.items()
    )

    rows = "\n".join(f"| {g} | {f0(now[g])} | {f0(after[g])} | {f0(after[g] - now[g]):>s} |" for g in GROUPS)
    cases = table.pivot(index="case", columns="phase", values="total")
    order = ["base"] + [c for c in cases.index if c != "base"]
    scen = "\n".join(
        f"| {c} | {f0(cases.loc[c, 'current'])} | {f0(cases.loc[c, 'renovated'])} | "
        f"{pct(cases.loc[c, 'renovated'] / cases.loc[c, 'current'] - 1)} |"
        for c in order
    )
    sides = lambda d: " | ".join(f0(d["by_side"][s]) for s in G.SIDES)
    solar_rows = "\n".join(
        f"| {k} | {sides(s_now[k])} | {f0(s_now[k]['total'])} |"
        for k in ("no shading", "house shades itself", "house and neighbours", "house shades itself, front at 138°")
    )

    doc = f"""# The house model: orientation, envelope and solar gain

23 December 2026. Generated by `analytics/eval/house_model_report.py` from `analytics/config/house_model.toml`, the exported model in `analytics/house_model/` and January 2026 weather. Run `python -m eval.solar_january` and then `python -m eval.house_model_report` to regenerate it.

## Orientation

The front of the house faces {cfg.site.front_azimuth_deg:.0f}°, which is east. Three Cuyahoga County datasets put the front wall's outward normal at 91.0° (2023 building footprints traced from aerials), 91.0° (2017 footprints) and 90.5° (the assessor's building sketch, georectified in 2015). The 138° phone-compass reading was 47° off.

The county's address point falls inside one footprint, and that parcel's assessor sketch matches the 3D model. The main block measures 29 × 41.9 ft, against 28.75 × 41.7 ft in the model, and a 9 × 14 ft front addition matches the model's enclosed sunroom at 8.8 × 13.75 ft. The sunroom sits on the north half of the front in both the footprints and the sketch, which fixes the model's handedness: its right side (+x) faces north.

| Side | Faces |
|---|---|
| Front (+z) | {az["front"]:.0f}° |
| Right (+x) | {az["right"]:.0f}° |
| Back (−z) | {az["back"]:.0f}° |
| Left (−x) | {az["left"]:.0f}° |

The site is stored at two decimals ({cfg.site.latitude_deg}, {cfg.site.longitude_deg}), about 1 km, which changes the sun's position by less than 0.01°.

## Envelope: current and renovated

The model's schedules cover the above-grade walls, windows and doors. The export stops at grade, so the basement is added from the brick shell's footprint (see Basement below). Ceiling areas come from the room plan, and air leakage is an assumption until a blower-door test (see Ceilings, attic and air). The numbers below are heat-loss coefficients (UA, Btu/h·°F) under the base case: an empty cavity in the current wood walls, double-pane clear windows, an uninsulated 8″ block foundation, and the attics as the owner describes them. Every R-value and U-value is an assumption in `house_model.toml`.

The brick walls are two 3⅝″ wythes with a furring space and drywall, R-{1 / u["Masonry"]:.1f} including air films (U {u["Masonry"]:.3f}). The current wood walls come to R-{1 / u["Wood"]:.1f} if the cavity is empty and R-{1 / u_r11:.1f} with R-11 batts. The renovated wood wall, with ZIP-R R-6 and stone wool, comes to R-{1 / u_new:.1f}. These are parallel-path values over 25% framing.

The unheated sunroom is counted with the ISO 13789 adjustment factor. Heat leaving the house into the sunroom has UA {f0(sun["into"])}, the sunroom loses {f0(sun["out"])} to outdoors, and b = {sun["b"]:.2f}. So the sunroom passes on {sun["b"] * 100:.0f}% of what it receives, and the house loses {f0(sun["ua"])} through it.

| Element | Current | Renovated | Change |
|---|---:|---:|---:|
{rows}
| **Total** | **{f0(now["total"])}** | **{f0(after["total"])}** | **{f0(after["total"] - now["total"])}** |

Wall UA falls from {f0(walls_now)} to {f0(walls_after)} ({(walls_after / walls_now - 1) * 100:+.0f}%). Most of the rest of the saving is insulation assumed under the vented attic and the tighter shell. The sunroom moves the other way: it joins the heated envelope, and its {f0(sunroom_glass)} ft² of glass loses heat directly where today it sits behind the buffer. The uninsulated brick is {now["Masonry wall"] / now["total"] * 100:.0f}% of the current total and {after["Masonry wall"] / after["total"] * 100:.0f}% of the renovated one, and the renovation leaves it as it is.

Single-pane windows, or insulation under the vented attic, move today's total by more than a hundred:

| Case | Current | Renovated | Change |
|---|---:|---:|---:|
{scen}

R-38 over the bare ceilings and knee walls under the vented attic would take today's house from {f0(now["total"])} to {f0(insulated)}, more than any basement insulation. Single-pane windows without storms add more than a hundred to both phases.

These are the drawings' numbers. The app scales every one of them by {k["factor"]:.2f}, for the reason that follows.

## What the boiler shows

The drawings overstate the loss. On {k["date"]} the Viessmann had burned {c.gas_m3:.1f} m³ of gas in the {c.hours:.0f} hours since midnight, about {f0(k["boiler_btuh"])} Btu/h delivered. With {f0(c.people_btuh + c.sun_btuh)} Btu/h from people, appliances and that morning's sun, and {c.indoor_f - c.outdoor_f:.0f}°F between indoors and outdoors, the house loses {f0(k["ua"])} Btu/h·°F. The drawings add up to {f0(k["model_ua"])}.

| | Btu/h·°F |
|---|---:|
| Drawings | {f0(k["model_ua"])} |
| Boiler, {k["date"]} | {f0(k["ua"])} |
| Its range | {f0(k["low"])} to {f0(k["high"])} |

The range takes {c.gas_error * 100:.0f}% on the gas, {c.temperature_error_f:.0f}°F on the temperature difference, which came from forecasts, and {f0(c.gains_error_btuh)} Btu/h on the gains. One mild day is thin evidence, and the renovated house borrows the same ratio. A colder, longer record goes in `[calibration]`. The same direction of error is common: in place, 85 solid brick walls lost 83% of what their layers predict (BRE), which `[measured] brick_share` applies before the calibration.

The owner's experience is the check, and was not fitted. He reports that 140 to 160°F water held the house at −10°F. The model at 160°F water holds the living room at 68°F when it is 0°F outside, and lets it settle near 67°F at −10°F. At 140°F water it falls to 61°F at −10°F, so the model still loses more heat than the low end of his account.

## Air inside the rooms

`python -m niagara_analytics air` solves the installed house in 3D: air rising off each radiator, cooling at windows and walls and crossing open doorways (convection), heat through every outer surface and partition (conduction), and radiators and room surfaces warming what they face (radiation). It runs once with the radiators on and once with them off. The temperatures and velocities are stored in `analytics/house_model/air/` for calculation, and no page draws them. The heat map takes the pattern inside each room from them.

- **Method:** fast fluid dynamics (Zuo and Chen, 2009) with the indoor zero-equation turbulence model (Chen and Xu, 1998). It finds the main pattern of buoyant room air and is less exact than full CFD.
- **Radiators:** each at its own height and length. Those that share a room share its heat by rated output at 160°F water, and {RP.load().air.radiated_share * 100:.0f}% of a radiator's heat leaves as radiation.
- **Check:** `tests/test_air.py` holds the flow through an open doorway to the range measured doorways give, a coefficient of 0.22 to 0.67.
- **Not measured:** the bedroom, rear-room and second-floor-bath radiators. The bedroom and rear-room ones are drawn at the smallest 26 in, 4-tube radiator that carries the room's own modeled loss, and today's rooms are all taken to hold their thermostats.

## Ceilings, attic and air

**Areas.** A second-floor room counts its whole ceiling. A first-floor room counts the part with no second-floor room above it. Where a second-floor room is narrower than the house, its side is a knee wall. Knee walls take the full ceiling height, so they are an upper bound where the ceiling slopes.

**Two attics.** The owner's description (23 December 2026) divides the house at the bedrooms' back wall, {cfg.attic.space[0].d_ft[1]:.0f} ft back from the street:

| | Ceilings, ft² | Knee walls, ft² | How it loses heat | Btu/h·°F |
|---|---:|---:|---|---:|
| In front: 5″ of closed-cell foam between the rafters, unvented | {f0(ft2(front, "ceilings"))} | {f0(ft2(front, "knee"))} | Through {f0(front.roof_ft2)} ft² of roof at U {front.roof_u:.3f} | {f0(front.roof)} |
| Behind: vented, no insulation | {f0(ft2(rear, "ceilings") - batts.ft2)} | {f0(ft2(rear, "knee"))} | Ceilings at U {rear.covers[0].u:.2f} and knee walls at U {rear.covers[-1].u:.2f}, to the attic | {f0((rear.rooms - batts.u * batts.ft2) * rear.winter_share)} |
| Behind, over part of the laundry: 12″ fiberglass batts | {f0(batts.ft2)} | | Ceiling at U {batts.u:.3f}, to the attic | {batts.u * batts.ft2 * rear.winter_share:.1f} |

The foam roof's knee walls lose nothing, because the eaves beside the bedrooms are taken as under the foam. U-values are ASHRAE's still-air films, drywall, and insulation between joists that take {cfg.attic.joist_fraction * 100:.0f}% of the area. A vented attic stands between the rooms and outdoors: bare ceilings let enough heat up to warm it, and its heat balance puts {rear.winter_share * 100:.0f}% of the indoor-outdoor difference across them.

**Air leakage.** Without a blower-door test the rate is assumed: {air["ach"]} air changes an hour today and {air_after} after the renovation, over {f0(G.house_volume(cfg, "current"))} ft³ with the basement. Manual J's winter table for 2,001 to 3,000 ft² gives 0.11 for a tight house, 0.32 for an average one, 0.49 for semi-loose and 0.66 for loose. A test result goes in `[air_leakage] blower_door`, and ASHRAE's basic model turns it into a design-day rate:

- The flow at 4 Pa is CFM50 × (4/50)^{cfg.air_leakage.flow_exponent}, and A_L is the leakage area that passes it.
- Q = A_L / 1000 × √(C_s ΔT + C_w V²), with C_s {cfg.air_leakage.stack_coefficient:.6f} for two stories and C_w {cfg.air_leakage.wind_coefficient:.6f} for shelter class 4.
- ΔT is {cfg.display.indoor_f - cfg.display.design_outdoor_f:.0f}°F and V is {cfg.air_leakage.design_wind_mph:.0f} mph, the wind the outside film stands for. The wind that comes with Cleveland's coldest hours would be better, but we found no source for it we could read.

By that model, {air["ach"]} air changes corresponds to about {f0(round(air["ach"] / per_cfm50, -2))} CFM50. An untested house of this age may well leak more.

## Basement

The export models the foundation only from grade to the first floor, so the basement is added under the brick shell: {f0(b_area)} ft² of floor and {f0(b_perim)} ft of perimeter. The floor sits {depth[cfg.scenario.basement_depth_ft]:.1f} ft below grade, the model's value inferred from the split stair's five risers. The first floor is {bnow.first_floor_ft:.0f} ft above grade, so a {bnow.first_floor_ft:.0f} ft strip of foundation stands in outdoor air. Nothing heats the basement on purpose, so it is an unheated space, like the sunroom. Heat reaches it through {f0(hl["through"]["the basement"]["into"] / cfg.basement.ceiling_u)} ft² of first floor at U {cfg.basement.ceiling_u}, UA {f0(hl["through"]["the basement"]["into"])}, and leaves it by {f0(hl["through"]["the basement"]["out"])}. With b = {hl["through"]["the basement"]["b"]:.2f}, the house loses {f0(hl["through"]["the basement"]["ua"])} through it. Pipe and boiler losses into the basement are not counted.

Below grade, heat goes through the soil. The model uses the heated-basement method of ISO 13370, with clay or silt soil (1.5 W/m·K). That method gives steady-state values, which describe heat flow averaged over months rather than hour by hour, because the soil around a basement warms and cools over weeks to months. The strip above grade is an ordinary wall with the same layers. Insulation goes on the inside of the foundation over its full height, strip included; the slab stays uninsulated in every option.

| Insulation | Walls above grade | Walls below grade | Floor | Basement | House (current) |
|---|---:|---:|---:|---:|---:|
{ins_rows}

As built, the basement loses {f0(base_bsmt)} Btu/h for each degree it is warmer than outdoors, and the {bnow.first_floor_ft:.0f} ft strip above grade carries {below["basement walls above grade"] / base_bsmt * 100:.0f}% of that. That strip is 8″ of hollow block between the basement air and outdoor air, at U {G.wall_u(cfg, [(x.layer, x.inches) for x in cfg.unknowns.foundation_wall[cfg.scenario.foundation_wall]]):.2f}, against {u["Masonry"]:.2f} for the brick above. Two inches of closed-cell foam cut the basement walls from {f0(walls(below))} to {f0(walls(foam))}, {(1 - walls(foam) / walls(below)) * 100:.0f}% less, and the house total by {(1 - foam["total"] / now["total"]) * 100:.0f}%. Adding Rockwool in a 2×4 wall takes the walls to {f0(walls(both))}, another {f0(walls(foam) - walls(both))}. With either, the uninsulated slab at {f0(foam["basement floor"])} becomes the largest part of what's left.

The below-grade walls and the floor together come to {f0(ground_now)} as built. Because the ground responds over months, the learner, which works hour by hour, will see that part as a slowly changing load rather than one that follows the outdoor temperature.

The foundation material and the basement's depth are unknowns too. A poured 8″ concrete foundation raises the uninsulated basement to {f0(bsmt(alt["poured_concrete_8in"]))}, and a 12″ brick one lowers it to {f0(bsmt(alt["brick_12in"]))}. A floor at {depth["seven_foot_ceiling"]:.2f} ft (7 ft of headroom) gives {f0(bsmt(alt["seven_foot_ceiling"]))}. Each first-floor room loses its share of this through its own floor.

## Solar gain

Solar heat through each window comes from pvlib. It computes the sun's position and splits measured global, direct and diffuse irradiance onto each facade, and applies the ASHRAE incidence-angle response of the glass. Shading comes from ray casting against the 3D model and against neighbouring buildings. The county's 2023 footprints give the neighbours, raised as gabled boxes whose heights are scaled from this house by the county's relative-height attribute. Every window gets a table of its sunlit share over a 5° × 2.5° grid of sun positions, and the share of the open sky it still sees.

On January 2026's measured weather (Open-Meteo archive), these windows let the following heat into the current house's heated rooms, in kWh for the month:

| Case | Front | Right (N) | Back (W) | Left (S) | Total |
|---|---:|---:|---:|---:|---:|
{solar_rows}

The house's own eaves, porch roof and dormers cut the unshaded figure by {(1 - sh("house shades itself") / sh("no shading")) * 100:.0f}%, and the neighbours cut it by another {(1 - sh("house and neighbours") / sh("house shades itself")) * 100:.0f}%. The south neighbour's roof is 6 m from the left wall and hides that wall from sun below about 20°, so orientation, location and weather alone would overstate January solar by {(sh("no shading") / sh("house and neighbours") - 1) * 100:.0f}%.

The 138° reading would have given nearly the same total ({f0(sh("house shades itself, front at 138°"))} against {f0(sh("house shades itself"))} kWh without neighbours) but put it on the wrong walls. The front would get {f0(s_now["house shades itself, front at 138°"]["by_side"]["front"])} kWh instead of {f0(s_now["house shades itself"]["by_side"]["front"])}, and the south wall {f0(s_now["house shades itself, front at 138°"]["by_side"]["left"])} instead of {f0(s_now["house shades itself"]["by_side"]["left"])}. The learner takes solar per zone, so that error would have landed in the wrong rooms' heat-loss estimates.

Sun on the brick, siding and shingles adds {f0(sum(solid.values()))} kWh. It is ASHRAE's sol-air temperature, with the outside film the U-values use:

| Surface | kWh |
|---|---:|
{solid_rows}

Through the vented attic, {rear.sun_share * 100:.0f}% of the roof's heat reaches the rooms, because the ceilings are bare. That share is the attic's heat balance, which agrees within a tenth with ASHRAE's table of ventilated attics; the table covers summer only. Brick is slow to pass heat on, so the hourly signal spreads each wall's sun over the following day by solving the wall's own layers.

The largest hour, glass and solid together, delivered {f0(s_now["peak hour BTU/h"])} BTU/h, and the average daylight hour {f0(s_now["mean daytime BTU/h"])} BTU/h. In the renovated house the sunroom's glass counts toward the heated rooms, and January's total through glass rises to {f0(s_after["house and neighbours"]["total"])} kWh.

## How it reaches the learner

`python -m niagara_analytics solar --weather weather.csv --to solar.csv` writes one `{{zone}}.solar` signal per zone in BTU/h, labelled by the start of each hour like the database's hourly rollups, plus `house.solar` for the whole house. The CSV source reads it as is, and the learner scales each zone's input by its own factor S. Zones come from `[zones]` in `house_model.toml`, which maps each thermostat zone to its windows and is still empty. Until it is filled in, only the house total is written. `python -m niagara_analytics openings` lists every opening with the bearing it faces, its sill height and its size.

When the renovation is done, set `[phase] installed = "renovated"`. The solar signal then uses the renovated openings and counts the sunroom glass.

## Still assumed

- **Zone map.** Which windows belong to which thermostat zone (`[zones]`).
- **Windows.** The glazing: single, single with storms, double clear or double low-e.
- **Wood-wall cavity.** What fills the 3½″ cavity in the current wood walls.
- **Attics.** That the foam runs down to the eaves beside the bedrooms, that the knee walls behind the hallway door are bare, and R-30 there after the renovation.
- **Air leakage.** No blower-door test yet.
- **Surface colors.** The share of sunlight taken in: {cfg.absorptance.masonry} for red brick and {cfg.absorptance.roof} for medium shingles from ASHRAE's tables, and {cfg.absorptance.wood} for siding of unknown color.
- **Basement.** The foundation's material and the floor's depth below grade. The basement is assumed to have no heat of its own.
- **Sunroom.** Its floor U-value in both phases, and its roof and air leakage today.
- **Trees and the neighbours' real heights.** Trees aren't modelled. The neighbours' heights are scaled from a county attribute whose units aren't documented, so only its ratio to this house's value is used.
"""
    DOC.write_text(doc)
    print(f"wrote {DOC}")


if __name__ == "__main__":
    main()
