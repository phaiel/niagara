// Room heat: the house in the shape HeatFlow solves, and the two conditions the app asks about.
//   coldestDay(phase)  every heated room at the indoor design temperature, at the outdoor design temperature
//   heatNow()          every sensor's place held at its reading, at today's outdoor temperature
// Each gives a temperature for every interior square foot and the heat moving between rooms, emitters and outdoors.
const LOSS_PARTS = {
  walls: 'Walls',
  windows: 'Windows and doors',
  air: 'Air leakage',
  ceiling: 'Ceiling',
  floor: 'Floor',
};
const HEAT_CACHE = 6; // houses kept factored: both phases with a few what-ifs each
const heatNetworks = new Map();

// Every piece of outer wall, window and door, with the room behind it.
function envelopeParts(phase, choice = houseChoice) {
  const ph = hHouse()?.phases[phase];
  if (!ph?.wall_strips) return [];
  const out = [];
  for (const [level, side, plane, u, key, area, boundary, room] of ph.wall_strips) {
    if (!room) continue;
    const els = houseElements(key, phase),
      el = els.find(e => e.boundary === boundary) || els[0],
      v = el && pickValue(el, choice);
    if (v?.u == null) continue;
    out.push({room, level, side, plane, u0: u, u1: u + 1, key, area, ua: area * v.u, boundary, part: 'walls'});
  }
  for (const o of ph.openings) {
    if (!o.room || o.kind === 'passage') continue;
    const key = (o.kind === 'window' ? 'window:' : 'door:') + o.name,
      el = houseElements(key, phase)[0],
      v = el && pickValue(el, choice),
      half = o.width_m / FT_M / 2;
    if (!v) continue;
    const at = {
      room: o.room,
      level: o.level,
      side: o.side,
      plane: o.plane_ft,
      u0: o.u_mid_ft - half,
      u1: o.u_mid_ft + half,
    };
    out.push({...at, key, area: o.area_ft2, ua: v.ua, boundary: el.boundary, part: 'windows'});
  }
  return out;
}

// What a room loses over its whole area, not at one wall. An unheated sunroom has its own roof, floor and leakage.
function spreadLosses(room, phase, sunroom) {
  const buffer = Object.fromEntries(
    [
      ['ceiling', 'sunroom_roof'],
      ['floor', 'sunroom_floor'],
      ['air', 'sunroom_air_leakage'],
    ].map(([part, key]) => [part, houseElements(key, phase)[0]]),
  );
  if (room.id === sunroom)
    return Object.fromEntries(Object.entries(buffer).map(([part, el]) => [part, el ? pickValue(el).ua : 0]));
  const load = roomLoad(room, phase);
  return load ? {air: load.air, ceiling: load.ceiling} : {};
}
// The room most of the sunroom's own walls belong to; null once it is heated like any other.
function sunroomId(parts) {
  const area = {};
  for (const p of parts) if (p.boundary === 'sunroom_outdoors') area[p.room] = (area[p.room] || 0) + p.area;
  return Object.keys(area).sort((a, b) => area[b] - area[a])[0] ?? null;
}

// What the learner has measured, over what the drawings say: once it publishes a room's heat loss from live readings,
// that room's walls, windows and leakage are scaled to it. A simulated learner never changes the real house.
function learnedScale(phase) {
  const rooms = phase === installedPhase() && houseData.rooms?.source === 'live' ? houseData.rooms.data.rooms : [];
  return Object.fromEntries(
    rooms
      .filter(x => x.published)
      .map(x => [roomOfZone(x.id, phase), x.ua.mean])
      .filter(([room]) => room)
      .map(([room, ua]) => [room.id, ua / roomLoad(room, phase).ua]),
  );
}

function heatNetwork(phase) {
  const ph = hHouse()?.phases[phase],
    L = lib();
  if (!ph?.heat_grid || !L?.heat_map || !houseCase(phase)) return null;
  const scale = learnedScale(phase),
    key = JSON.stringify([phase, scale, houseChoice, L.heat_map, L.loads, houseData.house.computed_at]);
  if (!heatNetworks.has(key)) {
    const parts = envelopeParts(phase),
      sunroom = sunroomId(parts),
      measured = (id, ua) => ua * (scale[id] ?? 1);
    if (heatNetworks.size >= HEAT_CACHE) heatNetworks.delete(heatNetworks.keys().next().value);
    heatNetworks.set(
      key,
      HeatFlow.network({
        grid: ph.heat_grid,
        settings: L.heat_map,
        rooms: phaseRooms(phase).map(r => ({
          id: r.id,
          stairs: r.stairs,
          height_ft: L.loads.ceiling_height_ft[String(r.level)],
          spread: Object.fromEntries(
            Object.entries(spreadLosses(r, phase, sunroom)).map(([part, ua]) => [part, measured(r.id, ua)]),
          ),
        })),
        losses: parts.map(p => ({
          ...p,
          ua: measured(p.room, p.ua),
          to: p.boundary === 'house_sunroom' ? sunroom : null,
        })),
      }),
    );
  }
  return heatNetworks.get(key);
}

// Where a room's emitters let their heat go. Radiators without a size share it by length.
function heatSource(room, phase, rads, meanF) {
  const radiant = roomRadiant(room, phase);
  if (radiant) return {panels: radiant.p.panels_ft || room.rects_ft};
  const outs = rads.map(x => radiatorOutput(x.unit.rating, meanF, hEnv().design.indoor_f)),
    sized = outs.every(v => v > 0);
  return {
    radiators: rads.map((x, i) => {
      const u = x.unit,
        across = u.wall === 'front' || u.wall === 'back',
        mid = across ? u.x_ft : u.d_ft,
        length = u.length_ft || RADIATOR_FT.length;
      return {side: u.wall, u0: mid - length / 2, u1: mid + length / 2, share: sized ? outs[i] : length};
    }),
  };
}

// ---- sensors ----
// Every temperature sensor with a place on the plan: thermostats and any added since. The place lives on the sensor's
// asset (meta.plan: floor, x_ft, d_ft), in the same feet as the 3D model.
const SENSOR_KINDS = ['thermostat', 'sensor'];
const NEAR_FT = 2; // a second sensor in a room corrects the area this far around it
function temperatureSensors() {
  const outdoors = model.signals.find(s => s.meta?.role === 'outdoor_temperature')?.asset_id;
  return model.assets
    .filter(a => SENSOR_KINDS.includes(a.kind) && a.id !== outdoors)
    .map(a => {
      const signalId = model.signals.find(s => s.asset_id === a.id && s.meta?.role === 'temperature')?.id,
        plan = a.meta?.plan?.floor ? a.meta.plan : null,
        z = model.zones.find(x => x.thermostat_id === a.id);
      return {
        asset: a,
        signalId,
        plan,
        zone: z || null,
        room: plan ? roomAt(plan)?.id : z ? roomOfZone(z.id)?.id : null,
      };
    });
}
function roomAt({floor, x_ft, d_ft}, phase = installedPhase()) {
  const inside = ([x0, d0, x1, d1]) => x_ft >= x0 && x_ft <= x1 && d_ft >= d0 && d_ft <= d1;
  return phaseRooms(phase).find(r => r.level === floor && r.rects_ft.map(normRect).some(inside)) || null;
}
const placeOf = s => (s?.plan ? {x: s.plan.x_ft, d: s.plan.d_ft} : null);

// Every heated room at the indoor design temperature, or at `temps` where its emitters cannot hold it. A thermostat
// with a place holds that place there, not the room's average.
function coldestDay(phase, temps = {}) {
  const net = heatNetwork(phase);
  if (!net) return null;
  const by = radiatorsByRoom(phase),
    mean = meanOf(supplies().radiators, false),
    d = hEnv().design,
    sensors = temperatureSensors(),
    targets = phaseRooms(phase)
      .filter(r => r.heated !== false && (roomRadiant(r, phase) || by.out[r.id]?.length))
      .map(r => {
        const thermostat = sensors.find(
          s => s.zone && s.zone.id === r.zone && s.plan && roomAt(s.plan, phase)?.id === r.id,
        );
        return {
          room: r.id,
          temp: temps[r.id] ?? d.indoor_f,
          source: heatSource(r, phase, by.out[r.id] || [], mean),
          at: r.id in temps ? null : placeOf(thermostat),
        };
      });
  return {net, ...net.steady(targets, d.outdoor_f)};
}

// Every reading, at its place. A room whose valve is open is heated at its emitters; otherwise what holds it up is the
// heat stored in the room. A further sensor in the room corrects the area around itself.
function heatNow() {
  const phase = installedPhase(),
    net = heatNetwork(phase),
    outdoor = outdoorNow();
  if (!net || outdoor == null) return null;
  const by = radiatorsByRoom(phase),
    targets = [],
    measured = new Map(),
    sensors = temperatureSensors().filter(s => s.room && val(s.signalId) != null);
  for (const s of sensors.sort((a, b) => !!b.zone - !!a.zone)) {
    const r = roomById(s.room, phase),
      first = !measured.has(r.id),
      now = r.zone ? roomNow(zone(r.zone)) : {},
      manifold = zone(r.zone)?.manifold_id,
      mean = circuitNow(model.circuits.find(c => c.asset_id === manifold) || {signals: {}}).mean,
      {x, d} = placeOf(s) || {};
    let source = null;
    if (!first) source = {panels: [[x - NEAR_FT, d - NEAR_FT, x + NEAR_FT, d + NEAR_FT]]};
    else if (now.valve === true)
      source = heatSource(r, phase, by.out[r.id] || [], mean ?? meanOf(supplies().radiators, false));
    if (first) measured.set(r.id, val(s.signalId));
    targets.push({room: r.id, temp: val(s.signalId), source, at: placeOf(s)});
  }
  return targets.length ? {net, measured, ...net.steady(targets, outdoor)} : null;
}
