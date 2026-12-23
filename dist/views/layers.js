// Layers: what the model says about each room, drawn on the plan. Plan shows one at a time.
//
// A layer is one row of LAYERS: its name, its unit, whether it changes between now and the coldest day, whether the 3D
// house can show it, a tile for each room, what is drawn under and over the walls, and the scale. Plan asks for these
// and knows nothing else about a layer, so a new one is a new row.
const LAYERS = [
  {
    id: 'temperature',
    name: 'Temperature',
    unit: '°F',
    timed: true,
    tile: temperatureTile,
    under: heatImage,
    marks: sensorMarks,
    scale: temperatureScale,
  },
  {
    id: 'loss',
    name: 'Heat loss',
    unit: 'Btu/h',
    timed: true,
    solid: 'loss',
    tile: lossTile,
    over: lossWalls,
    scale: () => rampScale('loss', LOSS_MAX, 'Btu/h·ft²'),
  },
  {id: 'supply', name: 'Heat supply', unit: 'Btu/h', timed: true, tile: supplyTile, scale: () => null},
  {
    id: 'sun',
    name: 'Sun',
    unit: 'kWh · January',
    solid: 'sun',
    tile: sunTile,
    over: sunWindows,
    scale: () => rampScale('sun', sunScaleMax(), 'kWh/ft²'),
  },
];
const ROOM_TINT = 0.4; // a room's fill stops this far up the ramp, so the text on it stays readable

// ---- the conditions ----
// The house now or on the coldest day, as every layer reads it: temperatures, heat and flows by room.
function conditions(when, phase, M) {
  const now = when === 'now' && curHouse().live ? heatNow() : null,
    s = now || coldestDay(phase, M.held),
    flows = s ? s.net.flows(s) : {};
  return {when: now ? 'now' : 'coldest', phase, s, flows, M, outdoor: s?.outdoor ?? null, target: targetTemp(now)};
}
// The middle of the temperature scale: what the thermostats ask for.
function targetTemp(now) {
  const set = now ? model.zones.map(z => val(zoneSignal(z, 'setpoint'))).filter(v => v != null) : [];
  return set.length ? Math.round(set.reduce((a, b) => a + b, 0) / set.length) : hEnv().design.indoor_f;
}
const outOf = f => Object.values(f?.out || {}).reduce((a, b) => a + b, 0);

// ---- temperature ----
// A number is a reading, or on the coldest day a calculation from a room's own emitters. A space with neither has only
// its color: the model says roughly how warm it is, not to the degree.
function temperatureTile(r, C) {
  if (C.when === 'now') {
    if (!C.s.measured.has(r.id)) return {value: '', label: ''};
    const z = r.room.zone && zone(r.room.zone),
      sp = z ? val(zoneSignal(z, 'setpoint')) : null;
    return {value: roomTemp(C.s.measured.get(r.id)), label: sp == null ? '' : 'Set ' + degrees(sp)};
  }
  if (r.state === 'holds') return {value: degrees(r.shown), label: ''};
  if (r.state === 'short')
    return {value: degrees(r.shown), mark: offset(r.shown - Math.round(hEnv().design.indoor_f)), label: ''};
  // No size on record: the thermostat's setting is all that is known.
  if (r.state === 'unrated') return {value: '', label: 'Set ' + degrees(hEnv().design.indoor_f)};
  return {value: '', label: ''};
}
const TEMPERATURE_STOPS = ['--cool-tint-2', '--cool-tint', '--paper', '--heat-tint', '--heat-tint-2'];
const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
function temperatureColor(v, C) {
  const stops = TEMPERATURE_STOPS.map(themeColor).map(hexRgb),
    x = Math.max(0, Math.min(1, (v - C.target) / lib().heat_map.span_f / 2 + 0.5)) * (stops.length - 1),
    i = Math.min(stops.length - 2, Math.floor(x));
  return stops[i].map((a, k) => Math.round(a + (stops[i + 1][k] - a) * (x - i)));
}
function heatImage(level, C) {
  if (!C.s) return '';
  const im = C.s.net.image(C.s.field, level, v => temperatureColor(v, C));
  return `<image class="fp-field" href="${esc(im.href)}" x="${esc(im.x)}" y="${esc(PLAN.top - im.d - im.depth)}" width="${esc(im.width)}" height="${esc(im.depth)}" preserveAspectRatio="none"/>`;
}
function temperatureScale(C) {
  const span = lib().heat_map.span_f;
  return {
    background: TEMPERATURE_STOPS.map(t => `var(${t})`).join(','),
    ticks: [C.target - span, C.target, C.target + span].map(degrees),
    unit: '',
  };
}
// Sensors at their places: a ring, filled when it reports.
function sensorMarks(level, C) {
  if (C.phase !== installedPhase()) return '';
  return temperatureSensors()
    .filter(s => s.plan && String(s.plan.floor) === level)
    .map(
      s =>
        `<g class="fp-sensor${val(s.signalId) == null ? '' : ' on'}" transform="translate(${esc(s.plan.x_ft)} ${esc(PLAN.top - s.plan.d_ft)})"><title>${esc(s.asset.name)}</title><circle r="0.42"/></g>`,
    )
    .join('');
}

// ---- heat loss ----
const CORNER_FT2 = 1; // strips smaller than this are the returns at corners and windows
const PLANE_STEP_FT = 0.5; // strips are placed to the nearest half foot
const roomArea = r => rectArea(r.rects_ft);
function lossTile(r, C) {
  const q = outOf(C.flows[r.id]);
  return {
    value: planBtu(q),
    label: '',
    quiet: r.room.heated === false,
    color: ramp('loss', Math.min(ROOM_TINT, (q / roomArea(r.room) / LOSS_MAX) * ROOM_TINT * 2)),
  };
}
const wallMark = (p, color) => {
  const [x0, d0, x1, d1] = normRect(FloorPlan.wallBox(p.side, p.plane, p.u0, p.u1));
  return `<rect class="fp-flux" style="fill:${esc(color)}" x="${esc(x0.toFixed(2))}" y="${esc((PLAN.top - d1).toFixed(2))}" width="${esc((x1 - x0).toFixed(2))}" height="${esc((d1 - d0).toFixed(2))}"/>`;
};
// Each wall and window by the heat it lets through per square foot. A chosen group stands out; the rest go gray.
// Strips side by side with one color are drawn as one, on the wall's true face.
function lossWalls(level, C) {
  if (!C.s) return '';
  const faces = hHouse().phases[C.phase].openings.filter(o => String(o.level) === level),
    away = (o, p) => Math.abs(o.plane_ft - p.plane),
    face = p => {
      const o = faces.filter(o => o.side === p.side).sort((a, b) => away(a, p) - away(b, p))[0];
      return o && away(o, p) <= PLANE_STEP_FT ? o.plane_ft : p.plane;
    },
    runs = [];
  for (const p of envelopeParts(C.phase)) {
    if (String(p.level) !== level || p.area < CORNER_FT2) continue;
    const dT = C.s.means[p.room] - C.outdoor,
      off = houseGroup && keyGroup(p.key) !== houseGroup,
      color = off ? 'var(--fill-strong)' : ramp('loss', ((p.ua / p.area) * dT) / LOSS_MAX),
      plane = face(p),
      last = runs.at(-1);
    if (
      last &&
      p.part === 'walls' &&
      last.side === p.side &&
      last.plane === plane &&
      last.color === color &&
      last.u1 === p.u0
    )
      last.u1 = p.u1;
    else runs.push({side: p.side, plane, u0: p.u0, u1: p.u1, color, window: p.part === 'windows'});
  }
  return runs
    .sort((x, y) => x.window - y.window)
    .map(p => wallMark(p, p.color))
    .join('');
}

// ---- heat supply ----
// Now: the meter's heat, shared among the open rooms. On the coldest day: what each room's emitters must give, and what
// they can when every one has a size.
function supplyTile(r, C) {
  if (C.when === 'now') {
    const z = r.room.zone && zone(r.room.zone);
    if (!z) return {value: '', label: '', quiet: true};
    const q = heatSplit()[z.id]?.btuh;
    return {value: planBtu(q), label: '', glyph: q > 0 ? 'heat' : null};
  }
  if (!r.c.rads.length && !r.c.radiant) return {value: '', label: '', quiet: true};
  const short = r.c.rated && r.c.have < r.c.need;
  return {
    value: planBtu(r.c.need),
    label: r.c.rated ? 'Has ' + planBtu(r.c.have) : '',
    fill: short ? 'below1' : 'none',
  };
}

// ---- sun ----
const roomWindows = (room, phase) => {
  const w = solarWindows(phase);
  return hHouse()
    .phases[phase].openings.filter(o => o.kind === 'window' && o.room === room.id && w[o.name])
    .map(o => ({o, sun: w[o.name]}));
};
const roomSun = (room, phase) => roomWindows(room, phase).reduce((a, x) => a + x.sun.kwh.with_neighbours, 0);
function sunTile(r, C) {
  const kwh = hSolar() ? roomSun(r.room, C.phase) : null;
  return {
    value: kwh > 0 ? fmt(kwh, 0) : '',
    label: '',
    color: kwh > 0 ? ramp('sun', Math.min(ROOM_TINT, (kwh / roomArea(r.room)) * ROOM_TINT)) : null,
  };
}
function sunWindows(level, C) {
  const w = solarWindows(C.phase);
  return envelopeParts(C.phase)
    .filter(p => String(p.level) === level && p.key.startsWith('window:'))
    .map(p => {
      const x = w[p.key.slice('window:'.length)];
      return x ? wallMark(p, ramp('sun', x.kwh.with_neighbours / x.glass_ft2 / sunScaleMax())) : '';
    })
    .join('');
}
const rampScale = (id, max, unit) => ({
  background: HOUSE_RAMP[id].join(','),
  ticks: ['0', fmt(max / 2, 0), fmt(max, 0) + '+'],
  unit,
});

function scaleHtml(scale, layer) {
  if (!scale) return `<div class="plan-scale"><small>${esc(layer.unit)}</small></div>`;
  return `<div class="plan-scale"><i style="background:linear-gradient(90deg,${esc(scale.background)})"></i><div>${scale.ticks.map(t => `<span>${esc(t)}</span>`).join('')}</div>${scale.unit ? `<small>${esc(scale.unit)}</small>` : ''}</div>`;
}

// ---- a room's results, in the side panel ----
const FLOW_MIN_SHARE = 0.02; // smaller flows between rooms are added up as one line
// Where the room's heat comes from and where it goes. The two sides are equal.
function flowSection(r, C) {
  const f = C.flows[r.id];
  if (!f) return '';
  const names = Object.fromEntries(phaseRooms(C.phase).map(x => [x.id, roomName(x)])),
    heat = C.s.heat[r.id] || 0,
    open = r.room.zone ? roomNow(zone(r.room.zone)).valve === true : false,
    emitters = r.c.radiant ? 'Floor' : 'Radiators',
    source = C.when === 'coldest' || open ? emitters : 'Stored in the room',
    rooms = Object.entries(f.to).map(([id, q]) => [names[id], -q, 'room']),
    small = (outOf(f) + Math.abs(heat)) * FLOW_MIN_SHARE,
    rest = [1, -1].map(sign => [
      'Other rooms',
      rooms.filter(x => Math.abs(x[1]) < small && x[1] * sign > 0).reduce((a, x) => a + x[1], 0),
      'room',
    ]),
    items = [
      [source, heat, 'heat'],
      ...Object.entries(f.out).map(([k, q]) => [LOSS_PARTS[k], -q, k]),
      ...rooms.filter(x => Math.abs(x[1]) >= small),
      ...rest,
    ].filter(x => roundTo(x[1], 10) !== 0),
    side = (title, list) => {
      const total = list.reduce((a, x) => a + Math.abs(x[1]), 0),
        max = Math.max(...list.map(x => Math.abs(x[1])));
      return list.length
        ? `<div class="plan-flow-head"><b>${esc(title)}</b><b>${esc(planBtu(total))}</b></div>` +
            list
              .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
              .map(
                ([name, q, part]) =>
                  `<div class="plan-flow ${esc(part)}"><span>${esc(name)}</span><i style="width:${esc(((Math.abs(q) / max) * 100).toFixed(1))}%"></i><b>${esc(planBtu(Math.abs(q)))}</b></div>`,
              )
              .join('')
        : '';
    };
  return `<section class="plan-sec"><h3>Heat flow <small>Btu/h</small></h3>${side(
    'In',
    items.filter(x => x[1] > 0),
  )}${side(
    'Out',
    items.filter(x => x[1] < 0),
  )}</section>`;
}
function sunSection(r, C) {
  if (!hSolar()) return '';
  const list = roomWindows(r.room, C.phase);
  if (!list.length) return '';
  const sides = Object.keys(hHouse().facades).map(side => [side, list.filter(x => x.o.side === side)]);
  const line = ([side, here]) =>
    row(
      `${here.length > 1 ? 'Windows' : 'Window'} · ${esc(compass(hHouse().facades[side].faces_deg))}`,
      esc(
        fmt(
          here.reduce((a, x) => a + x.sun.kwh.with_neighbours, 0),
          0,
        ),
      ),
    );
  return `<section class="plan-sec"><h3>Sun <small>January, kWh</small></h3>${sides
    .filter(([, here]) => here.length)
    .map(line)
    .join('')}</section>`;
}
// How fast the room loses heat: from the model, and from the learner once it has watched the room.
function rateSection(r, C) {
  const load = r.c.load,
    learned = C.phase === installedPhase() && r.room.zone ? learnedRoom(r.room.zone) : null;
  if (!load) return '';
  const sim =
    learned && houseData.rooms.source === 'simulation' ? ' <small class="plan-whatif">Simulated house</small>' : '';
  return `<section class="plan-sec"><h3>Heat loss rate <small>Btu/h·°F</small></h3>${row('Modeled', esc(fmt(load.ua, 0)))}${learned ? row('Learned' + sim, `${esc(fmt(learned.ua.mean, 0))} <small>${esc(fmt(learned.ua.lo, 0))} to ${esc(fmt(learned.ua.hi, 0))}</small>`) : ''}</section>`;
}

// ---- the house's results, in the side panel ----
// Every space on the plan with its value in the layer on show, largest first; temperatures go by floor.
function roomsSection(M, C, layer) {
  const value = {
    loss: r => outOf(C.flows[r.id]),
    supply: r =>
      C.when === 'now'
        ? r.room.zone
          ? (heatSplit()[r.room.zone]?.btuh ?? null)
          : null
        : r.c.rads.length || r.c.radiant
          ? r.c.need
          : null,
    sun: r => (hSolar() ? roomSun(r.room, C.phase) : null),
  }[layer.id];
  const line = (r, text) =>
    `<button class="row" data-plan-room="${esc(r.id)}"><span>${esc(roomName(r.room))}</span><b>${text}</b></button>`;
  if (!value)
    return Object.entries(FLOOR_NAMES)
      .map(
        ([level, name]) =>
          `<section class="plan-sec"><h3>${esc(name)}</h3>${M.rooms
            .filter(r => String(r.room.level) === level)
            .map(r => {
              const t = layer.tile(r, C);
              const T = C.s?.means[r.id];
              if (!t.value && !t.label)
                return line(
                  r,
                  T == null
                    ? NONE
                    : `<i class="swatch heat" style="background:rgb(${esc(temperatureColor(T, C).join(' '))})"></i>`,
                );
              return line(r, esc(t.value || t.label) + (t.mark ? ` <small>${esc(t.mark)}</small>` : ''));
            })
            .join('')}</section>`,
      )
      .join('');
  const list = M.rooms
      .map(r => [r, value(r)])
      .filter(x => x[1] > 0)
      .sort((a, b) => b[1] - a[1]),
    text = v => (layer.id === 'sun' ? fmt(v, 0) : planBtu(v));
  return `<section class="plan-sec"><h3>Rooms</h3><div class="plan-load"><b>${esc(text(list.reduce((a, x) => a + x[1], 0)))}</b><small>${esc(layer.unit)}</small></div>${list.map(([r, v]) => line(r, esc(text(v)))).join('')}</section>`;
}

// The envelope by element, basement included. Choosing a group picks it out on the plan and the 3D house.
function lossGroups(C) {
  const e = hEnv(),
    c = houseCase(C.phase);
  if (!c) return '';
  const groups = Object.keys(e.groups).filter(g => c.groups[g] > 0.05),
    max = Math.max(1, ...groups.map(g => c.groups[g]));
  const line = g =>
    `<button class="plan-group${houseGroup === g ? ' active' : ''}" data-action="house-group:${esc(g)}" aria-pressed="${houseGroup === g}"><span>${esc(e.groups[g])}</span><i style="width:${esc(((c.groups[g] / max) * 100).toFixed(1))}%"></i><b>${esc(fmt(c.groups[g], 0))}</b></button>`;
  return `<section class="plan-sec"><h3>Walls, windows and basement <small>Btu/h·°F</small></h3><div class="plan-load"><b>${esc(fmt(c.total, 0))}</b></div>${groups.map(line).join('')}</section>`;
}
function whatIfSection(C) {
  const e = hEnv(),
    loads = lib().loads[C.phase],
    order = Object.keys(HOUSE_UNKNOWNS)
      .filter(k => k in e.unknowns)
      .concat(Object.keys(e.unknowns).filter(k => !(k in HOUSE_UNKNOWNS)));
  const option = (k, o) => {
    const x = houseCase(C.phase, {...houseChoice, [k]: o});
    return `<option value="${esc(o)}" ${houseChoice[k] === o ? 'selected' : ''}>${esc(unknownLabel(k, o))}${o === e.base[k] ? ' (assumed)' : ''} · ${esc(fmt(x?.total, 0))}</option>`;
  };
  return `<section class="plan-sec"><div class="plan-sec-head"><h3>What if</h3><button class="link-button" data-action="house-reset">Reset</button></div>${order.map(k => `<label class="house-field"><span>${esc(HOUSE_UNKNOWNS[k]?.[0] || kindLabel(k))}</span><select data-house-unknown="${esc(k)}">${e.unknowns[k].map(o => option(k, o)).join('')}</select></label>`).join('')}${row('Air changes', `${esc(fmt(loads.air_changes_per_hour, 2))} ACH`)}${row('Ceiling', `R-${esc(fmt(1 / loads.ceiling_u, 0))}`)}</section>`;
}
// What the learner has measured, and what it still needs.
function learnedSection() {
  const rooms = curHouse().live ? houseData?.rooms : null;
  if (!curHouse().live) return '';
  if (!rooms)
    return `<section class="plan-sec"><h3>Learned rooms</h3><div class="plan-empty">${mode === 'local' ? 'Not learned yet' : 'None in this mode'}</div></section>`;
  const need = x =>
    x.needs
      .map(n =>
        n.kind === 'single_zone_hours'
          ? n.need - n.have + ' h alone'
          : n.kind === 'nights'
            ? n.need - n.have + ' nights'
            : 'Interval',
      )
      .join(' · ');
  const line = x =>
    `<div class="learned-room"><span>${esc(x.name)}</span><b>${esc(fmt(x.ua.mean, 0))}</b><small>${esc(fmt(x.ua.lo, 0))}${NONE}${esc(fmt(x.ua.hi, 0))}</small><em class="${x.published ? 'ok' : ''}">${x.published ? 'Published' : esc(need(x))}</em></div>`;
  return `<section class="plan-sec"><h3>Learned rooms <small>Btu/h·°F</small>${rooms.source === 'simulation' ? ' <small class="plan-whatif">Simulated house</small>' : ''}</h3>${rooms.data.rooms.map(line).join('')}</section>`;
}
function facadeSection(C) {
  const s = hSolar();
  if (!s)
    return '<section class="plan-sec"><h3>Sun by facade</h3><div class="plan-empty">No solar snapshot</div></section>';
  const ph = s.phases[C.phase],
    facades = hHouse().facades,
    windows = Object.values(ph.windows).filter(x => x.boundary === 'outdoors' || x.boundary === 'basement'),
    sum = (side, kind) => windows.filter(x => x.side === side).reduce((a, x) => a + x.kwh[kind], 0),
    sides = Object.keys(facades).map(k => ({
      f: facades[k],
      open: sum(k, 'open_sky'),
      self: sum(k, 'self_shaded'),
      real: sum(k, 'with_neighbours'),
    })),
    max = Math.max(1, ...sides.map(x => x.open));
  const bar = (x, kind) => `<i class="${esc(kind)}" style="width:${esc((x[kind] / max) * 100)}%"></i>`;
  const line = x =>
    `<div class="sun-row"><span>${esc(x.f.label)} <small>${esc(amount(x.f.faces_deg, '°'))} ${esc(compass(x.f.faces_deg))}</small></span><div class="sun-bar">${bar(x, 'open')}${bar(x, 'self')}${bar(x, 'real')}</div><b>${esc(fmt(x.real, 0))}</b></div>`;
  return `<section class="plan-sec"><h3>Sun by facade <small>kWh</small></h3>${sides.map(line).join('')}<div class="sun-legend"><span><i class="real"></i>With neighbors</span><span><i class="self"></i>House shades itself</span><span><i class="open"></i>Open sky</span></div>${row('Largest hour', `${esc(planBtu(ph.peak_btuh))} <small>Btu/h</small>`)}</section>`;
}
function sourceSection() {
  const s = hSolar(),
    month = t => new Date(t).toLocaleString('en-US', {month: 'short', year: 'numeric', timeZone: 'UTC'});
  return `<section class="plan-sec">${row('Model', esc(new Date(houseData.envelope.computed_at).toLocaleDateString()))}${s ? row('Weather', esc(month(s.period.start))) : ''}</section>`;
}

// ---- the 3D house: the same heat loss and sun, on its own surfaces ----
const HOUSE_VIEWS = [
  ['iso', '3D'],
  ['front', 'Front'],
  ['left', 'South'],
  ['back', 'Back'],
  ['top', 'Top'],
];
const solidStage = () =>
  `<div class="plan-stage plan-solid"><div id="houseCanvas" class="house-canvas" aria-label="3D model of the house"></div><div class="house-views">${HOUSE_VIEWS.map(([v, t]) => `<button class="btn-ghost" data-action="house-view:${esc(v)}">${esc(t)}</button>`).join('')}</div><div class="house-compass" title="North"><i id="houseCompass"><b>N</b></i></div></div>`;
const BOUNDARY_NAMES = {house_sunroom: 'Toward the sunroom', sunroom_outdoors: 'Sunroom to outdoors'};
// One surface picked on the 3D house.
function surfacePanel(key, C) {
  const els = houseElements(key, C.phase),
    w = solarWindows(C.phase)[key.startsWith('window:') ? key.slice('window:'.length) : ''],
    side = hHouse()?.facades[key.split(':')[1]];
  const element = el => {
    const v = pickValue(el);
    return `<section class="plan-sec">${els.length > 1 ? `<h3>${esc(BOUNDARY_NAMES[el.boundary] || 'To outdoors')}</h3>` : ''}${v.area_ft2 != null ? row('Area', `${esc(fmt(v.area_ft2, 0))} ft²`) : ''}${v.u != null ? row('U-value', `${esc(fmt(v.u, 3))} <small>R-${esc(fmt(1 / v.u, 1))}</small>`) : ''}${row('UA', `${esc(fmt(v.ua, 1))} <small>Btu/h·°F</small>`)}${row('Coldest day', `${esc(planBtu(v.ua * designDelta()))} <small>Btu/h</small>`)}${el.depends.map(k => row(esc(HOUSE_UNKNOWNS[k]?.[0] || k), esc(unknownLabel(k, houseChoice[k])))).join('')}</section>`;
  };
  const sun = w
    ? `<section class="plan-sec"><h3>Sun <small>January, kWh</small></h3>${row('With neighbors', esc(fmt(w.kwh.with_neighbours, 1)))}${row('House shading only', esc(fmt(w.kwh.self_shaded, 1)))}${row('Open sky', esc(fmt(w.kwh.open_sky, 1)))}</section>`
    : '';
  const body = els.map(element).join('') + sun;
  return `<div class="plan-panel-head"><div><h2>${esc(elementLabel(key))}</h2><span>${side ? `Faces ${esc(amount(side.faces_deg, '°'))} ${esc(compass(side.faces_deg))}` : ''}</span></div><button class="icon-btn" data-action="plan-surface-close" aria-label="Close">${icon('close')}</button></div>${body || '<div class="plan-empty">No heat path</div>'}`;
}

// ---- sensors ----
const SENSOR_ROLE = 'temperature';
const canReadHere = () => mode === 'demo'; // a simulated house takes a typed reading; the real one only its sensors'
let sensorPlacing = null; // the asset being placed, or 'new'
function sensorsSection() {
  const list = temperatureSensors(),
    names = Object.fromEntries(phaseRooms(installedPhase()).map(r => [r.id, roomName(r)]));
  const line = s => {
    const id = s.asset.id,
      active = sensorPlacing === id;
    return `<div class="plan-sensor"><div><span>${esc(s.asset.name)}</span><small>${s.plan ? esc(names[s.room] || NONE) : 'Not placed'}</small></div>${canReadHere() && !s.zone && s.plan ? `<label><input type="number" step="0.1" data-sensor-reading="${esc(s.signalId)}" value="${esc(val(s.signalId))}" aria-label="${esc(s.asset.name)} reading"></label>` : `<b>${esc(roomTemp(val(s.signalId)))}</b>`}<button class="icon-btn${active ? ' active' : ''}" data-action="sensor-place:${esc(id)}" title="Place" aria-label="Place ${esc(s.asset.name)}" aria-pressed="${active}">${icon('fit')}</button></div>`;
  };
  return `<section class="plan-sec"><h3>Sensors</h3>${list.map(line).join('')}<button class="btn plan-add${sensorPlacing === 'new' ? ' active' : ''}" data-action="sensor-place:new">${icon('plus')}${sensorPlacing === 'new' ? 'Click the plan' : 'Add sensor'}</button></section>`;
}
// A click on the plan while placing: the sensor's place, saved on its asset. A new sensor also gets its signal.
async function placeSensor(q) {
  const place = {floor: q.level, x_ft: +q.x.toFixed(2), d_ft: +q.d.toFixed(2)},
    room = roomAt(place);
  if (!room) {
    toast('Click inside a room');
    return;
  }
  const guess = heatNow()?.net.read(heatNow().field, room.id, {x: place.x_ft, d: place.d_ft});
  try {
    if (sensorPlacing === 'new') {
      const taken = new Set(model.assets.map(a => a.id));
      let n = 1;
      while (taken.has('sensor_' + n)) n++;
      const id = 'sensor_' + n;
      await saveRecord('assets', null, {id, name: roomName(room) + ' sensor', kind: 'sensor', metadata: {plan: place}});
      await saveRecord('signals', null, {
        id: id + '.temperature',
        label: 'Temperature',
        asset_id: id,
        data_type: 'number',
        unit: '°F',
        source_id: 'mqtt',
        binding: {topic: `niagara/${id}/temperature`, encoding: 'scalar'},
        metadata: {role: SENSOR_ROLE},
      });
      // In Simulation it starts at the temperature the model gives that spot; typing another shows its effect.
      if (canReadHere() && guess != null) mock[id + '.temperature'] = Number(guess.toFixed(1));
    } else {
      const a = asset(sensorPlacing);
      await saveRecord('assets', a.id, {metadata: {...a.meta, plan: place}});
    }
    sensorPlacing = null;
  } catch (err) {
    toast('Save failed: ' + err.message);
  }
  render();
}
// Creates or changes one configuration record: on the server in Live mode, in this page only otherwise.
async function saveRecord(collection, id, body) {
  if (mode === 'local') {
    const token = $('#roomToken')?.value || roomToken;
    await getJSON('/api/' + collection + (id ? '/' + encodeURIComponent(id) : ''), {
      method: id ? 'PATCH' : 'POST',
      headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
      body: JSON.stringify(body),
    });
    defaultModel = await api.resources();
    model = structuredClone(defaultModel);
    rebuildStores();
    return;
  }
  const {metadata, ...fields} = body,
    old = model[collection].find(x => x.id === (id ?? body.id)) || {provisional: true, zone_id: null},
    typed = {...mock};
  const record = {...old, ...fields, meta: metadata},
    at = model[collection].indexOf(old);
  model[collection] = at < 0 ? [...model[collection], record] : model[collection].with(at, record);
  rebuildStores();
  mock = {...mock, ...typed};
}
