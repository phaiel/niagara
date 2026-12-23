# 2166 Niagara Drive | Exterior wall comparison

Approximate opaque areas in square feet, measured on the exterior faces after opening cuts. Left and right face the house from the street.

| Phase | Assembly | Boundary | Front | Right | Back | Left | Total |
|---|---|---|---:|---:|---:|---:|---:|
| current | Masonry | House to outdoors | 206.7 | 320.8 | 326.8 | 288.7 | 1142.9 |
| current | Masonry | House to unheated sunroom | 74.3 | 0.0 | 0.0 | 0.0 | 74.3 |
| current | Wood | House to outdoors | 60.9 | 50.2 | 60.9 | 50.2 | 222.3 |
| current | Wood | Unheated sunroom to outdoors | 73.2 | 45.8 | 0.0 | 53.6 | 172.6 |
| renovated | Masonry | House to outdoors | 100.0 | 320.8 | 326.9 | 288.7 | 1036.3 |
| renovated | Wood | House to outdoors | 240.4 | 204.0 | 58.7 | 170.6 | 673.7 |

## SketchUp

Extract the ZIP. In either folder, import the current-house or renovated-house DAE with its textures directory alongside. Use meters if prompted. Open Outliner and expand Shell. Hide Wood - Siding and the sheathing or ZIP R-6 panel to see the framing cavity from outside. Hide both Drywall groups and the Furring space for the room-side view. Individual studs are omitted.

Exterior-walls.dae isolates the nine layers. Exposed-cores.dae shows just the brick, mortar and framed cavities. If your importer merges objects, start a clean model and import the by-layer files separately at the same origin. Keep each import grouped and assign its own tag. File 00 supplies everything else. All DAE variants share coordinates. The OBJ and GLB are alternative full model formats. File geometry has been checked independently. Native SketchUp import has not been tested.

## Wall construction from outside to inside

* Brick, both phases, 8⅞″ assumed total. Two 3⅝″ wythes with a ⅜″ filled joint, ¾″ furring space and ½″ drywall. No added insulation assumed. The main first floor and rear gable remain brick. The front brick gable is replaced by the extended framed front gable.
* Current wood, 5¼″ total. Assumed ¾″ siding, ½″ sheathing, 3½″ 2×4 cavity and ½″ drywall. Existing cavity insulation is unknown.
* Renovated wood, 6¼″ total. Assumed ¾″ siding, 1½″ ZIP-R R-6 insulated panel, 3½″ 2×4 cavity with Rockwool and ½″ drywall. Applied to all sided areas. The panel is continuous without 4 × 8 sheet seams. R-6 describes only the specified panel.

## Energy model inputs and limits

Keep the unheated sunroom separate in the current case. Use the shared brick wall, existing front door and interior-facing window for heat transfer into the sunroom. Its outer walls are a separate boundary. In the renovation the heated area includes this space. The retained interior divider is excluded from exterior area.

Areas are estimated from modeled wall triangles, including gables and dormer returns. They exclude foundations, roofs, horizontal surfaces and opening cutouts. Small returns, porch roof coverage and floor junctions are approximate. Use opening-schedule.json for rough opening dimensions in feet. Exclude basement units and interior passages when calculating above-grade windows and doors. Side-entry and stair openings cross levels. Avoid counting their full area twice. Wall-layers.json records layer thickness, volume and boundary area on the outer layer only.

The current model is an exterior reconstruction from A1, A0.1 photos and the common A2 footprint. Original dormer lengths, porch hip roof, window sizes, sunroom dimensions and front door are estimates. Interior partitions and furnishings are omitted for this phase. The renovation retains the design model interior, with exterior dimensions held fixed and wall thickness taken inward. No field measurements or whole-wall U-values are implied. Confirm insulation, framing fraction, air leakage and which attic spaces are conditioned before simulation. These are geometry inputs without thermal zones or simulation results.
