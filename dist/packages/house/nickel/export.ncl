# Everything the app reads: each house, checked, and what each "what if" would change in it.
let A = std.array in
let R = std.record in
let finish = import "finish.ncl" in
let schema = import "schema/house.ncl" in

# A house worked out in full and checked. Going through JSON settles every value once, so comparing houses is quick.
let settled = fun layers => (finish layers | schema.House) |> std.serialize 'Json |> std.deserialize 'Json in

# A "what if" outranks a default answer and gives way to one a layer has decided on.
let supposing = fun house question option =>
  settled (house & { assumptions."%{question}".answer | priority -1 = option })
in

# The places where two finished houses differ. A list may gain items at its end; anything else that changes shape is replaced whole.
let differences_at = fun path value => [{ include [path, value] }] in
let rec differences = fun path before after =>
  if before == after then
    []
  else if std.is_record before && std.is_record after && R.fields before == R.fields after then
    R.fields before |> A.flat_map (fun f => differences (path @ [f]) before."%{f}" after."%{f}")
  else if std.is_array before && std.is_array after && A.length after >= A.length before then
    after
    |> A.map_with_index (fun i item =>
      if i < A.length before then differences (path @ [i]) (A.at i before) item else differences_at (path @ [i]) item
    )
    |> A.flatten
  else
    differences_at path after
in

let exported = fun layers =>
  let house = settled layers in
  {
    include house,
    # Only what is still open here: a question this house has answered changes nothing, so it is left out.
    questions | Array schema.Question =
      layers.assumptions
      |> R.to_array
      |> A.map (fun { field, value } =>
        {
          id = field,
          label = value.label,
          about = value.about,
          options = value.options |> A.map (fun o => { id = o.id, label = o.label, changes = differences [] house (supposing layers field o.id) }),
        }
      )
      |> A.filter (fun q => A.any (fun o => o.changes != []) q.options),
  }
in
[ import "niagara/today/house.ncl", import "niagara/planned/house.ncl"] |> A.map exported
