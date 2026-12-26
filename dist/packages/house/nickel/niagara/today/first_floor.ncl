# The unheated sunroom, and the living area's front wall behind it.
let p = import "../parts.ncl" in
{
  floors.first.inside.sunroom = [14.69, 0.47, 27.6, 9.2],
  areas = {
    living = {
      walls = {
        front =
          p.shell.front
          & {
            span = [0, 14],
            height = 9.12,
            openings.window = p.window & { name = "Living, front", at = 7.75, width = 9.5, height = 4.8 },
          },
        to_sunroom =
          p.shell.front
          & {
            span = [14, 29],
            height = 7.45,
            beyond = "sunroom",
            openings = {
              door = p.outside_door & { name = "Front door", at = 17.1, width = 3 },
              window = p.window & { name = "Living to sunroom", at = 24, width = 4, height = 4.6 },
            },
          },
        above_sunroom = p.shell.front & { span = [14, 29], height = 1.48 },
      },
      surfaces.roof = p.under_roof 180.7,
    },
    sunroom =
      p.first_floor [[14.69, 0.47, 27.6, 9.2]]
      & {
        name = "Sunroom",
        kind = "buffer",
        rooms.sunroom = { name = "Sunroom", at = [21.1, 4.9] },
        airCfm = 24.3, # 1.5 air changes an hour
        walls = {
          front =
            p.porch.front
            & p.old
            & {
              span = [14, 28],
              height = 8.14,
              openings.window = p.window & { name = "Porch front", at = 21.5, width = 9, height = 4.6 },
            },
          left =
            p.porch.left
            & p.old
            & {
              span = [0, 9],
              height = 8.17,
              openings.door = p.outside_door & { name = "Porch door", at = 3.6, width = 3 },
            },
          right =
            p.porch.right
            & p.old
            & {
              span = [0, 9],
              height = 8.13,
              openings.window = p.window & { name = "Porch side", at = 3.9, width = 5.8, height = 4.8 },
            },
        },
        surfaces = {
          roof = { kind = "ceiling", construction = "porch_deck", ft2 = 121.5 },
          floor = { kind = "floor", construction = "porch_deck", ft2 = 121.5 },
        },
      },
    rear_room.surfaces.attic.ft2 = 90.8,
    rear_closet.surfaces.attic.ft2 = 0.75,
    attic.surfaces.roof.ft2 = 442,
  },
}
