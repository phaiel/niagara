# Everything both houses are made of. Layers run from the far side to the room.
let m = import "materials.ncl" in
{
  assumptions,
  inside = { wall = "partition", floor = "upper_floor" },
  constructions = {
    # Two wythes, furred and plastered. Solid brick loses 83% of its calculated heat (BRE 2014, 85 walls).
    brick = m.layered.wall & { sunAbsorbed = m.sun_on.brick, name = "Brick wall", layers = [m.brick 7.625, m.air_space, assumptions.wall_finish.value], measuredShare = 0.83 },
    siding =
      m.layered.wall
      & {
        sunAbsorbed = m.sun_on.siding,
        name = "Wood wall",
        layers = [m.siding 0.75, m.boards 0.5, m.studs "Cavity" 3.5 assumptions.wood_walls.value, assumptions.wall_finish.value],
      },
    new_siding =
      m.layered.wall
      & {
        sunAbsorbed = m.sun_on.siding,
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
        sunAbsorbed = m.sun_on.shingles,
        name = "Foam-insulated roof",
        layers = [m.shingles, m.boards 0.75, m.joists "Closed-cell foam" 5 32.5, m.drywall 0.5],
      },
    bare_roof = m.layered.roof & { sunAbsorbed = m.sun_on.shingles, name = "Roof over the attic", layers = [m.shingles, m.boards 0.75] },
    attic_ceiling =
      m.layered.ceiling
      & {
        name = "Ceiling under the attic",
        layers = [m.insulation assumptions.attic.value, assumptions.wall_finish.value],
      },
    batt_ceiling =
      m.layered.ceiling
      & {
        name = "Ceiling under the attic, batts",
        layers = [m.joists "Fiberglass" 12 38.4, m.drywall 0.5],
      },
    attic_wall =
      m.layered.inside_wall
      & {
        name = "Wall to the attic",
        layers = [m.insulation assumptions.attic.value, assumptions.wall_finish.value],
      },
    # Inside the house: between two rooms, and between a ceiling and the floor above
    partition =
      m.layered.inside_wall
      & {
        name = "Partition",
        layers = [assumptions.wall_finish.value, m.air_space, assumptions.wall_finish.value],
      },
    upper_floor =
      m.layered.ceiling
      & {
        name = "Floor between storeys",
        layers = [m.boards 1.5, m.air_space, assumptions.wall_finish.value],
      },
    window = assumptions.windows.value & { name = "Window", capacity = 0 },
    door = { name = "Door", u = 0.4, capacity = m.solid_wood 1.75 },
    porch_deck = { name = "Porch roof and floor", u = 0.3, capacity = m.solid_wood 1.5 }, # uninsulated, over a void
    new_porch_floor = { name = "Insulated porch floor", u = 0.05, capacity = m.solid_wood 1.5 }, # R-19, assumed
    first_floor = { name = "Floor over the basement", u = 0.25, capacity = m.solid_wood 1.5 }, # boards and joists, no insulation
  },
}
