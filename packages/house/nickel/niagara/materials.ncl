# Resistances in h·ft²·°F/Btu: ASHRAE Handbook of Fundamentals, ch. 26, unless a line says otherwise.
let wood_per_inch = 1.25 in
let per_inch = fun name r_per_inch inches => { include name, r = r_per_inch * inches } in
# Studs, plates and headers take a quarter of a wall; joists and rafters a tenth of a ceiling.
let framed = fun framing name inches cavityR => { include [name, cavityR, framing], studR = wood_per_inch * inches }
in
{
  brick = per_inch "Brick" 0.2,
  drywall = per_inch "Drywall" 0.9,
  siding = per_inch "Siding" 1.07,
  boards = per_inch "Boards" wood_per_inch,
  concrete = per_inch "Concrete" 0.08,
  foam = per_inch "Closed-cell foam" 6.5, # aged; fresh foam reads higher
  studs = framed 0.25,
  joists = framed 0.1,
  air_space = { name = "Air space", r = 0.9 },
  zip_panel = { name = "ZIP R-6 panel", r = 6 },
  shingles = { name = "Shingles", r = 0.44 },
  block = { name = "Hollow concrete block, 8 in", r = 1.11 },
  insulation = fun r => { name = "Insulation", include r },

  # Something built in layers, with the air films inside and outside together.
  layered = {
    wall = { filmsR = 0.85, measuredShare | default = 1 },
    inside_wall = { filmsR = 1.36, measuredShare | default = 1 },
    ceiling = { filmsR = 1.22, measuredShare | default = 1 },
    roof = { filmsR = 0.78, measuredShare | default = 1 },
  },
}
