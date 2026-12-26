# What must hold across a whole house, beyond the shape of each part. A contract that lists every problem at once.
let A = std.array in
let touching_ft2 = 0.01 in
let covered_ft2 = 0.1 in
let ids = A.map (fun x => x.id) in
let sum = A.fold_left (fun a b => a + b) 0 in
let ft2 = fun [x0, d0, x1, d1] => (x1 - x0) * (d1 - d0) in
let overlap = fun [ax0, ad0, ax1, ad1] [bx0, bd0, bx1, bd1] =>
  let along = fun a0 a1 b0 b1 => std.number.max 0 (std.number.min a1 b1 - std.number.max a0 b0) in
  along ax0 ax1 bx0 bx1 * along ad0 ad1 bd0 bd1
in
let missing_from = fun known names => names |> A.filter (fun n => !(A.elem n known)) |> std.array.fold_left (fun seen n => if A.elem n seen then seen else seen @ [n]) [] in

let overlaps = fun house =>
  let placed =
    house.areas
    |> A.filter (fun a => a.outline != null)
    |> A.flat_map (fun a => a.outline.rects |> A.map (fun r => { id = a.id, level = a.outline.level, rect = r }))
  in
  placed
  |> A.map_with_index (fun i a =>
    placed
    |> A.slice (i + 1) (A.length placed)
    |> A.filter (fun b => a.level == b.level && overlap a.rect b.rect > touching_ft2)
    |> A.map (fun b => "%{a.id} and %{b.id} cover the same floor")
  )
  |> A.flatten
in

# With no overlaps, the areas cover a floor exactly when both sums match its size.
let uncovered = fun house =>
  house.floors
  |> A.flat_map (fun floor =>
    let rects = house.areas |> A.flat_map (fun a => if a.outline != null && a.outline.level == floor.level then a.outline.rects else []) in
    let within = rects |> A.flat_map (fun r => A.map (overlap r) floor.inside) |> sum in
    let gap = sum (A.map ft2 floor.inside) - within in
    let outside = sum (A.map ft2 rects) - within in
    let shown = fun x => std.to_string (std.number.floor (x * 10 + 0.5) / 10) in
    (if gap > covered_ft2 then ["%{floor.name}: %{shown gap} ft² belongs to no area"] else [])
    @ (if outside > covered_ft2 then ["%{floor.name}: areas reach %{shown outside} ft² outside it"] else [])
  )
in

let unknown_areas = fun house =>
  let named =
    A.flat_map (fun a => A.map (fun s => s.beyond) a.walls @ A.map (fun s => s.beyond) a.surfaces) house.areas
    @ A.flat_map (fun d => d.between) house.doors
    @ std.record.fields house.gains.shares
    @ (if house.stairwell == null then [] else [house.stairwell.from, house.stairwell.to])
  in
  missing_from (["outdoors"] @ ids house.areas) named |> A.map (fun id => "Unknown area %{id}")
in

let unknown_constructions = fun house =>
  house.areas
  |> A.flat_map (fun a =>
    A.map (fun s => s.construction) a.surfaces
    @ A.flat_map (fun w => [w.construction] @ A.map (fun o => o.construction) w.openings) a.walls
  )
  |> A.append house.inside.wall
  |> A.append house.inside.floor
  |> missing_from (std.record.fields house.constructions)
  |> A.map (fun id => "Unknown construction %{id}")
in

let broken_controls = fun house =>
  let valves = house.areas |> A.flat_map (fun a => if std.record.has_field "thermostat" a then a.thermostat.valves else []) in
  let emitters = house.areas |> A.flat_map (fun a => a.emitters) in
  let circuits = ids house.plant.circuits in
  let twice = fun kind names =>
    names |> A.filter (fun n => A.length (A.filter ((==) n) names) > 1) |> missing_from [] |> A.map (fun n => "Two %{kind}s are called %{n}")
  in
  (valves |> A.filter (fun v => !(A.elem v.circuit circuits)) |> A.map (fun v => "%{v.id} is on unknown circuit %{v.circuit}"))
  @ (emitters |> A.filter (fun e => e.valve != null && !(A.elem e.valve (ids valves))) |> A.map (fun e => "%{e.id} is on unknown valve %{e.valve}"))
  @ twice "valve" (ids valves)
  @ twice "emitter" (ids emitters)
in

let unsized = fun house =>
  house.areas
  |> A.flat_map (fun a =>
    (if a.outline == null && !(std.record.has_field "volumeFt3" a) then ["%{a.id} needs an outline or a volume"] else [])
    @ (if a.outline != null && std.record.has_field "ground" a then ["%{a.id}: only an area off the plan can touch the ground"] else [])
  )
in

std.contract.from_validator (fun house =>
  let problems = [unknown_areas, unknown_constructions, broken_controls, unsized, overlaps, uncovered] |> A.flat_map (fun rule => rule house) in
  if problems == [] then 'Ok else 'Error { message = std.string.join "; " problems }
)
