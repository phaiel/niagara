'use strict';
// Plan: the house plan with one layer of the model on it, now or on the coldest day, and a panel with the results for the
// selected room or the whole house. The layers are in layers.js and the heat flow in lib/roomheat.js. The coldest-day
// check (roomCheck, radiatorOutput, radiantFlux) is app.js's; this view adds the temperature each room holds. Its tunables
// are [design.view] and [heat_map] in analytics/config/rooms_plan.toml.
const PLAN_UI = {gapPx: 6}; // px between a room and its hover card
let planPanelScroll = 0,
  planLast = null,
  planLayer = LAYERS[0].id,
  planWhen = 'now',
  planSolid = false;

const planPhase = () => curHouse().phase;
const planView = () => lib().design.view,
  layerNow = () => LAYERS.find(l => l.id === planLayer);
const planRange = () => lib().design.supply_range_f;
const planBtu = v => amount(v, 'BTU/h', null, true);
const planNeedText = n => (n == null ? NONE : n === Infinity ? '> ' + degrees(planRange()[1]) : degrees(n));

// ---- the numbers ----
// One room as Plan shows it: its state, the temperature it holds (shown as a whole degree; a short room never shows the
// indoor temperature) and the supply it needs (whole degree, rounded up; Infinity when no supply in range covers it). A room short of heat may still hold with help
// from its neighbours through an open door.
function planRoom(c, day) {
  const Tin = hEnv().design.indoor_f,
    sized = ['ok', 'tight', 'short'].includes(c.status),
    held =
      planPhase() === installedPhase() && !['unheated', 'none'].includes(c.status)
        ? Tin
        : !sized
          ? null
          : day.short.includes(c.room.id)
            ? day.means[c.room.id]
            : Tin,
    state = held == null ? c.status : Math.round(held) < Math.round(Tin) ? 'short' : 'holds';
  const shown = held == null ? null : held >= Tin ? Math.round(Tin) : Math.min(Math.ceil(Tin) - 1, Math.round(held));
  return {
    c,
    room: c.room,
    id: c.room.id,
    state,
    held,
    shown,
    need: c.minSupply == null ? null : c.minSupply === Infinity ? Infinity : Math.ceil(c.minSupply),
  };
}
// Today's house holds its thermostats on the coldest day; what the model answers is the heat that takes. Only a planned
// house, which nobody has lived in, is checked against what its emitters can give.
function planModel(phase = planPhase()) {
  const ck = phaseChecks(phase),
    day = coldestDay(phase, phase !== installedPhase()),
    rooms = ck.checks.map(c => planRoom(c, day)),
    heated = rooms.filter(r => r.state !== 'unheated'),
    by = s => heated.filter(r => r.state === s);
  return {
    phase,
    day,
    rooms,
    spare: ck.spare,
    heated,
    counts: {holds: by('holds'), short: by('short'), none: by('none'), unrated: by('unrated')},
    need: circuitNeeds(ck.checks),
  };
}
// Supplies move in config steps within the config range; Use rounds the lowest that works up to the next step.
// What it takes to cover a room at the design supply: the EDR still missing and one section size from config.
function planCover(r) {
  const c = r.c;
  if (!['short', 'none'].includes(r.state) || c.need == null) return null;
  const E = lib().emitters,
    V = planView().cover_with,
    t = E.types[V.type],
    Tin = hEnv().design.indoor_f;
  const mean = meanOf(supplies().radiators, false),
    perEdr = E.edr_btuh_per_ft2 * Math.max(0, (mean - Tin) / (E.edr_mean_water_f - E.edr_room_f)) ** t.exponent,
    missing = c.need - (c.have || 0);
  if (!(perEdr > 0)) return null;
  const edr = missing / perEdr,
    per = E.edr_per_section[t.table][V.count][V.height_in];
  return {edr, sections: Math.ceil(edr / per), count: V.count, height: V.height_in, table: t.table};
}

// ---- what each piece shows ----
function planSize(rating) {
  const t = lib().emitters.types[rating?.type],
    ref = radiatorRef(rating);
  if (!t || !ref) return null;
  const r = rating;
  if (t.basis === 'edr_table')
    return r.count + (t.table === 'column' ? '-column ' : '-tube ') + r.height_in + '″ × ' + r.sections;
  if (t.basis === 'edr') return t.label + ' · ' + fmt(+r.edr, 1) + ' ft²';
  if (t.basis === 'rated_w_dt50') return t.label + ' · ' + fmt(+r.watts_dt50, 0) + ' W';
  if (t.basis === 'per_ft_180') return t.label + ' · ' + fmt(+r.length_ft, 1) + ' ft';
  return t.label + ' · ' + amount(+r.btuh, 'BTU/h');
}
// A room in words: its name and what the layer says about it. The hover card and the plan's accessible names use it.
function planFacts(r, C) {
  const layer = layerNow(),
    t = layer.tile(r, C),
    water = layer.id === 'temperature' && C.when === 'coldest' && r.need != null;
  return [
    t.value ? [layer.name, t.value + (layer.unit === '°F' ? '' : ' ' + layer.unit)] : null,
    t.label ? ['', t.label] : null,
    water ? ['Needs', planNeedText(r.need) + ' water'] : null,
  ].filter(Boolean);
}
const planTitle = (r, C) => [roomName(r.room), ...planFacts(r, C).map(f => f.filter(Boolean).join(' '))].join(' · ');
const planCard = (r, C) =>
  '<b>' +
  esc(roomName(r.room)) +
  '</b>' +
  planFacts(r, C)
    .map(([k, v]) => '<span>' + esc(k) + ' <em>' + esc(v) + '</em></span>')
    .join('');

function planBar(C) {
  const layer = layerNow();
  return (
    '<div class="plan-bar">' +
    segment(
      LAYERS.map(l => [l.id, l.name]),
      planLayer,
      'plan-layer',
    ) +
    (layer.timed
      ? (curHouse().live && heatNow()
          ? segment(
              [
                ['now', 'Now'],
                ['coldest', 'Coldest day'],
              ],
              C.when,
              'plan-when',
            )
          : '<span>Coldest day</span>') +
        '<span class="plan-outside">' +
        esc(degrees(C.outdoor)) +
        ' outside</span>'
      : '') +
    (layer.solid
      ? '<span class="plan-end">' +
        segment(
          [
            ['plan', 'Plan'],
            ['solid', '3D'],
          ],
          planSolid ? 'solid' : 'plan',
          'plan-shape',
        ) +
        '</span>'
      : '') +
    '</div>'
  );
}
function planStage(M, C) {
  const layer = layerNow();
  if (layer.solid && planSolid) return solidStage();
  const sel = roomSel && M.rooms.some(r => r.id === roomSel) ? roomSel : null,
    byId = Object.fromEntries(M.rooms.map(r => [r.id, r])),
    part = f => f && (level => f(level, C));
  const hot = r =>
    layer.timed && (C.when === 'coldest' || (r.zone && roomNow(zone(r.zone)).valve === true)) ? 'hot' : 'cold';
  return (
    '<div class="plan-stage' +
    (sensorPlacing ? ' placing' : '') +
    '" data-phase="' +
    esc(M.phase) +
    '">' +
    FloorPlan.svg(M.phase, {
      tile: r =>
        r.attic
          ? {fill: 'none', inert: true}
          : {fill: 'none', ...layer.tile(byId[r.id], C), title: planTitle(byId[r.id], C)},
      renderUnder: part(layer.under),
      renderOver: part(layer.over),
      renderMarks: part(layer.marks),
      radiators: hot,
      selectedId: sel,
      placing: !!sensorPlacing,
      stack: FloorPlan.narrow(),
    }) +
    scaleHtml(layer.scale(C), layer) +
    '</div>'
  );
}
// ---- the side panel ----
// Two numbers head the panel. Now: the room and its setting. Coldest day: what it holds and the water it needs. A space
// with no sensor and no emitter has neither.
function planAnswer(r, C) {
  const cells = planCells(r, C);
  return cells && '<div class="plan-answer">' + cells + '</div>';
}
function planCells(r, C) {
  const cell = (k, v, note, cls = '') =>
      '<div><span>' +
      esc(k) +
      '</span><b class="' +
      esc(cls) +
      '">' +
      esc(v) +
      '</b>' +
      (note ? '<small>' + esc(note) + '</small>' : '') +
      '</div>',
    z = r.room.zone && zone(r.room.zone);
  if (C.when === 'now') {
    const measured = C.s.measured.has(r.id),
      sp = z ? val(zoneSignal(z, 'setpoint')) : null;
    return (
      (measured ? cell('Temperature', roomTemp(C.s.measured.get(r.id)), 'Measured') : '') +
      (sp == null ? '' : cell('Set', degrees(sp)))
    );
  }
  if (r.state === 'holds' || r.state === 'short')
    return (
      cell(r.state === 'short' ? 'Settles near' : 'Holds', degrees(r.shown), 'Calculated', r.state) +
      cell('Needs', planNeedText(r.need), 'water')
    );
  if (r.state === 'unrated') return cell('Holds', NONE, 'Set ' + degrees(hEnv().design.indoor_f)) + cell('Needs', NONE);
  return '';
}
function planRoomPanel(r, M, C) {
  const renovation = M.phase !== installedPhase();
  return (
    '<div class="plan-panel-head"><div><h2>' +
    esc(roomName(r.room)) +
    '</h2><span>' +
    esc(FLOOR_NAMES[r.room.level] || '') +
    '</span></div><button class="icon-btn" data-action="plan-close" aria-label="Close">' +
    icon('close') +
    '</button></div>' +
    planAnswer(r, C) +
    flowSection(r, C) +
    doorSection(r, C) +
    (r.room.heated === false ? '' : planEmitters(r, M) + planCoverSec(r)) +
    aboveSection(r) +
    sunSection(r, C) +
    rateSection(r, C) +
    (renovation && r.room.heated !== false ? planMoveHere(r, M) : '')
  );
}
function planEmitters(r, M) {
  const c = r.c,
    Tin = hEnv().design.indoor_f,
    tr = roomById(r.id, installedPhase()),
    em = roomEmitter(tr),
    editing = !!em && emitterDraft?.emitter === em.id && emitterDraft.room === r.id;
  const canEdit = !!em && (M.phase === installedPhase() || r.room.emitters === 'zone');
  let body = '';
  if (editing && emitterDraft.radiant) {
    const p = emitterRadiant(em);
    body =
      '<div class="plan-emit"><div class="plan-emit-head"><b>' +
      esc(p.label) +
      '</b></div><div class="rating-form">' +
      [
        ['cover_r', 'Cover R', p.cover_r],
        ['coverage', 'Heated share', p.coverage],
        ['max_floor_f', 'Surface limit, °F', p.max_floor_f],
      ]
        .map(
          ([f, l, v]) =>
            '<label class="house-field"><span>' +
            esc(l) +
            '</span><input type="number" step="any" min="0" data-radiant="' +
            esc(f) +
            '" value="' +
            esc(v) +
            '"></label>',
        )
        .join('') +
      '</div></div>';
  } else if (editing) {
    body =
      emitterDraft.units
        .map((u, i) => {
          const key = em.id + '#' + (u.id || i),
            away =
              M.phase !== installedPhase() && renoMoves[key] && renoMoves[key] !== r.id
                ? roomById(renoMoves[key], M.phase)
                : null;
          return (
            '<div class="plan-emit editing"><div class="plan-emit-head"><b>Radiator ' +
            (i + 1) +
            '</b>' +
            (away ? '<small class="plan-whatif">' + esc(roomName(away)) + ' · What-if</small>' : '') +
            '<span class="plan-emit-tools"><button class="icon-btn" data-action="unit-place:' +
            i +
            '" title="Place" aria-label="Place radiator ' +
            (i + 1) +
            ' on the plan">' +
            icon('fit') +
            '</button><button class="icon-btn" data-action="unit-remove:' +
            i +
            '" title="Remove" aria-label="Remove radiator ' +
            (i + 1) +
            '">' +
            icon('close') +
            '</button></span></div>' +
            ratingForm(u, i) +
            '</div>'
          );
        })
        .join('') +
      '<button class="btn plan-add' +
      (placing === true ? ' active' : '') +
      '" data-action="unit-add">' +
      icon('plus') +
      (placing === true ? 'Placing' : 'Add radiator') +
      '</button>';
  } else if (c.radiant) {
    const p = c.radiant.p;
    body =
      '<div class="plan-emit"><div class="plan-emit-head"><b>' +
      esc(p.label) +
      '</b>' +
      (c.radiant.planned ? '<small class="quiet">Planned</small>' : '') +
      '</div>' +
      row('Heated area', esc(fmt(c.warm, 0)) + ' ft²') +
      row('Output', esc(planBtu(c.have)) + ' <small>Btu/h</small>') +
      (c.floorF != null
        ? row('Floor surface', esc(degrees(c.floorF)) + ' <small>limit ' + esc(degrees(p.max_floor_f)) + '</small>')
        : '') +
      '</div>';
  } else
    body =
      c.rads
        .map((x, i) => {
          const size = planSize(x.unit.rating),
            out = c.outs[i],
            old = oldRuleOutput(x.unit.rating, c.mean, Tin),
            from = x.moved ? (x.home ? roomName(x.home) : zone(x.zone.id)?.name || '') : '';
          return (
            '<div class="plan-emit' +
            (x.moved ? ' moved' : '') +
            '"><div class="plan-emit-head"><b>' +
            esc(x.unit.name || 'Radiator ' + (x.index + 1)) +
            '</b>' +
            (x.moved
              ? '<small class="plan-whatif">' +
                esc(from) +
                ' · What-if</small><button class="icon-btn" data-action="plan-unmove" data-key="' +
                esc(x.key) +
                '" title="Return" aria-label="Return radiator to ' +
                esc(from) +
                '">' +
                icon('close') +
                '</button>'
              : '<small class="quiet">' + esc(wallName(x.unit.wall)) + '</small>') +
            '</div>' +
            row(size ? esc(size) : NONE, out == null ? NONE : esc(planBtu(out)) + ' <small>Btu/h</small>') +
            (old != null ? row('Old rule', esc(planBtu(old)), 'old') : '') +
            '</div>'
          );
        })
        .join('') || '<div class="plan-empty">None</div>';
  const token =
    editing && mode === 'local' && live?.backend === 'timescaledb'
      ? '<label class="house-field"><span>Local admin token</span><input type="password" id="roomToken" autocomplete="off"></label>'
      : '';
  const tools = editing
    ? '<div class="plan-actions">' +
      token +
      '<button class="btn" data-action="emit-cancel">Discard</button><button class="btn primary" data-action="emit-save">' +
      icon('check') +
      'Save sizes</button></div>'
    : canEdit && !emitterDraft
      ? '<div class="plan-actions"><button class="btn" data-action="emit-edit:' +
        esc(r.id) +
        '">' +
        icon('edit') +
        (emitterRadiant(em) ? 'Edit floor' : 'Edit sizes') +
        '</button></div>'
      : '';
  return (
    '<section class="plan-sec"><h3>' +
    (c.radiant || (editing && emitterDraft.radiant) ? 'Floor' : 'Radiators') +
    '</h3>' +
    body +
    tools +
    '</section>'
  );
}
function planCoverSec(r) {
  const x = planCover(r);
  if (!x) return '';
  const kind = x.table === 'column' ? '-column ' : '-tube ';
  return (
    '<section class="plan-sec"><h3>To cover it</h3><div class="plan-cover"><b>+' +
    esc(fmt(Math.ceil(x.edr), 0)) +
    ' ft² EDR</b><span>≈ ' +
    esc(x.count) +
    kind +
    esc(x.height) +
    '″ × ' +
    esc(x.sections) +
    '</span></div></section>'
  );
}
function planMoveHere(r, M) {
  const others = M.rooms
    .filter(o => o.id !== r.id)
    .flatMap(o => o.c.rads.map(x => ({x, label: roomName(o.room) + ' · ' + (x.index + 1)})))
    .concat(M.spare.map(x => ({x, label: 'Spare · ' + (zone(x.zone.id)?.name || x.zone.id) + ' ' + (x.index + 1)})));
  const moves = Object.keys(renoMoves).length;
  return (
    '<section class="plan-sec"><h3>Move a radiator here <small class="plan-whatif">What-if</small></h3>' +
    (others.length
      ? '<label class="house-field"><select data-plan-move-here="' +
        esc(r.id) +
        '" aria-label="Move a radiator here"><option value="">Radiator</option>' +
        others.map(o => '<option value="' + esc(o.x.key) + '">' + esc(o.label) + '</option>').join('') +
        '</select></label>'
      : '<div class="plan-empty">None</div>') +
    (moves
      ? '<div class="plan-actions"><button class="btn" data-action="house-moves-reset">Reset moves <small>' +
        moves +
        '</small></button></div>'
      : '') +
    '</section>'
  );
}
// Nothing selected: the house. Every room by the layer on show, then what belongs to no one room. A planned house adds its
// spare radiators and the What-if moves.
function planHousePanel(M, C) {
  const layer = layerNow(),
    renderExtra = {
      temperature: () => (M.phase === installedPhase() ? sensorsSection() : ''),
      loss: () => lossGroups(C) + whatIfSection(C) + learnedSection() + sourceSection(),
      supply: () => '',
      sun: () => facadeSection(C) + sourceSection(),
    }[layer.id];
  const reno = M.phase !== installedPhase(),
    moves = Object.keys(renoMoves).length;
  const spare =
    reno && M.spare.length
      ? '<section class="plan-sec"><h3>Spare <small class="plan-whatif">What-if</small></h3>' +
        M.spare
          .map(
            x =>
              '<label class="house-field"><span>' +
              esc(zone(x.zone.id)?.name || x.zone.id) +
              ' · ' +
              esc(x.index + 1) +
              '</span><select data-move="' +
              esc(x.key) +
              '"><option value="">Not used</option>' +
              phaseRooms(M.phase)
                .filter(r => r.heated !== false)
                .map(r => '<option value="' + esc(r.id) + '">' + esc(roomName(r)) + '</option>')
                .join('') +
              '</select></label>',
          )
          .join('') +
        '</section>'
      : '';
  const reset =
    reno && moves
      ? '<section class="plan-sec"><div class="plan-actions"><button class="btn" data-action="house-moves-reset">Reset moves <small>' +
        moves +
        '</small></button></div></section>'
      : '';
  return (
    '<div class="plan-panel-head"><div><h2>House</h2></div></div>' +
    roomsSection(M, C, layer) +
    renderExtra() +
    spare +
    reset
  );
}

// ---- page ----
function planSelect(id) {
  roomSel = id || null;
  planPanelScroll = 0;
  if (selected?.startsWith('el:')) selected = null;
  render();
}
function planNotReady() {
  return (
    '<section class="plan-mode plan-wait"><div class="plan-main"><div class="plan-bar"><h1>Plan</h1><span class="plan-loading">' +
    houseStatus() +
    '</span></div></div></section>'
  );
}
// The address is #plan/<layer>/<room>; either part may be left out.
VIEWS.plan = {
  snapshots: ['house', 'envelope'],
  render() {
    if (!needHouse()) return planNotReady();
    const M = planModel(),
      C = conditions(planWhen, M.phase, M);
    planLast = {M, C};
    housePhase = M.phase;
    houseLayer = layerNow().solid || 'loss';
    const sel = roomSel && M.rooms.find(r => r.id === roomSel),
      surface = selected?.startsWith('el:') && planSolid && layerNow().solid ? selected.slice(3) : null;
    setRoute([planLayer === LAYERS[0].id ? '' : planLayer, sel ? roomSel : ''].filter(Boolean).join('/'));
    return (
      '<section class="plan-mode"><div class="plan-main">' +
      planBar(C) +
      planStage(M, C) +
      '<div class="plan-hover" hidden></div></div><aside class="plan-panel" aria-label="Selection">' +
      (surface ? surfacePanel(surface, C) : sel ? planRoomPanel(sel, M, C) : planHousePanel(M, C)) +
      '</aside></section>'
    );
  },
  after() {
    $('.app')?.classList.remove('inspecting');
    const p = $('.plan-panel');
    if (p) {
      p.scrollTop = planPanelScroll;
      p.addEventListener(
        'scroll',
        () => {
          planPanelScroll = p.scrollTop;
        },
        {passive: true},
      );
    }
    if ($('#houseCanvas'))
      mountHouse().then(() => {
        const h = $('#houseCanvas');
        if (h && H3 && page === 'plan') H3.attach(h);
      });
  },
  route(rest) {
    const parts = String(rest || '')
        .split('/')
        .filter(Boolean),
      layer = LAYERS.find(l => l.id === parts[0]);
    planLayer = (layer || LAYERS[0]).id;
    const id = layer ? parts[1] : parts[0];
    if (id) roomSel = id;
  },
  drawer(over, app) {
    over.innerHTML = '';
    app?.classList.remove('inspecting');
    const p = $('.plan-panel');
    if (p && planLast && planSolid)
      p.innerHTML = selected?.startsWith('el:')
        ? surfacePanel(selected.slice(3), planLast.C)
        : planHousePanel(planLast.M, planLast.C);
  },
  click(e) {
    const t = e.target;
    if (placing && emitterDraft && t.closest?.('svg.fp')) return false;
    if (sensorPlacing && t.closest?.('svg.fp')) {
      const q = FloorPlan.point(e);
      if (q) placeSensor(q);
      return true;
    }
    const door = t.closest?.('[data-door]');
    if (door) {
      const id = door.dataset.door,
        phase = planPhase();
      setDoor(phase, id, !closedIn(phase).includes(id));
      render();
      return true;
    }
    const room = t.closest?.('[data-plan-room]') || t.closest?.('.plan-stage [data-room]');
    if (room) {
      planSelect(room.dataset.planRoom || room.dataset.room);
      return true;
    }
    if (t.closest?.('.plan-stage') && !t.closest('button,input,select,a,label')) {
      if (roomSel) planSelect(null);
      return true;
    }
    return false;
  },
  actions: {
    'plan-layer'(v) {
      planLayer = v;
      selected = null;
      render();
      if (planSolid) H3?.view(v === 'sun' ? 'sun' : 'iso');
    },
    'plan-when'(v) {
      planWhen = v;
      render();
    },
    'plan-shape'(v) {
      planSolid = v === 'solid';
      selected = null;
      render();
    },
    'plan-surface-close'() {
      selected = null;
      render();
    },
    'sensor-place'(v) {
      sensorPlacing = sensorPlacing === v ? null : v;
      render();
    },
    'plan-close'() {
      planSelect(null);
    },
    'plan-unmove'(v, e, b) {
      setMove(b.dataset.key, '');
      render();
    },
  },
  change(e) {
    const t = e.target;
    if (t.dataset?.sensorReading) {
      const v = t.value === '' ? NaN : Number(t.value);
      if (Number.isFinite(v)) mock[t.dataset.sensorReading] = v;
      render();
      return true;
    }

    if (t.dataset?.planMoveHere !== undefined) {
      const key = t.value,
        to = t.dataset.planMoveHere;
      if (key) {
        const x = radiatorsByRoom(planPhase());
        const home = [...Object.values(x.out).flat(), ...x.spare].find(y => y.key === key)?.home;
        setMove(key, home?.id === to ? '' : to);
      }
      render();
      return true;
    }
    return false;
  },
  keydown(e) {
    const t = e.target;
    if (e.key === 'Escape' && sensorPlacing) {
      sensorPlacing = null;
      render();
      return true;
    }
    if (e.key === 'Escape' && selected?.startsWith('el:') && !modalOpen) {
      selected = null;
      render();
      return true;
    }
    if (e.key === 'Escape' && !placing && !emitterDraft && !modalOpen) {
      if (roomSel) {
        planSelect(null);
        return true;
      }
      return false;
    }
    if ((e.key === 'Enter' || e.key === ' ') && t.matches?.('g[data-door]')) {
      e.preventDefault();
      const id = t.dataset.door,
        phase = planPhase();
      setDoor(phase, id, !closedIn(phase).includes(id));
      render();
      return true;
    }
    if ((e.key === 'Enter' || e.key === ' ') && t.matches?.('tr[data-plan-room]')) {
      e.preventDefault();
      planSelect(t.dataset.planRoom);
      return true;
    }
    return false;
  },
  hover(e, entering) {
    const card = $('.plan-hover');
    if (!card || !planLast) return;
    const el = e.target.closest?.('.plan-stage [data-room]');
    if (!entering) {
      if (el && !el.contains(e.relatedTarget)) card.hidden = true;
      return;
    }
    if (!el) return;
    const r = planLast.M.rooms.find(x => x.id === (el.dataset.room || el.dataset.planRoom));
    if (!r) {
      card.hidden = true;
      return;
    }
    card.innerHTML = planCard(r, planLast.C);
    card.hidden = false;
    const host = card.parentElement.getBoundingClientRect(),
      b = el.getBoundingClientRect(),
      cw = card.offsetWidth,
      ch = card.offsetHeight;
    let x = b.right - host.left + PLAN_UI.gapPx;
    if (x + cw > host.width) x = b.left - host.left - cw - PLAN_UI.gapPx;
    card.style.left = Math.max(0, x) + 'px';
    const sy = card.parentElement.scrollTop;
    card.style.top = sy + Math.max(0, Math.min(host.height - ch, b.top - host.top + b.height / 2 - ch / 2)) + 'px';
  },
};
