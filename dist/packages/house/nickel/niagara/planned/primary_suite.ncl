# The new rooms at the front of the second floor. Warmboard throughout; its thermostats and valves are not designed yet.
let p = import "../parts.ncl" in
let warm = p.warmboard & { valve = null } in
{
  areas = {
    primary_bedroom =
      p.bedroom
      & p.second_floor [[7.1, 0.47, 22, 11.8], [7.1, 11.8, 18.5, 15.6], [14.6, 15.6, 18.5, 23.3]]
      & {
        name = "Primary bedroom",
        rooms.primary_bedroom = { name = "Primary bedroom", at = [14.4, 6.4] },
        walls = {
          front =
            p.porch.front
            & p.new
            & {
              span = [6, 23],
              height = 6.25,
              openings.window = p.window & { name = "Primary bedroom", at = 14.38, width = 8, height = 4 },
            },
          front_above = p.new_front & { span = [7, 19], height = 0.92 },
        },
        surfaces.roof = p.under_roof 242.2,
        emitters.primary_bedroom_floor = warm,
      },
    walk_in_closet =
      p.closet
      & p.second_floor [[2, 15.6, 14.6, 23.3]]
      & {
        name = "Walk-in closet",
        rooms.closet = { name = "Closet", at = [8.3, 19.4] },
        walls.left = p.dormer.left & p.new & { span = [16, 23], height = 5.31 },
        surfaces.roof = p.under_roof 97,
        emitters.walk_in_closet_floor = warm,
      },
    primary_bath =
      p.second_floor [[18.5, 11.8, 26.8, 23.3]]
      & {
        name = "Primary bath",
        rooms.bath = { name = "Bath", at = [22.6, 17.5] },
        walls = {
          front = p.new_front & { span = [19, 28], height = 3.14 },
          right =
            p.dormer.right
            & p.new
            & {
              span = [11, 23],
              height = 5.09,
              openings = {
                front = p.window & { name = "Primary bath, front", at = 17.6, width = 2.2, height = 3.5 },
                rear = p.window & { name = "Primary bath, rear", at = 21.4, width = 2.2, height = 2.2 },
              },
            },
        },
        surfaces.roof = p.under_roof 95.5,
        emitters.primary_bath_floor = warm,
      },
    storage =
      p.closet
      & p.second_floor [[2, 12.4, 7.1, 15.6]]
      & {
        name = "Storage",
        rooms.storage = { name = "Storage", at = [4.5, 14] },
        walls = {
          front = p.new_front & { span = [1, 7], height = 3.81 },
          left = p.dormer.left & p.new & { span = [11, 16], height = 4.44 },
        },
        surfaces.roof = p.under_roof 16.3,
      },
  },
  doors = {
    primary_bath = { between = ["primary_bedroom", "primary_bath"], level = 2, line = [[18.5, 16.4], [18.5, 19.36]], usually = "closed" },
    walk_in_closet = { between = ["walk_in_closet", "primary_bedroom"], level = 2, line = [[14.6, 17.4], [14.6, 20.88]], usually = "closed" },
    primary_bedroom = { between = ["primary_bedroom", "second_hall"], level = 2, line = [[14.75, 23.3], [18.24, 23.3]], usually = "closed" },
  },
}
