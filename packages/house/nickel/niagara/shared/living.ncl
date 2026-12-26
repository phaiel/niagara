# The open first-floor room: one thermostat, three radiators. Its front wall and roof differ between the houses.
let p = import "../parts.ncl" in
{
  areas.living =
    p.first_floor [[0.74, 9.2, 28, 34.6]]
    & {
      name = "Living, dining, kitchen",
      rooms = {
        living = { name = "Living room", at = [12, 15.6] },
        dining = { name = "Dining room", at = [8.7, 28.2] },
        kitchen = { name = "Kitchen", at = [23, 28.2] },
      },
      walls = {
        left =
          p.shell.left
          & {
            span = [8, 35],
            height = 7.81,
            openings = {
              front = p.window & { name = "Living, left front", at = 11.7, width = 2.2, height = 2.3 },
              rear = p.window & { name = "Living, left rear", at = 20.6, width = 2.2, height = 2.3 },
              dining = p.window & { name = "Dining", at = 29.2, width = 6.4, height = 4.9 },
            },
          },
        right =
          p.shell.right
          & {
            span = [9, 35],
            height = 8.84,
            openings = {
              front = p.window & { name = "Living, right front", at = 12.65, width = 2.3, height = 4.6 },
              rear = p.window & { name = "Living, right rear", at = 17.15, width = 2.3, height = 4.6 },
              kitchen_front = p.window & { name = "Kitchen front", at = 23.15, width = 2.3, height = 2.8 },
              kitchen_rear = p.window & { name = "Kitchen rear", at = 30.65, width = 2.3, height = 2.8 },
            },
          },
      },
      surfaces.floor = p.over_basement,
      thermostat = { name = "Living area thermostat", valves.living_valve = p.cast_iron },
      emitters = {
        baseray =
          p.radiator
          & {
            name = "Burnham Baseray 9A",
            valve = "living_valve",
            wall = "front",
            at = [7.75, 10],
            size = { length = 10, height = 0.82, depth = 0.21 },
            rating = { type = "per_foot", btuhPerFt = 480, lengthFt = size.length, exponent = 1.24 },
            # Burnham: 0.3 gal and 15 lb a foot
            holds = { waterGal = 0.3 * size.length, metalLb = 15 * size.length },
          },
        regent =
          p.radiator
          & {
            name = "Hudson Reed Regent",
            valve = "living_valve",
            wall = "right",
            at = [27.55, 10.5],
            size = { length = 1.54, height = 4.92, depth = 0.33 },
            rating = { type = "watts", wattsAtDt50 = 1355, exponent = 1.35 },
          },
        dining_radiator =
          p.radiator
          & {
            name = "American Radiator Co.",
            valve = "living_valve",
            wall = "back",
            at = [4.3, 34.1],
            size = { length = 1.67, height = 3.17, depth = 0.96 },
            rating = { type = "sections", pattern = "column", count = 4, heightIn = 38, sections = 8 }, # columns, not tubes: assumed
          },
      },
      drawing = {
        walls = [[[0.74, 21.68], [5.11, 21.68]], [[18.73, 21.68], [28, 21.68]]],
        fixtures = [
          [[16.76, 21.68], [16.76, 30.36], [19.61, 30.36], [19.61, 23.84], [24.86, 23.84], [26.07, 25.05], [26.07, 34.24]],
          [[26, 26.6], [28, 26.6]],
          [[26, 29.2], [28, 29.2]],
        ],
      },
    },
}
