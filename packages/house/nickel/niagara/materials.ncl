# Resistances in h·ft²·°F/Btu: ASHRAE Handbook of Fundamentals, ch. 26, unless a line says otherwise.
# Capacities in Btu/ft²·°F, from density in lb/ft³ and specific heat in Btu/lb·°F: California's JA4.5 tables, which
# take 0.2 for all masonry and 0.39 for wood. Insulation holds too little to count.
let per_inch_of = fun lb_per_ft3 btu_per_lb => lb_per_ft3 * btu_per_lb / 12 in
let wood_per_inch = 1.25 in
let wood_holds = per_inch_of 32 0.39 in
let per_inch = fun name r_per_inch holds inches => { include name, r = r_per_inch * inches, capacity = holds * inches } in
# Studs, plates and headers take a quarter of a wall; joists and rafters a tenth of a ceiling.
let framed = fun framing name inches cavityR => { include [name, cavityR, framing], studR = wood_per_inch * inches, capacity = framing * wood_holds * inches }
in
{
  # What a floor or a door of this much solid wood holds.
  solid_wood = fun inches => wood_holds * inches,

  brick = per_inch "Brick" 0.2 (per_inch_of 120 0.2),
  drywall = per_inch "Drywall" 0.9 (per_inch_of 50 0.26),
  # ¾ in of gypsum plaster at 105 lb/ft³ on wood lath: as good an insulator as ½ in of drywall, and three times as heavy
  plaster = { name = "Plaster", r = 0.45, capacity = 0.75 * per_inch_of 105 0.2 + 0.25 * wood_holds },
  siding = per_inch "Siding" 1.07 wood_holds,
  boards = per_inch "Boards" wood_per_inch wood_holds,
  concrete = per_inch "Concrete" 0.08 (per_inch_of 140 0.2),
  foam = per_inch "Closed-cell foam" 6.5 0, # aged; fresh foam reads higher
  studs = framed 0.25,
  joists = framed 0.1,
  air_space = { name = "Air space", r = 0.9, capacity = 0 },
  # 7/16 in of OSB behind the foam
  zip_panel = { name = "ZIP R-6 panel", r = 6, capacity = 0.6 },
  shingles = { name = "Shingles", r = 0.44, capacity = 0.25 * per_inch_of 70 0.35 },
  # 38 lb/ft²
  block = { name = "Hollow concrete block, 8 in", r = 1.11, capacity = 7.6 },
  # Share of the sun each finish takes in (ASHRAE; siding of unknown color from Standard 140).
  sun_on = { brick = 0.63, siding = 0.6, shingles = 0.85 },
  insulation = fun r => { name = "Insulation", include r, capacity = 0 },

  # Something built in layers, with the air films inside and outside together.
  layered = {
    wall = { filmsR = 0.85, measuredShare | default = 1 },
    inside_wall = { filmsR = 1.36, measuredShare | default = 1 },
    ceiling = { filmsR = 1.22, measuredShare | default = 1 },
    roof = { filmsR = 0.78, measuredShare | default = 1 },
  },
}
