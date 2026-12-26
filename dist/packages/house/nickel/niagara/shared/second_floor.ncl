# The parts of the second floor that stand in both houses: two dormer bedrooms, the bath, the stairs and the hall.
let p = import "../parts.ncl" in
{
  areas = {
    left_bedroom =
      p.bedroom
      & p.second_floor [[2, 23.3, 14.6, 37.2]]
      & {
        name = "Left bedroom",
        rooms.left_bedroom = { name = "Left bedroom", at = [8.3, 30.8] },
        walls = {
          back = p.dormer.back & { span = [1, 13] },
          left = p.dormer.left & { openings.window = p.window & { name = "Left dormer", at = 30.5, width = 8, height = 3.5 } },
        },
        surfaces.roof = p.under_roof 175.1,
        thermostat.valves.left_bedroom_valve = p.cast_iron,
        emitters.left_bedroom_radiator = p.radiator & { valve = "left_bedroom_valve", wall = "left", at = [2.6, 30.5], size.length = 1.9 },
      },
    right_bedroom =
      p.bedroom
      & {
        name = "Right bedroom",
        rooms.right_bedroom = { name = "Right bedroom", at = [22.4, 30.8] },
        walls = {
          back = p.dormer.back,
          right =
            p.dormer.right
            & {
              span = [23, 38],
              openings.window = p.window & { name = "Right dormer", at = 30, width = 8, height = 3.5 },
            },
        },
        thermostat.valves.right_bedroom_valve = p.cast_iron,
        emitters.right_bedroom_radiator = p.radiator & { valve = "right_bedroom_valve", wall = "right", at = [26.2, 30], size.length = 1.5 },
      },
    second_bath = {
      name = "Second-floor bath",
      rooms.bath.name = "Bath",
      walls.back =
        p.shell.back
        & {
          openings.window = p.window & { name = "Second-floor bath", at = 15.71, width = 2.46, height = 3.6 },
        },
      surfaces.attic = p.under_attic,
    },
    stairs =
      p.hall
      & p.second_floor [[0.74, 43.3, 9.5, 49.77]]
      & {
        name = "Stairs",
        rooms.stairs = { name = "Stairs", at = [5.1, 46.5] },
        walls = {
          back = p.shell.back & { span = [0, 9] },
          front_to_attic = p.to_attic & { side = "front", line = 43.3 },
          back_to_attic = p.to_attic & { side = "back", line = 49.77, span = [0.74, 3.66] },
          left_to_attic = p.to_attic & { side = "left", line = 0.74, span = [43.3, 49.77] },
        },
        surfaces.attic = p.under_attic & { ft2 = 56.7 },
        drawing.fixtures = [[[3.55, 43.3], [3.55, 46.65], [9.5, 46.65]]],
      },
    second_hall =
      p.hall
      & {
        name = "Second-floor hall",
        rooms.hall.name = "Hall",
        walls.back =
          p.shell.back
          & {
            openings.window = p.window & { name = "Second-floor hall", at = 10.78, width = 2.46, height = 4.3 },
          },
        surfaces.attic = p.under_attic,
      },
    left_closet =
      p.closet
      & {
        name = "Left bedroom closet",
        rooms.closet = { name = "Closet", at = [8.8, 39.8] },
        walls.left_to_attic = p.to_attic & { side = "left" },
        surfaces.attic = p.under_attic,
      },
  },
  doors = {
    stairs = { between = ["stairs", "second_hall"], level = 2, line = [[9.5, 43.3], [9.5, 49.77]], usually = "open" },
    left_bedroom = { level = 2, line = [[14.6, 32.32], [14.6, 35]], usually = "closed" },
    right_bedroom = { level = 2, usually = "closed" },
    left_closet = { between = ["left_bedroom", "left_closet"], level = 2, usually = "closed" },
    second_bath = { between = ["second_hall", "second_bath"], level = 2, usually = "open" },
  },
}
