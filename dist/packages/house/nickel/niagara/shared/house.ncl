# What is true of this address whichever house stands on it. Lakewood, Ohio, facing just south of east.
(import "../assumptions.ncl")
& (import "../constructions.ncl")
& (import "plant.ncl")
& (import "buffers.ncl")
& (import "living.ncl")
& (import "first_floor.ncl")
& (import "second_floor.ncl")
& {
  site = {
    latitude = 41.47,
    longitude = -81.82,
    groundReflects = 0.2, # lawn, pavement and now and then snow
    # Cuyahoga County's 2017 and 2023 building footprints (91.0° both) and the assessor's sketch (90.5°).
    frontAzimuth = 91,
    designOutdoorF = -10, # the coldest the owner has seen; ASHRAE's 99.6% day for Cleveland is about 2
    groundF = 51,
    indoorF = 68,
  },
  floors = {
    first = {
      level = 1,
      name = "First floor",
      ceilingFt = 8.5,
      inside.brick = [0.74, 9.2, 28, 49.77], # everything inside the brick walls
    },
    second = { level = 2, name = "Second floor", ceilingFt = 7.5 },
  },
  # People, cooking, lights and appliances: most of it where people live.
  gains = { btuh = 3000, shares.living = 0.6 },
  stairwell = { from = "laundry", to = "stairs", width = 3 },
}
