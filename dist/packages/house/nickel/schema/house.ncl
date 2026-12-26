# What a finished house looks like: the shapes the app reads. Layers are free to be partial; only the end result is held to this.
let s = import "shape.ncl" in
let feet = s.positive in
let capacity = s.about "Btu/ft²·°F: the heat it holds for each degree." s.from_zero in
let point = s.numbers 2 "must be a point: [x, d]" (fun _ => true) in
let line = s.pair point in
let rect =
  s.numbers
    4
    "must be a rectangle with its corners in order: [x0, d0, x1, d1]"
    (fun r =>
      std.array.at 2 r > std.array.at 0 r && std.array.at 3 r > std.array.at 1 r
    )
in
let span = s.numbers 2 "must run from low to high" (fun r => std.array.at 1 r > std.array.at 0 r) in
let some = fun item => let many = s.list item in { json = many.json, check = std.contract.Sequence [many.check, std.array.NonEmpty] } in

# Every shape with a name of its own in the app. `ref` uses one inside another.
let rec
  shapes = {
    Point = point,
    Rect = rect,
    Side = s.one_of ["front", "back", "left", "right"],

    # R in h·ft²·°F/Btu, U in Btu/h·ft²·°F.
    Layer =
      s.having {
        r = s.record { name = s.text, r = s.from_zero, include capacity },
        cavityR =
          s.record {
            name = s.text,
            cavityR = s.from_zero,
            include capacity,
            studR = s.positive,
            framing = s.about "Share of the area that is wood." s.share,
          },
      },
    Construction =
      s.having {
        layers =
          s.record {
            name = s.text,
            layers = s.about "From the far side to the room." (some (ref "Layer")),
            filmsR = s.about "Both air films together." s.from_zero,
            measuredShare = s.about "Measured loss over calculated loss, where walls like this have been measured." s.positive,
            sunAbsorbed = s.optional (s.about "Share of the sun on its outer face that it takes in." s.share),
          },
        u =
          s.record {
            name = s.text,
            u = s.positive,
            include capacity,
            sunAdmitted = s.optional (s.about "Share of the sun on glass and frame that ends up indoors (SHGC)." s.share),
          },
      },

    Opening =
      s.record {
        id = s.id,
        name = s.text,
        kind = s.one_of ["window", "door"],
        construction = s.id,
        at = s.about "Middle, along the wall." s.number,
        width = feet,
        height = feet,
      },
    Wall =
      s.record {
        id = s.id,
        side = ref "Side",
        line = s.about "Where the wall stands: d for front and back walls, x for left and right ones." s.number,
        include span,
        height = s.about "Average, where a roof cuts the wall." feet,
        construction = s.id,
        beyond = s.about "Another area's id, or `outdoors`." s.id,
        openings = s.list (ref "Opening"),
      },
    Surface =
      s.record {
        id = s.id,
        kind = s.one_of ["ceiling", "floor", "wall", "window"],
        construction = s.id,
        ft2 = s.optional (s.about "Spans the outline when left out." s.positive),
        beyond = s.id,
      },
    GroundContact =
      s.record {
        floorFt2 = s.positive,
        perimeterFt = feet,
        depthFt = feet,
        wallThicknessFt = feet,
        wall = some (ref "Layer"),
        floor = some (ref "Layer"),
      },

    Rating =
      s.tagged
        "type"
        {
          sections =
            s.record {
              type = s.one_of ["sections"],
              pattern = s.one_of ["column", "tube"],
              count = s.about "Columns or tubes across one section." s.positive,
              heightIn = s.positive,
              sections = s.positive,
            },
          watts =
            s.record {
              type = s.one_of ["watts"],
              wattsAtDt50 = s.about "EN 442: 70 °C mean water, 20 °C room." s.positive,
              exponent = s.positive,
            },
          per_foot =
            s.record {
              type = s.one_of ["per_foot"],
              btuhPerFt = s.about "I=B=R: 180 °F water, 65 °F air." s.positive,
              lengthFt = feet,
              exponent = s.positive,
            },
        },
    Holding = s.record { waterGal = s.positive, metalLb = s.positive },
    Radiator =
      s.record {
        id = s.id,
        name = s.text,
        valve = s.about "The zone valve that feeds it; null while nobody knows." (s.nullable s.id),
        kind = s.one_of ["radiator"],
        wall = ref "Side",
        at = s.about "Middle of the radiator." (ref "Point"),
        size = s.record { length = feet, height = feet, depth = feet },
        rating = s.about "Null until someone measures it." (s.nullable (ref "Rating")),
        holds = s.about "Null until someone looks it up." (s.nullable (ref "Holding")),
      },
    WarmFloor =
      s.record {
        id = s.id,
        name = s.text,
        valve = s.about "The zone valve that feeds it; null while nobody knows." (s.nullable s.id),
        kind = s.one_of ["floor"],
        build = s.one_of ["warmboard", "mortar_bed"],
        panels = some (ref "Rect"),
        open = s.optional (s.about "The part nothing stands on; all of it when left out." (s.list (ref "Rect"))),
        tubesAlong = s.one_of ["width", "depth"],
      },
    Emitter = s.tagged "kind" { radiator = ref "Radiator", floor = ref "WarmFloor" },

    Thermostat =
      s.record {
        id = s.id,
        name = s.text,
        at = s.about "Where it hangs, once someone has placed it." (s.nullable (ref "Point")),
        valves = some (s.record { id = s.id, circuit = s.id }),
      },
    Area =
      s.record {
        id = s.id,
        name = s.text,
        kind = s.about "Interior areas share the house's air leakage and people; buffers (basement, attic, sunroom) do not." (s.one_of ["interior", "buffer"]),
        use = s.one_of ["living", "sleeping", "storage", "passage"],
        outline =
          s.about
            "Its floor on the plan. Areas nobody walks through give a volume instead."
            (
              s.nullable (
                s.record {
                  level = s.whole,
                  rects = some (ref "Rect"),
                }
              )
            ),
        volumeFt3 = s.optional s.positive,
        airCfm = s.optional (s.about "Outdoor air, when not the house's own rate." s.from_zero),
        rooms = s.about "Labels on the plan. They hold nothing else." (s.list (s.record { id = s.id, name = s.text, at = ref "Point", level = s.whole })),
        walls = s.list (ref "Wall"),
        surfaces = s.list (ref "Surface"),
        ground = s.optional (ref "GroundContact"),
        thermostat = s.optional (ref "Thermostat"),
        emitters = s.list (ref "Emitter"),
        drawing =
          s.record {
            walls = s.about "Stubs of wall inside the area." (s.list line),
            fixtures = s.list (s.list point),
          },
      },

    Door =
      s.record {
        id = s.id,
        between = s.pair s.id,
        level = s.whole,
        include line,
        usually = s.one_of ["open", "closed"],
      },
    Floor = s.record { id = s.id, level = s.whole, name = s.text, ceilingFt = feet, inside = s.about "Areas must cover this exactly." (some (ref "Rect")) },

    Device = s.record { id = s.id, name = s.text, model = s.optional s.text },
    Boiler =
      s.record {
        id = s.id,
        name = s.text,
        model = s.optional s.text,
        minBtuh = s.about "Lowest and highest steady output." s.positive,
        maxBtuh = s.positive,
        waterGal = s.positive,
        cutoffFMin = s.about "Degrees over its target, added up by the minute, at which the burner stops." s.positive,
      },
    Circuit =
      s.record {
        id = s.id,
        name = s.text,
        pump = ref "Device",
        mixing = s.optional (s.about "Blends the water down for floors." (ref "Device")),
        meter = ref "Device",
        supplyF = s.about "Design supply temperature." s.number,
        dropF = s.about "Design drop across the emitters." s.positive,
      },
    Plant =
      s.record {
        boiler = ref "Boiler",
        pipesGal = s.about "Water in the mains and the separator." s.positive,
        perEdr = s.about "What an old radiator holds for each square foot EDR, where nobody has looked it up." (ref "Holding"),
        separator = ref "Device",
        filters = s.about "On the return, in order from the separator to the boiler." (s.list (ref "Device")),
        circuits = some (ref "Circuit"),
      },

    EnergyReading =
      s.record {
        date = s.date,
        gasM3 = s.positive,
        hours = s.positive,
        btuPerM3 = s.positive,
        efficiency = s.share,
        outdoorF = s.number,
        indoorF = s.number,
        gainsBtuh = s.about "People, appliances and sun over the same hours." s.number,
      },
    House =
      s.record {
        id = s.id,
        name = s.text,
        built = s.about "True for the house that stands today; a planned house has no live readings." s.flag,
        site =
          s.record {
            latitude = s.about "Two decimals, about a kilometre: enough for the sun and the weather, and no address." s.number,
            longitude = s.about "East is positive." s.number,
            groundReflects = s.about "Share of the sun that the ground outside throws back." s.share,
            frontAzimuth = s.about "Compass bearing the street side faces." s.number,
            designOutdoorF = s.number,
            groundF = s.about "Deep ground: about the year's average air temperature." s.number,
            indoorF = s.number,
          },
        floors = some (ref "Floor"),
        airChanges = s.about "Whole-house air changes per hour on the design day." s.positive,
        gains =
          s.record {
            btuh = s.about "People, cooking, lights and appliances." s.number,
            shares = s.about "By area; the rest goes by floor area." (s.dictionary s.number),
          },
        reading = s.about "What the boiler burned over a known stretch of weather: the check on everything calculated." (s.nullable (ref "EnergyReading")),
        constructions = s.dictionary (ref "Construction"),
        inside = s.about "What stands between two rooms, and between two storeys." (s.record { wall = s.id, floor = s.id }),
        areas = some (ref "Area"),
        doors = s.list (ref "Door"),
        stairwell = s.about "Air climbs through a stairwell; `width` is the opening's." (s.nullable (s.record { from = s.id, to = s.id, width = feet })),
        plant = ref "Plant",
      },

    # Something nobody has measured, and what each answer would change in the house. The first answer is the one in use.
    Question =
      s.record {
        id = s.id,
        label = s.text,
        about = s.about "Whether it changes how much heat the house needs, or only how fast things happen." (s.one_of ["heat", "time"]),
        options =
          some (
            s.record {
              id = s.id,
              label = s.text,
              changes = s.list (s.record { path = s.list s.step, value = s.anything }),
            }
          ),
      },
    ExportedHouse = s.record { house = ref "House", questions = s.list (ref "Question") },
  },
  ref = fun name => { check = shapes."%{name}".check, json."$ref" = "#/$defs/%{name}" },
in
{
  json_schema =
    shapes.ExportedHouse.json
    & { "$defs" = shapes |> std.record.remove "ExportedHouse" |> std.record.map (fun _name shape => shape.json) },
  Question | not_exported = shapes.Question.check,
  House | not_exported = std.contract.Sequence [shapes.House.check, import "rules.ncl"],
}
