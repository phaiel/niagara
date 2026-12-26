# The first floor behind the living area. Outlines: Beegan A1, A2 (project 25-051).
let p = import "../parts.ncl" in
{
  areas = {
    laundry =
      p.first_floor [[0.74, 34.6, 11.65, 43.35], [11.65, 40.7, 12.6, 43.35], [0.74, 43.35, 12.6, 49.77]]
      & {
        name = "Laundry",
        rooms = {
          laundry = { name = "Laundry", at = [7, 38] },
          back_entry = { name = "Back entry", at = [10, 46.6] },
        },
        walls = {
          back =
            p.shell.back
            & {
              span = [0, 13],
              height = 9.26,
              openings = {
                stair = p.window & { name = "Back stair", at = 3.7, width = 2.46, height = 4.4 },
                door = p.outside_door & { name = "Rear door", at = 9.5, width = 2.57 },
              },
            },
          left =
            p.shell.left
            & {
              span = [35, 51],
              height = 8.91,
              openings = {
                window = p.window & { name = "Laundry", at = 38.4, width = 2.4, height = 3.4 },
                door = p.outside_door & { name = "Side door", at = 45.45, width = 2.3 },
              },
            },
        },
        surfaces = {
          floor = p.over_basement,
          roof = p.under_roof 3.3,
          attic = { kind = "ceiling", construction = "batt_ceiling", ft2 = 35.1, beyond = "attic" },
        },
        thermostat.valves.laundry_valve = p.underfloor,
        emitters.laundry_floor =
          p.warmboard
          & {
            valve = "laundry_valve",
            # Edge to edge, under the cabinets and machines, up to the stairs.
            panels = [
              [0.74, 34.6, 11.65, 43.35],
              [11.65, 40.7, 12.6, 43.35],
              [0.74, 43.35, 12.6, 43.65],
              [6.65, 43.65, 12.6, 46.67],
              [8.28, 46.67, 12.6, 49.77],
            ],
            open = [
              [3.02, 35.41, 11.64, 40.13],
              [7.77, 34.8, 11.64, 35.41],
              [7.34, 40.13, 11.64, 43.3],
              [11.64, 40.89, 12.59, 43.3],
              [8.28, 43.3, 12.59, 43.65],
              [6.65, 43.65, 12.59, 46.67],
              [8.28, 46.67, 12.59, 49.77],
            ],
          },
        drawing =
          let treads = fun from to => std.array.map (fun x => [[x, from], [x, to]]) in
          {
            walls = [[[0.74, 43.32], [8.11, 43.32]]],
            fixtures =
              [
                [[2.53, 35.32], [2.53, 40.17], [0.74, 40.17]],
                [[0.74, 46.67], [8.28, 46.67], [8.28, 49.77]],
                [[6.65, 43.65], [6.65, 46.67]],
              ]
              @ treads 43.65 46.67 [5.77, 4.89, 4.01, 3.13, 2.25, 1.37]
              @ treads 46.67 49.77 [7.4, 6.52, 5.64, 4.76, 3.88, 3, 2.12, 1.24],
          },
      },
    first_bath =
      p.first_floor [[12.6, 40.45, 18.5, 49.77]]
      & {
        name = "First-floor bath",
        rooms.bath = { name = "Bath", at = [15.55, 45.1] },
        walls.back =
          p.shell.back
          & {
            span = [13, 19],
            height = 9.23,
            openings.window = p.window & { name = "First-floor bath", at = 15.45, width = 2.57, height = 1.5 },
          },
        surfaces.floor = p.over_basement,
        thermostat.valves.first_bath_valve = p.underfloor,
        emitters.first_bath_floor = {
          kind = "floor",
          name = "Mortar bed",
          valve = "first_bath_valve",
          build = "mortar_bed",
          tubesAlong = "width",
          panels = [[12.6, 40.45, 18.5, 47.64]], # everywhere but the tub
        },
        drawing.fixtures = [
          [[12.96, 47.64], [17.68, 47.64], [17.68, 49.64], [12.96, 49.64], [12.96, 47.64]],
          [[14.36, 41.15], [14.36, 43.96]],
          [[12.96, 44.9], [14.8, 44.9], [14.8, 46.15], [12.96, 46.15]],
        ],
      },
    rear_room =
      p.bedroom
      & p.first_floor [[18.5, 37.5, 28, 49.77]]
      & {
        name = "Rear room",
        rooms.rear_room = { name = "Rear room", at = [23.25, 43.2] },
        walls = {
          back =
            p.shell.back
            & {
              span = [19, 29],
              height = 8.93,
              openings.window = p.window & { name = "Rear room, back", at = 20.23, width = 2.46, height = 4.5 },
            },
          right =
            p.shell.right
            & {
              span = [37, 51],
              height = 8.3,
              openings.window = p.window & { name = "Rear room, right", at = 38.65, width = 2.3, height = 4.7 },
            },
        },
        surfaces = { floor = p.over_basement, attic = p.under_attic },
        thermostat.valves.rear_room_valve = p.cast_iron,
        emitters.rear_room_radiator = p.radiator & { valve = "rear_room_valve", wall = "right", at = [27.4, 43], size.length = 2.7 },
      },
    rear_closet =
      p.closet
      & p.first_floor [[25.5, 34.6, 28, 37.5]]
      & {
        name = "Rear closet",
        rooms.closet = { name = "Closet", at = [26.75, 36] },
        walls.right = p.shell.right & { span = [35, 37], height = 8.66 },
        surfaces = { floor = p.over_basement, roof = p.under_roof 3.1, attic = p.under_attic },
      },
    first_hall =
      p.hall
      & p.first_floor [[11.65, 34.6, 18.5, 40.45], [11.65, 40.45, 12.6, 40.7]]
      & {
        name = "First-floor hall",
        rooms.hall = { name = "Hall", at = [15, 37.6] },
        surfaces.floor = p.over_basement,
      },
    coat_closet =
      p.closet
      & p.first_floor [[18.5, 34.6, 21.85, 37.5]]
      & {
        name = "Closet 1",
        rooms.closet = { name = "Closet", at = [20.2, 36] },
        surfaces.floor = p.over_basement,
      },
    fridge =
      p.closet
      & p.first_floor [[21.85, 34.6, 25.5, 37.5]]
      & {
        name = "Fridge",
        rooms.fridge = { name = "Fridge", at = [23.7, 36] },
        surfaces.floor = p.over_basement,
      },
  },
  doors = {
    living_laundry = { between = ["living", "laundry"], level = 1, line = [[7.5, 34.6], [11.5, 34.6]], usually = "open" },
    living_hall = { between = ["living", "first_hall"], level = 1, line = [[11.65, 34.6], [14.84, 34.6]], usually = "open" },
    living_coat_closet = { between = ["living", "coat_closet"], level = 1, line = [[18.5, 34.6], [21.85, 34.6]], usually = "closed" },
    living_fridge = { between = ["living", "fridge"], level = 1, line = [[22.07, 34.6], [25.21, 34.6]], usually = "open" },
    rear_room = { between = ["first_hall", "rear_room"], level = 1, line = [[18.5, 37.71], [18.5, 40.7]], usually = "closed" },
    rear_closet = { between = ["rear_closet", "rear_room"], level = 1, line = [[25.5, 37.5], [28, 37.5]], usually = "closed" },
    first_bath = { between = ["first_hall", "first_bath"], level = 1, line = [[15.4, 40.45], [18.44, 40.45]], usually = "open" },
  },
}
