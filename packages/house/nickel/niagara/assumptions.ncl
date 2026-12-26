# What nobody has measured yet. Each is a question with its possible answers; the first answer is the base case.
# `value` is the answer in use. A layer that knows better sets `answer`, and everything worked out from it follows.
let m = import "materials.ncl" in
let answers_from = fun choices picked =>
  let found = choices |> std.array.filter (fun c => c.id == picked) in
  if found == [] then std.fail_with "No answer is called `%{picked}`" else (std.array.first found).value
in
let question = fun label options =>
  {
    include [label, options],
    about | default = "heat",
    answer | default = (std.array.first options).id,
    value = answers_from options answer,
  }
in
{
  assumptions = {
    # U and solar heat gain of the glass and frame together: ASHRAE Handbook of Fundamentals, ch. 15, wood or vinyl frames
    windows =
      question
        "Windows"
        [
          { id = "double_clear", label = "Double", value = { u = 0.49, sunAdmitted = 0.56 } },
          { id = "single", label = "Single", value = { u = 0.89, sunAdmitted = 0.64 } },
          { id = "single_with_storm", label = "Single and storm", value = { u = 0.5, sunAdmitted = 0.56 } },
          { id = "double_low_e", label = "Double, low-E", value = { u = 0.3, sunAdmitted = 0.35 } },
        ],
    # R in the cavity
    wood_walls =
      question
        "Wood walls"
        [
          { id = "empty", label = "Empty", value = 1 },
          { id = "partial_fill", label = "Part filled", value = 6 },
          { id = "r11_batt", label = "R-11", value = 11 },
          { id = "dense_pack", label = "Dense pack", value = 13 },
        ],
    # R on the ceilings and walls that meet the attic
    attic =
      question
        "Attic"
        [
          { id = "none", label = "Bare", value = 0 },
          { id = "r19", label = "R-19", value = 19 },
          { id = "r30", label = "R-30", value = 30 },
          { id = "r38", label = "R-38", value = 38 },
          { id = "r49", label = "R-49", value = 49 },
        ],
    # Layers inside the foundation wall
    basement_walls =
      question
        "Basement walls"
        [
          { id = "none", label = "Bare", value = [] },
          { id = "foam_2in", label = "2 in foam", value = [m.foam 2] },
          { id = "foam_2in_and_batts", label = "2 in foam, batts", value = [m.foam 2, m.studs "Rockwool" 3.5 15, m.drywall 0.5] },
        ],
    # The foundation wall itself
    foundation =
      question
        "Foundation"
        [
          { id = "block", label = "Block", value = m.block },
          { id = "concrete", label = "Concrete", value = m.concrete 8 },
          { id = "brick", label = "Brick", value = m.brick 12 },
        ],
    # What the original walls and ceilings are finished with
    wall_finish =
      question
        "Old walls"
        [
          { id = "plaster", label = "Plaster", value = m.plaster },
          { id = "drywall", label = "Drywall", value = m.drywall 0.5 },
        ]
      & { about = "time" },
    # Gallons of water for each square foot EDR of an old column radiator. The published figures disagree.
    radiator_water =
      question
        "Radiator water"
        [
          { id = "less", label = "0.11 gal", value = 0.114 },
          { id = "more", label = "0.19 gal", value = 0.188 },
        ]
      & { about = "time" },
    # Feet below outside grade: down five stair risers, or seven clear feet under the joists
    basement_depth =
      question
        "Basement depth"
        [
          { id = "shallow", label = "3 ft", value = 3 },
          { id = "full", label = "4¾ ft", value = 4.75 },
        ],
  },
}
