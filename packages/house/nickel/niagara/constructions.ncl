# Everything both houses are made of.
let m = import "materials.ncl" in
{
  assumptions,
  constructions = {
    # Two wythes, furred and plastered. Solid brick loses 83% of its calculated heat (BRE 2014, 85 walls).
    brick = m.layered.wall & { name = "Brick wall", layers = [m.brick 7.625, m.air_space, m.drywall 0.5], measuredShare = 0.83 },
    siding =
      m.layered.wall
      & {
        name = "Wood wall",
        layers = [m.siding 0.75, m.boards 0.5, m.studs "Cavity" 3.5 assumptions.wood_walls.value, m.drywall 0.5],
      },
    new_siding =
      m.layered.wall
      & {
        name = "New wood wall",
        layers = [m.siding 0.75, m.zip_panel, m.studs "Rockwool" 3.5 15, m.drywall 0.5],
      },
    foundation =
      m.layered.wall
      & {
        name = "Foundation above grade",
        layers = [assumptions.foundation.value] @ assumptions.basement_walls.value,
      },
    foam_roof =
      m.layered.roof
      & {
        name = "Foam-insulated roof",
        layers = [m.boards 0.75, m.shingles, m.joists "Closed-cell foam" 5 32.5, m.drywall 0.5],
      },
    bare_roof = m.layered.roof & { name = "Roof over the attic", layers = [m.boards 0.75, m.shingles] },
    attic_ceiling =
      m.layered.ceiling
      & {
        name = "Ceiling under the attic",
        layers = [m.drywall 0.5, m.insulation assumptions.attic.value],
      },
    batt_ceiling =
      m.layered.ceiling
      & {
        name = "Ceiling under the attic, batts",
        layers = [m.drywall 0.5, m.joists "Fiberglass" 12 38.4],
      },
    attic_wall =
      m.layered.inside_wall
      & {
        name = "Wall to the attic",
        layers = [m.drywall 0.5, m.insulation assumptions.attic.value],
      },
    window = { name = "Window", u = assumptions.windows.value },
    door = { name = "Door", u = 0.4 },
    porch_deck = { name = "Porch roof and floor", u = 0.3 }, # uninsulated, over a void
    new_porch_floor = { name = "Insulated porch floor", u = 0.05 }, # R-19, assumed
    first_floor = { name = "Floor over the basement", u = 0.25 }, # boards and joists, no insulation
  },
}
