# What the renovation does to the rest of the second floor. The two dormer bedrooms stay, their walls insulated and the rooms in front of them heated.
let p = import "../parts.ncl" in
{
  floors.second.inside = {
    front = [7.1, 0.47, 22, 11.8],
    bath = [7.1, 11.8, 26.8, 15.6],
    storage = [2, 12.4, 7.1, 15.6],
    dormers = [2, 15.6, 26.8, 37.2],
    middle = [6.2, 37.2, 25.85, 43.3],
    rear = [0.74, 43.3, 25.85, 49.77],
  },
  areas = {
    left_bedroom.walls = {
      back = p.new & { height = 2.65 },
      left = p.new & { span = [23, 37], height = 5.27 },
    },
    right_bedroom =
      p.second_floor [[18.5, 23.3, 26.8, 37.2]]
      & {
        walls = {
          back = p.new & { span = [18, 28], height = 0.57 },
          right = p.new & { height = 5.05 },
        },
        surfaces.roof = p.under_roof 115.4,
      },
    second_bath =
      p.second_floor [[12.4, 44, 20.2, 49.77], [20.2, 39.9, 25.85, 49.77]]
      & {
        rooms.bath.at = [23, 44.8],
        walls = {
          back = { span = [12, 27], height = 5.48 },
          back_above = p.new & { side = "back", line = 50.5, span = [16, 27], height = 2.12 },
          right =
            p.new
            & {
              side = "right",
              line = 26.25,
              span = [40, 51],
              height = 4.45,
              openings.window = p.window & { name = "Second-floor bath, right", at = 46.25, width = 2.5, height = 2.2 },
            },
        },
        surfaces.attic.ft2 = 100.8,
        emitters.second_bath_floor = p.warmboard & { valve = null }, # not designed yet
      },
    stairs.walls = {
      back.height = 2.35,
      front_to_attic.span = [0.74, 6.6],
    },
    second_hall =
      p.second_floor [[14.6, 23.3, 18.5, 37.2], [11.8, 37.2, 17.8, 44], [10.5, 41.2, 11.8, 43.3], [9.5, 43.3, 11.8, 44], [9.5, 44, 12.4, 49.77]]
      & {
        rooms.hall.at = [14.8, 40.6],
        walls.back = { span = [9, 12], height = 6.73 },
        surfaces = { roof = p.under_roof 54.2, attic.ft2 = 61.9 },
      },
    left_closet =
      p.second_floor [[6.2, 37.2, 11.8, 41.2], [6.2, 41.2, 10.5, 43.3]]
      & {
        walls.left_to_attic = { line = 6.2, span = [40, 43.3] },
        surfaces.attic.ft2 = 31.4,
      },
    right_closet =
      p.closet
      & p.second_floor [[17.8, 37.2, 25.85, 39.9]]
      & {
        name = "Right bedroom closet",
        rooms.closet = { name = "Closet", at = [21.8, 38.5] },
        walls.right = p.new & { side = "right", line = 26.25, span = [37, 40], height = 4.07 },
        surfaces.attic = p.under_attic & { ft2 = 21.7 },
      },
    linen =
      p.closet
      & p.second_floor [[17.8, 39.9, 20.2, 44]]
      & {
        name = "Linen",
        rooms.linen = { name = "Linen", at = [19, 42] },
        surfaces.attic = p.under_attic & { ft2 = 9.8 },
      },
  },
  doors = {
    left_bedroom.between = ["left_bedroom", "second_hall"],
    right_bedroom = { between = ["second_hall", "right_bedroom"], line = [[18.5, 32.4], [18.5, 34.92]] },
    left_closet.line = [[9.4, 37.2], [11.8, 37.2]],
    right_closet = { between = ["right_bedroom", "right_closet"], level = 2, line = [[19.6, 37.2], [22.2, 37.2]], usually = "closed" },
    right_closet_hall = { between = ["second_hall", "right_closet"], level = 2, line = [[17.8, 37.64], [17.8, 39.48]], usually = "closed" },
    linen = { between = ["second_hall", "linen"], level = 2, line = [[17.8, 40.07], [17.8, 43.81]], usually = "closed" },
    second_bath.line = [[15.99, 44], [17.57, 44]],
  },
}
