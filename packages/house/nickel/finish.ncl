# Turns merged layers into the house the app reads: names become ids, records become lists, and what was left out gets its usual value.
# Everything before this step is still open to be merged. Nothing after it is.
let A = std.array in
let R = std.record in

# A record of named parts as a list, each part with its name as its id.
let listed = fun usual parts => parts |> R.to_array |> A.map (fun part => usual & part.value & { id = part.field }) in

let finish_wall = fun w =>
  let full = { beyond | default = "outdoors", openings | default = {} } & w in
  full & { openings | force = listed {} full.openings }
in
let finish_emitter = fun outline e =>
  # A warm floor fills its area unless told otherwise.
  if e.kind == "floor" then { panels | default = outline.rects } & e else e
in
let finish_thermostat = fun area t =>
  {
    id = "%{area.id}_thermostat",
    name = t.name,
    at = if R.has_field "at" t then t.at else null,
    valves = listed {} t.valves,
  }
in

let finish_area = fun named =>
  let full =
    {
      kind | default = "interior",
      use | default = "living",
      outline | default = null,
      rooms | default = {},
      walls | default = {},
      surfaces | default = {},
      emitters | default = {},
      drawing = { walls | default = [], fixtures | default = [] },
    }
    & named
  in
  let floor = if full.outline == null then {} else { level | default = full.outline.level } in
  full
  & {
    rooms | force = listed floor full.rooms,
    walls | force = listed {} full.walls |> A.map finish_wall,
    surfaces | force = listed { beyond | default = "outdoors" } full.surfaces,
    emitters | force = listed {} full.emitters |> A.map (finish_emitter full.outline),
  }
  & (if R.has_field "thermostat" full then { thermostat | force = finish_thermostat full ({ name | default = "%{full.name} thermostat" } & full.thermostat) } else {})
in

# Floor by floor, front to back, then left to right; what is not on the plan comes last.
let in_order = fun areas =>
  let place = fun a =>
    if a.outline == null then
      [99, 0, 0]
    else
      let first = A.first a.outline.rects in
      [a.outline.level, A.at 1 first, A.at 0 first]
  in
  let compare = fun a b =>
    let differing = A.zip_with (fun x y => x - y) (place a) (place b) |> A.filter ((!=) 0) in
    if differing == [] then 'Equal else if A.first differing < 0 then 'Lesser else 'Greater
  in
  A.sort compare areas
in

fun house =>
  std.record.remove "assumptions" house
  & {
    floors | force = listed {} house.floors |> A.map (fun floor => floor & { inside | force = R.values floor.inside }),
    areas | force = listed {} house.areas |> A.map finish_area |> in_order,
    doors | force = listed {} house.doors,
    plant.circuits | force = listed {} house.plant.circuits,
  }
