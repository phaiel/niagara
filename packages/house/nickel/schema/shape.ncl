# The words shapes are written in. Each one carries a contract and the matching JSON Schema,
# so a shape is written once and gives both the check and the TypeScript type.
let C = std.contract in
let when = fun json problem test =>
  {
    include json,
    check = C.from_validator (fun x => if test x then 'Ok else 'Error { message = problem }),
  }
in
let quoted = fun options => std.string.join ", " options in
let from_cases = fun cases pick =>
  {
    json.oneOf = cases |> std.record.values |> std.array.map (fun c => c.json),
    check =
      C.custom (fun label value =>
        let kind = pick value in
        if std.record.has_field kind cases then
          'Ok (C.apply cases."%{kind}".check label value)
        else
          'Error { message = "`%{kind}` is not one of: %{quoted (std.record.fields cases)}" }
      ),
  }
in
let of_record = fun cases value => cases |> std.record.fields |> std.array.filter (fun f => std.record.has_field f value) in
{
  text = when { type = "string" } "must be text" std.is_string,
  flag = when { type = "boolean" } "must be true or false" std.is_bool,
  id =
    when
      { type = "string" }
      "must be lower_snake_case"
      (fun x =>
        std.is_string x && std.string.is_match "^[a-z][a-z0-9_]*$" x
      ),
  date =
    when
      { type = "string" }
      "must be a date like 2026-12-21"
      (fun x =>
        std.is_string x && std.string.is_match "^\\d{4}-\\d{2}-\\d{2}$" x
      ),

  number = when { type = "number" } "must be a number" std.is_number,
  whole = when { type = "number" } "must be a whole number" (fun x => std.is_number x && std.number.is_integer x),
  positive = when { type = "number" } "must be above 0" (fun x => std.is_number x && x > 0),
  from_zero = when { type = "number" } "must be 0 or more" (fun x => std.is_number x && x >= 0),
  share = when { type = "number" } "must be from 0 to 1" (fun x => std.is_number x && x >= 0 && x <= 1),

  # Anything that can be written as JSON.
  anything = when { tsType = "unknown" } "" (fun _ => true),
  step = when { type = ["string", "number"] } "must be a field name or a place in a list" (fun x => std.is_string x || std.is_number x),

  one_of = fun options => when { enum = options } "must be one of: %{quoted options}" (fun x => std.array.elem x options),
  nullable = fun shape =>
    {
      json.anyOf = [shape.json, { type = "null" }],
      check = C.custom (fun label value => if value == null then 'Ok null else 'Ok (C.apply shape.check label value)),
    },
  # A problem in a part that has an id is reported with it.
  list = fun item =>
    {
      json = { type = "array", items = item.json },
      check =
        C.custom (fun label value =>
          let within = fun x =>
            if std.is_record x && std.record.has_field "id" x then C.label.with_message "in `%{x.id}`" label else label
          in
          if std.is_array value then
            'Ok (value |> std.array.map (fun x => C.apply item.check (within x) x))
          else
            'Error { message = "must be a list" }
        ),
    },
  pair = fun item =>
    {
      json = { type = "array", items = item.json, minItems = 2, maxItems = 2 },
      check =
        C.Sequence [
          Array item.check,
          C.from_validator (fun x => if std.array.length x == 2 then 'Ok else 'Error { message = "must have exactly two parts" }),
        ],
    },
  # Exactly `size` numbers, in order when `ordered` says so.
  numbers = fun size problem ordered =>
    when
      { type = "array", items.type = "number", minItems = size, maxItems = size }
      problem
      (fun x =>
        std.is_array x && std.array.length x == size && std.array.all std.is_number x && ordered x
      ),
  dictionary = fun item =>
    {
      check = { _ | item.check },
      json = { type = "object", additionalProperties = item.json },
    },

  optional = fun shape => shape & { may_be_left_out = true },
  about = fun words shape => shape & { note = words },

  # A record with these fields and no others.
  record = fun fields =>
    let names = std.record.fields fields in
    let needed = names |> std.array.filter (fun n => !(std.record.has_field "may_be_left_out" fields."%{n}")) in
    let noted = fun _name field =>
      if std.record.has_field "note" field then { description = field.note, allOf = [field.json] } else field.json
    in
    {
      json = { type = "object", properties = std.record.map noted fields, required = needed, additionalProperties = false },
      check =
        C.custom (fun label value =>
          if !(std.is_record value) then
            'Error { message = "must be a record" }
          else
            let given = std.record.fields value in
            let extra = given |> std.array.filter (fun n => !(std.record.has_field n fields)) in
            let missing = needed |> std.array.filter (fun n => !(std.record.has_field n value)) in
            if extra != [] then
              'Error { message = "has no field called `%{std.array.first extra}`" }
            else if missing != [] then
              'Error { message = "needs `%{std.array.first missing}`" }
            else
              'Ok (
                value
                |> std.record.map (fun n v =>
                  C.apply fields."%{n}".check (C.label.with_message "in `%{n}`" label) v
                )
              )
        ),
    },
  # One of several records, told apart by the value of the field `tag`.
  tagged = fun tag cases => from_cases cases (fun value => value."%{tag}"),
  # One of several records, told apart by which field is there.
  having = fun cases =>
    from_cases
      cases
      (fun value =>
        let found = of_record cases value in
        if found == [] then "?" else std.array.first found
      ),
}
