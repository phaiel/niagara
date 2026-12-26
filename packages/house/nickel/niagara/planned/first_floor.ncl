# The old sunroom, inside the house once it is insulated. Neither room has an emitter on the drawings.
let p = import "../parts.ncl" in
let over_void = { kind = "floor", construction = "new_porch_floor" } in
{
  floors.first.inside.porch = [14.75, 0.47, 27.5, 9.2],
  areas = {
    living = {
      walls.front =
        p.shell.front
        & {
          span = [0, 29],
          height = 5,
          openings.window = p.window & { name = "Living, front", at = 7.75, width = 9.5, height = 4.8 },
        },
      surfaces.roof = p.under_roof 91.3,
    },
    entry =
      p.hall
      & p.first_floor [[14.75, 0.47, 18.7, 9.2]]
      & {
        name = "Entry",
        rooms.entry = { name = "Entry", at = [16.7, 4.9] },
        walls = {
          front = p.porch.front & p.new & { span = [14, 19], height = 6.6 },
          left =
            p.porch.left
            & p.new
            & {
              span = [0, 9],
              height = 8.94,
              openings.door = p.outside_door & { name = "Porch door", at = 3.6, width = 3 },
            },
        },
        surfaces.floor = over_void & { ft2 = 34.5 },
      },
    tv_room =
      p.first_floor [[18.7, 0.47, 27.5, 9.2]]
      & {
        name = "TV room",
        rooms.tv_room = { name = "TV room", at = [23.1, 4.9] },
        walls = {
          front =
            p.porch.front
            & p.new
            & {
              span = [19, 28],
              height = 10.29,
              openings.window = p.window & { name = "Porch front", at = 21.5, width = 9, height = 4.6 },
            },
          right =
            p.porch.right
            & p.new
            & {
              span = [0, 9],
              height = 8.75,
              openings.window = p.window & { name = "Porch side", at = 3.9, width = 5.8, height = 4.8 },
            },
        },
        surfaces = { floor = over_void & { ft2 = 76.8 }, roof = p.under_roof 48 },
      },
    # The second floor covers more of the rear than it does today.
    rear_room.surfaces.attic.ft2 = 26.4,
    rear_closet.surfaces.attic.ft2 = 0.6,
    attic.surfaces.roof.ft2 = 430,
  },
  doors = {
    entry_tv_room = { between = ["entry", "tv_room"], level = 1, line = [[18.7, 0.47], [18.7, 8.65]], usually = "open" },
    entry_living = { between = ["entry", "living"], level = 1, line = [[15.6, 9.2], [18.6, 9.2]], usually = "open" },
  },
}
