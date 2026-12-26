# The basement and the attic: air the house touches but nobody heats.
let m = import "../materials.ncl" in
let shell = { width = 28.75, length = 41.67, wall = 0.74 } in
let first_floor_above_grade = 3 in
let floor_framing = 0.75 in
let minutes_per_hour = 60 in
let attic_ceiling_ft2 = 342.7 in
{
  assumptions,
  constructions,
  airChanges,
  areas = {
    basement = {
      name = "Basement",
      kind = "buffer",
      volumeFt3 = (shell.width - 2 * shell.wall) * (shell.length - 2 * shell.wall) * (ground.depthFt + first_floor_above_grade - floor_framing),
      airCfm = volumeFt3 * airChanges / minutes_per_hour,
      surfaces = {
        wall = { kind = "wall", construction = "foundation", ft2 = 384.2 },
        windows = { kind = "window", construction = "window", ft2 = 31.4 },
      },
      ground = {
        floorFt2 = shell.width * shell.length,
        perimeterFt = 2 * (shell.width + shell.length),
        depthFt = assumptions.basement_depth.value,
        wallThicknessFt = shell.wall,
        wall = constructions.foundation.layers,
        floor = [m.concrete 4],
      },
    },
    # Open to outdoor air, behind the bedrooms. ASHRAE's natural ventilation: 0.1 cfm per ft² of ceiling.
    attic = {
      name = "Attic",
      kind = "buffer",
      volumeFt3 = attic_ceiling_ft2 * 4,
      airCfm = 0.1 * attic_ceiling_ft2,
      rooms.attic = { name = "Attic", level = 2, at = [4.4, 40.2] },
      surfaces.roof = { kind = "ceiling", construction = "bare_roof" },
    },
  },
}
