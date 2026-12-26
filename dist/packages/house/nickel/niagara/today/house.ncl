# The house as it stands.
(import "../shared/house.ncl")
& (import "first_floor.ncl")
& (import "second_floor.ncl")
& {
  id = "today",
  name = "2166 Niagara",
  built = true,
  airChanges = 0.6, # assumed until a blower-door test: Manual J puts a loose house at 0.66
  # Viessmann's own figures at 15:04. One mild day: replace it with a longer, colder stretch when there is one.
  reading = {
    date = "2026-12-21",
    gasM3 = 5,
    hours = 15.07,
    btuPerM3 = 36600,
    efficiency = 0.95, # condensing, at 109 °F supply
    outdoorF = 38,
    indoorF = 69,
    gainsBtuh = 4800, # 3,000 from people and appliances, 1,800 of sun
  },
}
