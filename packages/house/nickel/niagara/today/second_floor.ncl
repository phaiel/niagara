# The second floor as it stands. Outlines: Beegan A1. The bedrooms' back wall divides the foam roof from the attic.
let p = import "../parts.ncl" in
{
  floors.second.inside = {
    front_bedroom = [7.3, 9.57, 21.5, 18.4],
    front_rear = [5.3, 18.4, 21.5, 23.3],
    front_closet = [21.5, 14.1, 24.4, 23.3],
    dormers = [2, 23.3, 26.8, 37.2],
    middle = [6.5, 37.2, 20.6, 43.3],
    rear = [0.74, 43.3, 20.6, 49.77],
  },
  areas = {
    front_bedroom =
      p.bedroom
      & p.second_floor [[7.3, 9.57, 21.5, 18.4], [11.7, 18.4, 21.5, 23.3]]
      & {
        name = "Front bedroom",
        rooms.front_bedroom = { name = "Front bedroom", at = [14.4, 16.4] },
        walls.front =
          p.shell.front
          & {
            span = [6, 23],
            height = 6.36,
            openings.window = p.window & { name = "Front bedroom", at = 14.38, width = 6, height = 4 },
          },
        surfaces.roof = p.under_roof 173.4,
        thermostat.valves.front_bedroom_valve = p.cast_iron,
        emitters.front_bedroom_radiator = p.radiator & { valve = "front_bedroom_valve", wall = "front", at = [14.4, 10.2], size.length = 1.5 },
      },
    left_bedroom.walls = {
      back = p.old & { height = 2.58 },
      front = p.dormer.front & p.old & { span = [1, 13], height = 2.63 },
      left = p.old & { span = [23, 38], height = 5.23 },
    },
    right_bedroom =
      p.second_floor [[18.6, 23.3, 26.8, 37.2]]
      & {
        walls = {
          back = p.old & { span = [19, 28], height = 3.07 },
          front = p.dormer.front & p.old & { span = [19, 28], height = 3.09 },
          right = p.old & { height = 5.23 },
        },
        surfaces.roof = p.under_roof 114,
      },
    second_bath =
      p.second_floor [[12.9, 43.9, 20.6, 49.77]]
      & {
        rooms.bath.at = [16.75, 46.8],
        walls = {
          back = { span = [13, 22], height = 6.88 },
          right_to_attic = p.to_attic & { side = "right", line = 20.6, span = [43.9, 47.66] },
        },
        surfaces.attic.ft2 = 45.2,
        emitters.second_bath_radiator =
          p.radiator
          & {
            valve = null, # which thermostat runs it is not known yet
            wall = "back",
            at = [16.9, 49.3],
            size = { length = 2, height = 1.5 },
          },
      },
    stairs.walls = {
      back.height = 2.23,
      front_to_attic.span = [0.74, 6.9],
    },
    bedroom_hall =
      p.hall
      & p.second_floor [[14.6, 23.3, 18.6, 37.2]]
      & {
        name = "Bedroom hall",
        rooms.hall = { name = "Hallway", at = [16.6, 30.3] },
        surfaces.roof = p.under_roof 55.6,
      },
    second_hall =
      p.second_floor [[11.5, 37.2, 20.6, 43.9], [10.4, 41, 11.5, 43.3], [9.5, 43.3, 11.5, 43.9], [9.5, 43.9, 12.9, 49.77]]
      & {
        rooms.hall.at = [16.2, 40.5],
        walls = {
          back = { span = [9, 13], height = 7.16 },
          right_to_attic = p.to_attic & { side = "right", line = 20.6, span = [38.27, 43.9] },
        },
        surfaces.attic.ft2 = 84.7,
      },
    front_closet_south =
      p.closet
      & p.second_floor [[5.3, 18.4, 11.7, 23.3]]
      & {
        name = "Front closet, south",
        rooms.closet = { name = "Closet", at = [8.5, 20.9] },
        surfaces.roof = p.under_roof 31.4,
      },
    front_closet_north =
      p.closet
      & p.second_floor [[21.5, 14.1, 24.4, 23.3]]
      & {
        name = "Front closet, north",
        rooms.closet = { name = "Closet", at = [22.9, 18.7] },
        surfaces.roof = p.under_roof 26.7,
      },
    left_closet =
      p.second_floor [[6.5, 37.2, 11.5, 41], [6.5, 41, 10.4, 43.3]]
      & {
        walls.left_to_attic = { line = 6.5, span = [39.93, 43.3] },
        surfaces.attic.ft2 = 28,
      },
  },
  doors = {
    front_closet_north = { between = ["front_bedroom", "front_closet_north"], level = 2, line = [[21.5, 14.4], [21.5, 22.9]], usually = "closed" },
    front_closet_south = { between = ["front_closet_south", "front_bedroom"], level = 2, line = [[11.7, 20.7], [11.7, 22.5]], usually = "closed" },
    front_bedroom = { between = ["front_bedroom", "bedroom_hall"], level = 2, line = [[14.75, 23.3], [18.24, 23.3]], usually = "closed" },
    halls = { between = ["bedroom_hall", "second_hall"], level = 2, line = [[15.35, 37.2], [17.85, 37.2]], usually = "open" },
    left_bedroom.between = ["left_bedroom", "bedroom_hall"],
    right_bedroom = { between = ["bedroom_hall", "right_bedroom"], line = [[18.6, 32.4], [18.6, 34.92]] },
    left_closet.line = [[9.4, 37.2], [11.5, 37.2]],
    second_bath.line = [[14.19, 43.9], [16.32, 43.9]],
  },
}
