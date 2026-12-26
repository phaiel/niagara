# The house after the renovation. Outlines: Beegan A2 rev 3.
(import "../shared/house.ncl")
& (import "first_floor.ncl")
& (import "primary_suite.ncl")
& (import "second_floor.ncl")
& {
  id = "planned",
  name = "Planned",
  built = false,
  reading = null,
  airChanges = 0.35, # assumed: Manual J's average house
  assumptions.attic.answer = "r30",
}
