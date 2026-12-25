"""Smoke tests: does each candidate do the Niagara-specific job it would be picked for?"""

import time, json, warnings

warnings.filterwarnings("ignore")
import numpy as np, pandas as pd

results = {}


def check(name):
    def wrap(fn):
        t = time.time()
        try:
            out = fn()
            results[name] = ("PASS", round(time.time() - t, 2), out)
        except Exception as e:
            results[name] = ("FAIL", round(time.time() - t, 2), f"{type(e).__name__}: {e}"[:300])
        return fn

    return wrap


@check("pvlib: facade irradiance, snow vs bare ground")
def _():
    import pvlib

    site = pvlib.location.Location(43.1, -79.05, tz="America/New_York")  # Niagara region (illustrative)
    times = pd.date_range("2026-01-15 07:00", "2026-01-15 17:00", freq="h", tz=site.tz)
    cs = site.get_clearsky(times)
    sp = site.get_solarposition(times)
    out = {}
    for albedo in (0.2, 0.8):
        for name, az in (("S", 180), ("E", 90), ("N", 0)):
            poa = pvlib.irradiance.get_total_irradiance(
                90, az, sp.apparent_zenith, sp.azimuth, cs.dni, cs.ghi, cs.dhi, albedo=albedo
            )
            out[f"{name} albedo {albedo}"] = round(float(poa.poa_global.sum()) * 0.317, 0)  # Wh/m² -> BTU/ft² per day
    return {"version": pvlib.__version__, "daily BTU/ft² on vertical facades": out}


@check("trimesh: hourly sunlit fraction of a window under an eave")
def _():
    import trimesh, pvlib

    wall = trimesh.creation.box(extents=[10, 0.3, 3])
    wall.apply_translation([0, 0, 1.5])
    eave = trimesh.creation.box(extents=[10, 0.9, 0.1])
    eave.apply_translation([0, -0.6, 3.05])  # 0.9 m overhang, south side (-y)
    scene = trimesh.util.concatenate([wall, eave])
    # sample points on a 1.2 m x 1.2 m window just south of the wall face
    xs, zs = np.meshgrid(np.linspace(-0.6, 0.6, 12), np.linspace(1.2, 2.4, 12))
    pts = np.c_[xs.ravel(), np.full(xs.size, -0.16), zs.ravel()]
    site = pvlib.location.Location(43.1, -79.05, tz="America/New_York")
    out = {}
    for date in ("2026-01-15 12:00", "2026-06-21 13:00"):
        sp = site.get_solarposition(pd.DatetimeIndex([date], tz=site.tz))
        el, az = np.radians(90 - sp.apparent_zenith.iloc[0]), np.radians(sp.azimuth.iloc[0])
        sun = np.array([np.sin(az) * np.cos(el), np.cos(az) * np.cos(el), np.sin(el)])
        hits = scene.ray.intersects_any(pts + sun * 1e-3, np.tile(sun, (len(pts), 1)))
        out[date[:10]] = f"{(1 - hits.mean()) * 100:.0f}% sunlit"
    return {"version": trimesh.__version__, "ray engine": type(scene.ray).__module__, **out}


@check("ifcopenshell: build spaces + wall, read areas and orientation back")
def _():
    import ifcopenshell, ifcopenshell.api, ifcopenshell.api.project, ifcopenshell.util.shape, ifcopenshell.geom

    f = ifcopenshell.api.project.create_file(version="IFC4")
    proj = ifcopenshell.api.run("root.create_entity", f, ifc_class="IfcProject", name="Niagara")
    ifcopenshell.api.run("unit.assign_unit", f)
    ctx = ifcopenshell.api.run("context.add_context", f, context_type="Model")
    body = ifcopenshell.api.run(
        "context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=ctx
    )
    site = ifcopenshell.api.run("root.create_entity", f, ifc_class="IfcSite")
    bld = ifcopenshell.api.run("root.create_entity", f, ifc_class="IfcBuilding")
    storey = ifcopenshell.api.run("root.create_entity", f, ifc_class="IfcBuildingStorey")
    ifcopenshell.api.run("aggregate.assign_object", f, products=[site], relating_object=proj)
    ifcopenshell.api.run("aggregate.assign_object", f, products=[bld], relating_object=site)
    ifcopenshell.api.run("aggregate.assign_object", f, products=[storey], relating_object=bld)
    wall = ifcopenshell.api.run("root.create_entity", f, ifc_class="IfcWall", name="Living south wall")
    rep = ifcopenshell.api.run(
        "geometry.add_wall_representation", f, context=body, length=5.0, height=2.7, thickness=0.3
    )
    ifcopenshell.api.run("geometry.assign_representation", f, product=wall, representation=rep)
    ifcopenshell.api.run("geometry.edit_object_placement", f, product=wall)
    ifcopenshell.api.run("spatial.assign_container", f, products=[wall], relating_structure=storey)
    settings = ifcopenshell.geom.settings()
    shape = ifcopenshell.geom.create_shape(settings, wall)
    area = ifcopenshell.util.shape.get_max_side_area(shape.geometry)
    return {"version": ifcopenshell.version, "walls": len(f.by_type("IfcWall")), "largest face m²": round(area, 2)}


@check("Open-Meteo archive reachable from this machine (run on the NAS)")
def _():
    import requests

    r = requests.get(
        "https://archive-api.open-meteo.com/v1/archive",
        params=dict(
            latitude=43.1,
            longitude=-79.05,
            start_date="2026-01-14",
            end_date="2026-01-15",
            hourly="temperature_2m,shortwave_radiation,direct_normal_irradiance,diffuse_radiation,wind_speed_10m,wind_direction_10m,snow_depth",
            timezone="UTC",
        ),
        timeout=15,
    )
    return {"status": r.status_code, "keys": list(r.json().get("hourly", {}))[:8] if r.ok else r.text[:120]}


@check("pandera: schema check on an hourly feature frame")
def _():
    import pandera.pandas as pa

    schema = pa.DataFrameSchema(
        {
            "zone_id": pa.Column(str),
            "temp_f": pa.Column(float, pa.Check.in_range(30, 100)),
            "duty": pa.Column(float, pa.Check.in_range(0, 1)),
        }
    )
    ok = schema.validate(pd.DataFrame({"zone_id": ["living"], "temp_f": [70.2], "duty": [0.4]}))
    try:
        schema.validate(pd.DataFrame({"zone_id": ["living"], "temp_f": [170.2], "duty": [0.4]}))
        caught = False
    except pa.errors.SchemaError:
        caught = True
    return {"valid frame": len(ok), "bad sensor value caught": caught}


for k, (status, secs, out) in results.items():
    print(f"{status} {secs:>6}s  {k}\n        {json.dumps(out, default=str)[:400]}")
