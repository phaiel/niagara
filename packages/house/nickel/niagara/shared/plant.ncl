{
  assumptions,
  plant = {
    # Technical data manual 5472 801, natural gas. The cut-off is parameter 1606.4 as delivered: 50 K·min.
    boiler = {
      id = "boiler",
      name = "Vitodens 100-W",
      model = "B1HE-120",
      minBtuh = 11000,
      maxBtuh = 113000,
      waterGal = 1.02,
      cutoffFMin = 90,
    },
    pipesGal = 5, # assumed: about 100 ft of 1 in copper, and the separator
    # An unmeasured cast-iron radiator, for each square foot EDR. Weight: a supply house's rule of thumb.
    perEdr = { waterGal = assumptions.radiator_water.value, metalLb = 7 },
    separator = { id = "separator", name = "Caleffi SEP4" },
    filters = [
      { id = "dirt_separator", name = "Discal DirtMag" },
      { id = "strainer", name = "Y-strainer" },
    ],
    circuits = {
      cast_iron = {
        name = "Cast iron",
        pump = { id = "cast_iron_pump", name = "Grundfos ALPHA 15" },
        meter = { id = "cast_iron_meter", name = "Cast iron meter", model = "TM1" },
        supplyF = 160,
        dropF = 20,
      },
      underfloor = {
        name = "Underfloor",
        pump = { id = "underfloor_pump", name = "Taco RMB-1 pump" },
        mixing = { id = "mixing_block", name = "Taco RMB-1" },
        meter = { id = "underfloor_meter", name = "Underfloor meter", model = "TM1" },
        supplyF = 120,
        dropF = 10,
      },
    },
  },
}
