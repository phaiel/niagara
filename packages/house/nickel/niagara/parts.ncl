# Parts that repeat. Each is an unfinished record: merge it with what is particular to the one at hand.
{
  # Walls by where they stand. Lines are from the plans, in feet: d for front and back, x for left and right.
  shell =
    let brick = { construction = "brick" } in
    {
      front = brick & { side = "front", line = 9 },
      back = brick & { side = "back", line = 50.5 },
      left = brick & { side = "left", line = 0 },
      right = brick & { side = "right", line = 28.75 },
    },
  porch = {
    front = { side = "front", line = 0 },
    left = { side = "left", line = 14.25 },
    right = { side = "right", line = 28 },
  },
  dormer = {
    front = { side = "front", line = 23.5 },
    back = { side = "back", line = 37.75 },
    left = { side = "left", line = 1.5 },
    right = { side = "right", line = 27.25 },
  },
  # The second floor's own new front, over the old roof.
  new_front = { side = "front", line = 12, construction = "new_siding" },
  to_attic = { construction = "attic_wall", beyond = "attic", height = 7.5 },
  old = { construction = "siding" },
  new = { construction = "new_siding" },

  window = { kind = "window", construction = "window" },
  outside_door = { kind = "door", construction = "door", height | default = 6.67 },

  over_basement = { kind = "floor", construction = "first_floor", beyond = "basement" },
  under_attic = { kind = "ceiling", construction = "attic_ceiling", beyond = "attic" },
  # A roof is larger than the ceiling under it; the ratio is from the 3D model.
  under_roof = fun ceiling_ft2 => { kind = "ceiling", construction = "foam_roof", ft2 = ceiling_ft2 * 1.235 },

  cast_iron = { circuit = "cast_iron" },
  underfloor = { circuit = "underfloor" },
  # A cast-iron radiator nobody has measured: under its window, drawn four tubes deep and 26 in tall.
  radiator = {
    kind = "radiator",
    name | default = "Radiator",
    size = { height | default = 2.17, depth | default = 0.6 },
    rating | default = null,
    holds | default = null,
  },
  # Panels cover the whole area unless given.
  warmboard = { kind = "floor", name = "Warmboard", build = "warmboard", tubesAlong = "depth" },

  bedroom = { use = "sleeping" },
  closet = { use = "storage" },
  hall = { use = "passage" },
  first_floor = fun shape => { outline = { level = 1, rects = shape } },
  second_floor = fun shape => { outline = { level = 2, rects = shape } },
}
