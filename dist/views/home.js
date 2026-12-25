'use strict';
// Home: Now mode, Level 1 of the app. Owner: the Home work. Spec: docs/design-reasoning.md, "Now mode: the components".
// Status readout top left, the house plan (or its list) as the main figure, one fixed side panel for the selection.
// The selection is roomSel (shared with Plan) and travels in the address as #home/<room id>. Every threshold comes from
// the `home` view in system.json. History: Live reads /api/observation_series; Simulation draws a simulated day here,
// in the page only and never stored; Recorded holds one poll and no history.
const Home = (() => {
  // Layout constants (px) and the shape of the simulated day. Neither is a threshold.
  const L = {
    chartW: 360,
    plotH: 118,
    axisH: 18,
    stripH: 30,
    stripGap: 10,
    padL: 34,
    padR: 8,
    padT: 8,
    sparkW: 200,
    sparkH: 36,
    points: 288,
    cardGap: 12,
  };
  const SIM = {
    stepMin: 5,
    periodMin: [150, 260],
    ampF: [0.3, 0.6],
    duty: 0.4,
    valveLagMin: 3,
    outdoorSwingF: 5,
    outdoorPeakHour: 15,
    edge: 0.001,
  };
  const KEYS = [
    'comfort_band_f',
    'tint_step2_f',
    'valve_proving_s',
    'stale_s',
    'recent_events',
    'sparkline_h',
    'chart_h',
    'trend_min',
    'eta_min_rate_f_per_h',
    'eta_max_h',
  ];
  const COLS = [
    ['name', 'Room'],
    ['T', 'Temp. °F', 'num'],
    ['sp', 'Set', 'num'],
    ['off', 'Offset', 'num'],
    ['call', 'Call'],
    ['valve', 'Valve'],
    ['since', 'Since'],
  ];
  let figure = 'plan',
    sort = {key: 'off', dir: 1},
    hoverId = null;
  const cache = {};
  const cfg = () => {
    const v = view('home');
    return KEYS.every(k => Number.isFinite(v[k])) ? v : null;
  };
  const r1 = x => roundTo(x, 0.1),
    r0 = x => roundTo(x, 1),
    roleSignal = role => model.signals.find(s => s.meta?.role === role)?.id ?? null;
  // System opens a device at #system/map/<asset id>.
  const systemHref = id => '#system/map/' + encodeURIComponent(id),
    burnerAsset = () => signal(roleSignal('burner_state'))?.asset_id;
  const faultHtml = f => statusHtml(f.status, f.label, f.since);
  // ---- rooms and their state ----
  // The rooms of today's plan; without a house snapshot, one per zone so the list and the panel still work.
  function rooms() {
    if (hHouse()?.phases) return phaseRooms(installedPhase());
    const lv = z => (/second/i.test(model.rooms?.find(r => r.id === z.room_id)?.floor || '') ? 2 : 1);
    return (model.zones || []).map(z => ({id: z.id, zone: z.id, name: z.name, level: lv(z), rects_ft: []}));
  }
  // How fresh one signal is: ok (with its age), stale, recorded (the one poll of Recorded mode) or none.
  function reading(id, c) {
    if (id == null) return {state: 'none'};
    if (mode === 'demo') return mock[id] != null ? {state: 'ok', age: 0} : {state: 'none'};
    if (mode === 'snapshot') return id in actual ? {state: 'recorded'} : {state: 'none'};
    const d = live?.values?.[id],
      t = d?.time ? Date.parse(d.time) : NaN;
    if (!Number.isFinite(t)) return {state: 'none'};
    const age = Math.max(0, (Date.now() - t) / 1000);
    return {state: age > c.stale_s || d.quality === 'stale' ? 'stale' : 'ok', age};
  }
  // When a zone signal took its current value: the start of its current run in the history, or its last transition event.
  function since(z, role, c) {
    const id = zoneSignal(z, role),
      v = val(id);
    if (v == null) return null;
    if (mode === 'demo') {
      const s = simSeries(z, c.chart_h);
      if (!s) return null;
      const a = s[role === 'call' ? 'call' : 'valve'];
      let i = a.length - 1;
      while (i > 0 && !!a[i - 1] === v) i--;
      return i > 0 ? s.t[i] : null;
    }
    if (mode === 'local') {
      const ts = (liveEvents || [])
        .filter(e => e.signal_id === id && e.kind === 'transition' && e.state === v)
        .map(e => Date.parse(e.time))
        .filter(Number.isFinite);
      return ts.length ? Math.max(...ts) : null;
    }
    return null;
  }
  function status(r, c) {
    const z = r.zone ? zone(r.zone) : null;
    if (!z) return {id: r.id, r, kind: 'unheated'};
    const n = roomNow(z),
      rd = reading(zoneSignal(z, 'temperature'), c);
    const s = {
      id: r.id,
      r,
      z,
      T: n.T,
      sp: n.setpoint,
      call: n.call,
      valve: n.valve,
      reading: rd,
      off: null,
      fault: null,
    };
    if (rd.state === 'stale') {
      s.kind = 'stale';
      s.fault = 'stale';
      s.T = null;
    } else if (n.T == null) s.kind = 'none';
    else {
      s.off = n.setpoint == null ? null : r1(r1(n.T) - r0(n.setpoint));
      s.kind = s.off == null ? 'ok' : s.off < -c.comfort_band_f ? 'below' : s.off > c.comfort_band_f ? 'above' : 'ok';
    }
    s.callSince = since(z, 'call', c);
    if (
      n.call === true &&
      n.valve === false &&
      s.callSince != null &&
      (Date.now() - s.callSince) / 1000 > c.valve_proving_s
    )
      s.fault = s.fault || 'valve';
    s.inRange = s.kind === 'ok' && !s.fault;
    return s;
  }
  const fillOf = (s, c) =>
    s.kind === 'unheated'
      ? 'blank'
      : s.kind === 'none' || s.kind === 'stale'
        ? 'hatch'
        : s.kind === 'below'
          ? -s.off >= c.tint_step2_f
            ? 'below2'
            : 'below1'
          : s.kind === 'above'
            ? s.off >= c.tint_step2_f
              ? 'above2'
              : 'above1'
            : 'none';
  function stateLabel(s) {
    if (s.kind === 'unheated') return '';
    if (s.fault === 'stale') return STATUSES.stale.word + ' · ' + span(s.reading.age);
    if (s.kind === 'none') return 'No reading';
    if (s.fault === 'valve') return 'Valve not open';
    if (s.sp == null) return '';
    return 'Set ' + degrees(s.sp);
  }
  // A space without a sensor shows its name; Plan's heat map gives its color.
  function tile(s, c) {
    if (!s || s.kind === 'unheated') return {fill: 'none', value: '', label: '', inert: true};
    const lab = stateLabel(s),
      value = s.T == null ? NONE : roomTemp(s.T),
      off = s.kind === 'below' || s.kind === 'above' ? offset(s.off) : null;
    return {
      fill: fillOf(s, c),
      value,
      label: lab,
      mark: off,
      fault: !!s.fault,
      level: s.fault === 'stale' ? 'warn' : 'fault',
      glyph: s.valve === true ? 'heat' : null,
      title: [roomName(s.r), s.T == null ? null : value, lab, s.valve === true ? 'Heating' : null]
        .filter(Boolean)
        .join(' · '),
    };
  }
  // A valve that should be open and is not is a fault; otherwise its own state.
  const valveHtml = s => (s.fault === 'valve' ? statusHtml('fault', 'Not open') : stateHtml('end_switch', s.valve));
  const statuses = c => rooms().map(r => status(r, c));
  // Rooms that are not in range, worst first: faults, then the largest offset, then rooms without a reading.
  const rank = s => (s.fault ? 0 : s.off != null ? 1 : 2);
  const offTarget = S =>
    S.filter(s => s.kind !== 'unheated' && !s.inRange).sort(
      (a, b) =>
        rank(a) - rank(b) || Math.abs(b.off ?? 0) - Math.abs(a.off ?? 0) || roomName(a.r).localeCompare(roomName(b.r)),
    );
  function summary(S) {
    const z = S.filter(s => s.kind !== 'unheated'),
      known = z.filter(s => s.kind !== 'none' && s.kind !== 'stale');
    return {m: z.length, n: z.filter(s => s.inRange).length, known: known.length, off: offTarget(S)};
  }
  // ---- history ----
  const hash = s => {
    let h = 2166136261;
    for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return (h >>> 0) / 4294967296;
  };
  // A simulated day for one zone that ends at its current simulated values: a thermostat cycle around the setpoint, the
  // valve opening a few minutes into each call, and a daily swing outdoors. Simulation mode only; never stored.
  function simSeries(z, hours) {
    const n = roomNow(z),
      T0 = n.T,
      sp = n.setpoint;
    if (mode !== 'demo' || T0 == null || sp == null) return null;
    const step = SIM.stepMin * 6e4,
      now = Math.floor(Date.now() / step) * step,
      O0 = outdoorNow();
    const key = [T0, sp, n.call, n.valve, O0, now].join('|'),
      slot = 'sim|' + z.id + '|' + hours;
    if (cache[slot]?.key === key) return cache[slot].data;
    const h = hash(z.id),
      P = SIM.periodMin[0] + h * (SIM.periodMin[1] - SIM.periodMin[0]),
      a = SIM.ampF[0] + h * (SIM.ampF[1] - SIM.ampF[0]),
      rise = P * SIM.duty,
      fall = P - rise,
      N = Math.round((hours * 60) / SIM.stepMin) + 1;
    const c = Math.min(Math.max(sp, T0 - a), T0 + a),
      f = Math.min(1 - SIM.edge, Math.max(SIM.edge, (T0 - (c - a)) / (2 * a))),
      tau = n.call === true ? f * rise : rise + (1 - f) * fall,
      run = n.call === true ? tau : tau - rise;
    const hr = t => {
        const d = new Date(t);
        return d.getHours() + d.getMinutes() / 60;
      },
      wave = t => Math.cos((2 * Math.PI * (hr(t) - SIM.outdoorPeakHour)) / 24),
      d = {t: [], temp: [], sp: [], call: [], valve: [], outT: [], out: [], step: step / 1000};
    for (let k = 0; k < N; k++) {
      const t = now - (N - 1 - k) * step,
        back = (now - t) / 6e4,
        phi = (((tau - back) % P) + P) % P,
        call = phi < rise,
        valve = call && (back <= run && n.call === true ? n.valve === true : phi >= SIM.valveLagMin);
      d.t.push(t);
      d.temp.push(k === N - 1 ? T0 : call ? c - a + (2 * a * phi) / rise : c + a - (2 * a * (phi - rise)) / fall);
      d.sp.push(sp);
      d.call.push(call ? 1 : 0);
      d.valve.push(valve ? 1 : 0);
      d.outT.push(t);
      d.out.push(O0 == null ? null : O0 + SIM.outdoorSwingF * (wave(t) - wave(now)));
    }
    cache[slot] = {key, data: d};
    return d;
  }
  // Live history through the series API, cached for one bucket; the page renders again when it arrives.
  function liveSeries(ids, hours) {
    const bucket = Math.max(60, Math.round((hours * 3600) / L.points)),
      slot = 'live|' + ids.join(',') + '|' + hours,
      e = cache[slot];
    if ((e && (e.busy || Date.now() - e.at < bucket * 1000)) || typeof fetch !== 'function') return e?.data ?? null;
    cache[slot] = {at: Date.now(), busy: true, data: e?.data ?? null};
    getJSON(
      '/api/observation_series?' +
        new URLSearchParams({
          signal_id: ids.join(','),
          aggregate: 'avg',
          bucket_seconds: String(bucket),
          'observed_at[in_the_last][amount]': String(hours),
          'observed_at[in_the_last][unit]': 'hours',
        }),
    )
      .then(rs => {
        cache[slot] = {
          at: Date.now(),
          data: Object.fromEntries(
            rs.map(s => [
              s.signal_id,
              {t: s.points.map(p => Date.parse(p.observed_at)), v: s.points.map(p => p.value), step: s.bucket_seconds},
            ]),
          ),
        };
      })
      .catch(() => {
        cache[slot] = {at: Date.now(), data: {}};
      })
      .finally(() => {
        if (page === 'home' && mode === 'local') render();
      });
    return cache[slot].data;
  }
  // A zone's history over the last `hours`: {t, temp, sp, call, valve, outT, out, step}; null while loading; 'none'.
  function series(z, hours) {
    if (!z) return 'none';
    if (mode === 'demo') return simSeries(z, hours) || 'none';
    if (mode !== 'local') return 'none';
    const ids = {
        temp: zoneSignal(z, 'temperature'),
        sp: zoneSignal(z, 'setpoint'),
        call: zoneSignal(z, 'call'),
        valve: zoneSignal(z, 'end_switch'),
        out: roleSignal('outdoor_temperature'),
      },
      d = liveSeries(Object.values(ids).filter(Boolean), hours);
    if (!d) return null;
    const T = d[ids.temp];
    if (!T || !T.v.some(v => v != null)) return 'none';
    const at = (k, t) => {
      const s = d[ids[k]],
        i = s ? s.t.indexOf(t) : -1;
      return i < 0 ? null : s.v[i];
    };
    return {
      t: T.t,
      temp: T.v,
      sp: T.t.map(t => at('sp', t)),
      call: T.t.map(t => at('call', t)),
      valve: T.t.map(t => at('valve', t)),
      outT: d[ids.out]?.t || [],
      out: d[ids.out]?.v || [],
      step: T.step,
    };
  }
  // Temperatures of every zone for the hover sparklines, in one request.
  function sparks(c) {
    if (mode === 'demo') return null;
    if (mode !== 'local') return {};
    const ids = (model.zones || []).map(z => zoneSignal(z, 'temperature')).filter(Boolean);
    return ids.length ? liveSeries(ids, c.sparkline_h) : {};
  }
  // Least-squares slope of the room temperature over the trend window, °F per hour; null when the window is too thin.
  function trend(s, c) {
    if (!s || s === 'none') return null;
    const end = s.t[s.t.length - 1],
      from = end - c.trend_min * 6e4,
      p = s.t.map((t, i) => [t / 36e5, s.temp[i]]).filter(([t, v]) => t * 36e5 >= from && v != null);
    if (p.length < 2 || (p.at(-1)[0] - p[0][0]) * 60 < c.trend_min / 2) return null;
    const mx = p.reduce((a, q) => a + q[0], 0) / p.length,
      my = p.reduce((a, q) => a + q[1], 0) / p.length,
      sxx = p.reduce((a, q) => a + (q[0] - mx) ** 2, 0);
    return sxx ? p.reduce((a, q) => a + (q[0] - mx) * (q[1] - my), 0) / sxx : null;
  }
  // Time to setpoint, only when the trend heads there fast enough to arrive within the horizon.
  function eta(st, tr, c) {
    if (tr == null || st.T == null || st.sp == null) return null;
    const gap = r0(st.sp) - st.T;
    if (r1(gap) === 0 || gap * tr <= 0 || Math.abs(tr) < c.eta_min_rate_f_per_h) return null;
    const h = gap / tr;
    return h <= c.eta_max_h ? Date.now() + h * 36e5 : null;
  }
  const EVENT_ROLES = ['call', 'end_switch', 'burner_state'];
  // The latest transitions: calls and valves per room, and the burner. Rows link to their room.
  function recent(S, c) {
    const byZone = Object.fromEntries(S.filter(s => s.z).map(s => [s.z.id, s])),
      out = [];
    if (mode === 'demo') {
      const valves = [];
      for (const s of Object.values(byZone)) {
        const d = simSeries(s.z, c.chart_h);
        if (!d) continue;
        valves.push(d);
        for (const [k, role] of [
          ['call', 'call'],
          ['valve', 'end_switch'],
        ])
          for (let i = 1; i < d.t.length; i++)
            if (d[k][i] !== d[k][i - 1]) out.push({t: d.t[i], room: s.id, who: roomName(s.r), role, state: !!d[k][i]});
      }
      if (valves.length && roleSignal('burner_state'))
        for (let i = 1; i < valves[0].t.length; i++) {
          const on = j => valves.some(d => d.valve[j]),
            a = on(i - 1),
            b = on(i);
          if (a !== b)
            out.push({
              t: valves[0].t[i],
              room: null,
              device: burnerAsset(),
              who: kindLabel(asset(burnerAsset())?.kind || 'boiler'),
              role: 'burner_state',
              state: b,
            });
        }
    } else if (mode === 'local')
      for (const e of liveEvents || []) {
        const sg = signal(e.signal_id),
          role = sg?.meta?.role,
          t = Date.parse(e.time);
        if (
          e.kind !== 'transition' ||
          typeof e.state !== 'boolean' ||
          !EVENT_ROLES.includes(role) ||
          !Number.isFinite(t)
        )
          continue;
        const s = sg.zone_id ? byZone[sg.zone_id] : null;
        if (sg.zone_id && !s) continue;
        out.push({
          t,
          room: s?.id ?? null,
          device: sg.asset_id,
          who: s ? roomName(s.r) : kindLabel(asset(sg.asset_id)?.kind || 'boiler'),
          role,
          state: e.state,
        });
      }
    return out.sort((a, b) => b.t - a.t).slice(0, c.recent_events);
  }
  // ---- status readout ----
  function readout(S, c) {
    const sm = summary(S),
      faults = systemFaults(),
      outAsset = signal(roleSignal('outdoor_temperature'))?.asset_id,
      heatF = faults.filter(f => f.device !== outAsset),
      outF = faults.filter(f => f.device === outAsset);
    const burner = val(roleSignal('burner_state')),
      supply = val(roleSignal('common_supply_temperature')),
      To = outdoorNow(),
      pop = items =>
        items.length
          ? '<span class="hs-pop" role="tooltip">' + items.map(x => '<span>' + esc(x) + '</span>').join('') + '</span>'
          : '';
    // The light says the burner is on, so the water temperature can take the word's place.
    const source = heatF.length
      ? statusHtml(heatF[0].status, heatF[0].label)
      : burner === true && supply != null
        ? '<span class="state" role="img" aria-label="' +
          esc(stateWord('burner_state', true) + ', ' + degrees(supply)) +
          '">' +
          light(true) +
          esc(degrees(supply)) +
          '</span>'
        : stateHtml('burner_state', burner);
    const field = (k, label, value, extra = '', tag = 'div', attrs = '') =>
      '<' +
      esc(tag) +
      ' class="hs-field hs-' +
      esc(k) +
      '" ' +
      attrs +
      '><span class="hs-k">' +
      esc(label) +
      '</span><span class="hs-v">' +
      value +
      '</span>' +
      extra +
      '</' +
      esc(tag) +
      '>';
    return (
      '<div class="home-status" role="group" aria-label="Status">' +
      field(
        'rooms',
        'Rooms in range',
        sm.known ? esc(sm.n) + ' / ' + esc(sm.m) : NONE + ' / ' + esc(sm.m),
        pop(sm.off.map(s => roomName(s.r))),
        'button',
        'type="button" data-home="step"' + (sm.off.length ? '' : ' aria-disabled="true"'),
      ) +
      field(
        'source',
        'Heat source',
        source,
        pop(heatF.map(f => [asset(f.device)?.name || f.device, f.label].join(' · '))),
        'button',
        'type="button" data-home="house"',
      ) +
      field('outside', 'Outside', outF.length ? statusHtml(outF[0].status, outF[0].label) : esc(degrees(To))) +
      field('data', 'Data', dataAge(c)) +
      '<div class="home-figure-toggle">' +
      ['plan', 'list']
        .map(
          k =>
            '<button type="button" data-home="figure:' +
            esc(k) +
            '" class="' +
            (figure === k ? 'active' : '') +
            '" aria-pressed="' +
            (figure === k) +
            '">' +
            (k === 'plan' ? 'Plan' : 'List') +
            '</button>',
        )
        .join('') +
      '</div></div>'
    );
  }
  // Age of the newest reading: Now in Simulation, Recorded for the one recorded poll, stale past the limit.
  function dataAge(c) {
    if (mode === 'demo') return 'Now';
    if (mode === 'snapshot') return 'Recorded';
    const roles = [
      'temperature',
      'setpoint',
      'call',
      'end_switch',
      'burner_state',
      'common_supply_temperature',
      'outdoor_temperature',
    ];
    const ages = model.signals
      .filter(s => roles.includes(s.meta?.role))
      .map(s => reading(s.id, c))
      .filter(r => r.age != null)
      .map(r => r.age);
    if (!ages.length) return NONE;
    const a = Math.min(...ages);
    return a > c.stale_s ? statusHtml('stale', STATUSES.stale.word + ' · ' + span(a)) : span(a);
  }
  // ---- the figure: plan or list ----
  function planFigure(S, c, sel) {
    if (!(hHouse()?.phases && lib()))
      return '<div class="home-state">' + (houseLoading || houseFor !== mode ? 'Loading' : 'No house model') + '</div>';
    const by = Object.fromEntries(S.map(s => [s.id, s]));
    return (
      FloorPlan.svg(installedPhase(), {
        tile: r => tile(by[r.id], c),
        radiators: r => (by[r.id]?.valve === true ? 'hot' : 'cold'),
        selectedId: sel?.id || null,
        stack: FloorPlan.narrow(),
      }) + '<span class="home-unit">°F</span><div class="home-card" hidden></div>'
    );
  }
  const sortVal = (s, k) =>
    k === 'name'
      ? roomName(s.r).toLowerCase()
      : k === 'since'
        ? s.callSince
        : k === 'call' || k === 'valve'
          ? s[k] == null
            ? null
            : s[k]
              ? 1
              : 0
          : (s[k] ?? null);
  function sorted(S) {
    const {key, dir} = sort;
    return S.filter(s => s.kind !== 'unheated').sort((a, b) => {
      const x = sortVal(a, key),
        y = sortVal(b, key);
      if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir || roomName(a.r).localeCompare(roomName(b.r));
    });
  }
  function listFigure(S, c, sel) {
    return (
      '<div class="home-list"><table class="home-table"><thead><tr>' +
      COLS.map(
        ([k, t, cls = '']) =>
          '<th class="' +
          esc(cls) +
          '" aria-sort="' +
          (sort.key === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none') +
          '"><button type="button" data-home="sort:' +
          esc(k) +
          '">' +
          esc(t) +
          (sort.key === k ? '<i>' + (sort.dir > 0 ? '▲' : '▼') + '</i>' : '') +
          '</button></th>',
      ).join('') +
      '</tr></thead><tbody>' +
      sorted(S)
        .map(
          s =>
            '<tr data-room="' +
            esc(s.id) +
            '" tabindex="0" class="' +
            (sel?.id === s.id ? 'selected' : '') +
            (s.fault ? ' faulted' : '') +
            '"><td>' +
            esc(roomName(s.r)) +
            '</td><td class="num">' +
            (s.fault === 'stale' ? statusHtml('stale') : esc(roomTemp(s.T))) +
            '</td><td class="num">' +
            esc(degrees(s.sp)) +
            '</td><td class="num"><span class="home-off off-' +
            esc(s.kind) +
            '">' +
            (s.off == null ? NONE : esc(offset(s.off))) +
            '</span></td><td>' +
            stateHtml('call', s.call) +
            '</td><td>' +
            valveHtml(s) +
            '</td><td>' +
            (s.callSince == null ? NONE : esc(clock(s.callSince))) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div>'
    );
  }
  // ---- charts ----
  const pathOf = (xs, ys) => {
    let d = '',
      pen = false;
    xs.forEach((x, i) => {
      const y = ys[i];
      if (y == null || !Number.isFinite(y)) {
        pen = false;
        return;
      }
      d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
      pen = true;
    });
    return d;
  };
  const niceStep = span => [0.5, 1, 2, 5, 10].find(s => span / s <= 4) || 10;
  function spark(s, c) {
    if (!s || s === 'none') return '';
    const t1 = s.t.at(-1),
      t0 = t1 - c.sparkline_h * 36e5,
      i0 = s.t.findIndex(t => t >= t0),
      t = s.t.slice(i0),
      v = s.temp.slice(i0),
      sp = (s.sp || []).slice(i0),
      all = [...v, ...sp.flatMap(x => (x == null ? [] : [x - c.comfort_band_f, x + c.comfort_band_f]))].filter(
        Number.isFinite,
      );
    if (v.filter(Number.isFinite).length < 2) return '';
    const lo = Math.min(...all),
      hi = Math.max(...all),
      W = L.sparkW,
      H = L.sparkH,
      x = q => ((q - t0) / (t1 - t0)) * (W - 4) + 2,
      y = q => 2 + ((hi - q) / (hi - lo || 1)) * (H - 4);
    return (
      '<svg class="home-spark" viewBox="0 0 ' +
      W +
      ' ' +
      H +
      '" aria-hidden="true">' +
      (sp.some(Number.isFinite)
        ? '<path class="band" d="' +
          pathOf(
            t.map(x),
            sp.map(q => (q == null ? null : y(q + c.comfort_band_f))),
          ) +
          'L' +
          t
            .map(x)
            .reverse()
            .map((xx, i) => {
              const q = sp[sp.length - 1 - i];
              return xx.toFixed(1) + ' ' + (q == null ? y(lo) : y(q - c.comfort_band_f)).toFixed(1);
            })
            .join('L') +
          'Z"/>'
        : '') +
      '<path class="line" d="' +
      pathOf(
        t.map(x),
        v.map(q => (q == null ? null : y(q))),
      ) +
      '"/></svg>'
    );
  }
  // The room's last day against its setpoint band, call hours shaded; outdoor temperature in its own strip and scale.
  function dayChart(s, c) {
    if (s == null) return '<div class="home-state small">Loading</div>';
    if (s === 'none') return '<div class="home-state small">No history</div>';
    const W = L.chartW,
      pl = L.padL,
      pw = W - pl - L.padR,
      top = L.padT,
      ph = L.plotH,
      t1 = s.t.at(-1),
      t0 = t1 - c.chart_h * 36e5,
      x = t => pl + ((t - t0) / (t1 - t0)) * pw,
      b = c.comfort_band_f;
    const vals = [...s.temp, ...s.sp.flatMap(q => (q == null ? [] : [q - b, q + b]))].filter(Number.isFinite),
      step = niceStep(Math.max(...vals) - Math.min(...vals) + 2 * b),
      lo = Math.floor((Math.min(...vals) - b / 2) / step) * step,
      hi = Math.ceil((Math.max(...vals) + b / 2) / step) * step,
      y = v => top + ((hi - v) / (hi - lo || 1)) * ph;
    const sy = top + ph + L.axisH + L.stripGap,
      dt = (s.step || 300) * 1000,
      calls = s.t
        .map((t, i) =>
          s.call[i] > 0
            ? '<rect x="' +
              x(t).toFixed(1) +
              '" y="' +
              top +
              '" width="' +
              Math.max(0.5, x(t + dt) - x(t)).toFixed(1) +
              '" height="' +
              ph +
              '" fill-opacity="' +
              (+s.call[i]).toFixed(2) +
              '"/>'
            : '',
        )
        .join('');
    const band = s.sp.some(Number.isFinite)
      ? '<path class="band" d="' +
        pathOf(
          s.t.map(x),
          s.sp.map(q => (q == null ? null : y(q + b))),
        ) +
        'L' +
        [...s.t]
          .reverse()
          .map((t, i) => {
            const q = s.sp[s.sp.length - 1 - i];
            return x(t).toFixed(1) + ' ' + y(q == null ? lo : q - b).toFixed(1);
          })
          .join('L') +
        'Z"/>'
      : '';
    const yt = [];
    for (let v = lo; v <= hi + 1e-9; v += step) yt.push(v);
    const ticks = [];
    const d0 = new Date(t0);
    d0.setMinutes(0, 0, 0);
    for (let t = d0.getTime(); t <= t1; t += 36e5) {
      if (t >= t0 && new Date(t).getHours() % 6 === 0) ticks.push(t);
    }
    const ov = s.out.map((v, i) => [s.outT[i], v]).filter(([t, v]) => v != null && t >= t0),
      olo = ov.length ? Math.min(...ov.map(q => q[1])) : 0,
      ohi = ov.length ? Math.max(...ov.map(q => q[1])) : 0,
      oy = v => sy + ((ohi - v) / (ohi - olo || 1)) * L.stripH;
    const H = sy + (ov.length ? L.stripH + 4 : 0);
    return (
      '<svg class="home-chart" viewBox="0 0 ' +
      W +
      ' ' +
      H +
      '" role="img" aria-label="Last ' +
      esc(c.chart_h) +
      ' h">' +
      '<g class="calls">' +
      calls +
      '</g>' +
      band +
      yt
        .map(
          v =>
            '<line class="grid" x1="' +
            pl +
            '" x2="' +
            (W - L.padR) +
            '" y1="' +
            y(v).toFixed(1) +
            '" y2="' +
            y(v).toFixed(1) +
            '"/><text class="ylab" x="' +
            (pl - 6) +
            '" y="' +
            y(v).toFixed(1) +
            '">' +
            esc(step < 1 ? roomTemp(v) : degrees(v)) +
            '</text>',
        )
        .join('') +
      '<path class="temp" d="' +
      pathOf(
        s.t.map(x),
        s.temp.map(v => (v == null ? null : y(v))),
      ) +
      '"/>' +
      (s.temp.at(-1) != null
        ? '<circle class="end" cx="' + x(t1).toFixed(1) + '" cy="' + y(s.temp.at(-1)).toFixed(1) + '" r="4"/>'
        : '') +
      ticks
        .map(
          t =>
            '<line class="tick" x1="' +
            x(t).toFixed(1) +
            '" x2="' +
            x(t).toFixed(1) +
            '" y1="' +
            (top + ph) +
            '" y2="' +
            (top + ph + 4) +
            '"/><text class="xlab" x="' +
            x(t).toFixed(1) +
            '" y="' +
            (top + ph + L.axisH / 2 + 4) +
            '">' +
            new Date(t).toLocaleTimeString('en-US', {hour: 'numeric'}) +
            '</text>',
        )
        .join('') +
      (ov.length
        ? '<text class="slab" x="' +
          (pl - 6) +
          '" y="' +
          (sy + 3) +
          '">' +
          esc(degrees(ohi)) +
          '</text><text class="slab" x="' +
          (pl - 6) +
          '" y="' +
          (sy + L.stripH - 3) +
          '">' +
          esc(degrees(olo)) +
          '</text><path class="out" d="' +
          pathOf(
            ov.map(q => x(q[0])),
            ov.map(q => oy(q[1])),
          ) +
          '"/>'
        : '') +
      '</svg>'
    );
  }
  // ---- side panel ----
  function houseSide(S, c) {
    const faults = systemFaults(),
      outAsset = signal(roleSignal('outdoor_temperature'))?.asset_id,
      heatF = faults.filter(f => f.device !== outAsset),
      burner = val(roleSignal('burner_state')),
      ev = recent(S, c);
    const circuits = (model.circuits || [])
      .filter(x => x.signals)
      .map(x => {
        const n = circuitNow(x);
        return row(
          esc(CIRCUIT_NAMES[x.id] || x.label),
          n.supply == null && n.ret == null ? NONE : esc(degrees(n.supply)) + ' → ' + esc(degrees(n.ret)),
        );
      })
      .join('');
    return (
      '<div class="hp-head"><h2>House</h2></div><section class="hp-sec"><h3>Heat source</h3>' +
      row(
        burnerAsset() ? '<a href="' + systemHref(burnerAsset()) + '">Boiler</a>' : 'Boiler',
        heatF.length ? heatF.map(faultHtml).join(' ') : stateHtml('burner_state', burner),
      ) +
      circuits +
      '</section>' +
      '<section class="hp-sec"><h3>Recent</h3>' +
      (ev.length
        ? '<div class="hp-events">' +
          ev
            .map(e => {
              const tag = e.room ? 'button' : e.device ? 'a' : 'div';
              return (
                '<' +
                tag +
                (e.room
                  ? ' type="button" data-room="' + esc(e.room) + '"'
                  : e.device
                    ? ' href="' + systemHref(e.device) + '"'
                    : '') +
                ' class="hp-event"><time>' +
                esc(clock(e.t)) +
                '</time><span>' +
                esc(e.who) +
                '</span><span>' +
                esc(STATES[e.role].noun) +
                '</span>' +
                stateHtml(e.role, e.state) +
                '</' +
                tag +
                '>'
              );
            })
            .join('') +
          '</div>'
        : '<div class="home-state small">No events</div>') +
      '</section>'
    );
  }
  function sizeOf(x) {
    const r = x.unit.rating,
      t = lib()?.emitters.types[r?.type];
    if (!t) return null;
    const ref = radiatorRef(r);
    return t.basis === 'edr_table' && r.count && r.height_in && r.sections
      ? r.count + (t.table === 'column' ? '-column ' : '-tube ') + r.height_in + '″ × ' + r.sections
      : ref?.edr
        ? fmt(ref.edr, 1) + ' ft² EDR'
        : t.label;
  }
  function equipment(st, c) {
    const rd = st.reading,
      age =
        rd.state === 'stale'
          ? statusHtml('stale', STATUSES.stale.word + ' · ' + span(rd.age))
          : rd.state === 'ok' && st.T != null
            ? mode === 'demo'
              ? 'Now'
              : span(rd.age)
            : NONE;
    let h =
      row('Thermostat', age) +
      row(
        'Valve',
        st.z.valve_id
          ? '<a href="' + systemHref(st.z.valve_id) + '">' + esc(asset(st.z.valve_id)?.name || st.z.valve_id) + '</a>'
          : NONE,
      );
    if (!hHouse()?.phases || !st.r.rects_ft?.length) return h;
    const ph = installedPhase(),
      rp = roomRadiant(st.r, ph),
      rads = rp ? [] : radiatorsByRoom(ph).out[st.r.id] || [];
    if (rp) h += row('Floor', esc(rp.p.label) + ' · ' + esc(fmt(panelArea(rp.p, st.r), 0)) + ' ft²');
    const sized = rads.map((x, i) => [x.unit.name || 'Radiator ' + (i + 1), sizeOf(x)]).filter(([, sz]) => sz);
    if (rads.length) h += row('Radiators', esc(fmt(rads.length, 0)));
    sized.forEach(([name, sz]) => {
      h += row(esc(name), esc(sz));
    });
    return h;
  }
  function heat(st) {
    if (!(hHouse()?.phases && lib()) || !st.r.rects_ft?.length) return '';
    const d = roomDemand(st.r),
      sp = d.split,
      basisIn = sp?.basis === 'emitter' ? 'Meter · by emitter' : sp ? 'Meter · even split' : null;
    const basisLoss =
        d.source === 'modeled'
          ? 'Modeled'
          : d.source
            ? (d.source === 'learned' ? 'Learned' : 'Learning') + ' · ' + d.learned.nights + ' nights'
            : null,
      line = (k, v, b) =>
        row(esc(k), esc(amount(v, 'BTU/h')) + (v != null && b ? '<small>' + esc(b) + '</small>' : ''));
    return (
      '<details class="hp-sec hp-heat"><summary><h3>Heat</h3></summary>' +
      line('In now', d.heatIn, basisIn) +
      line('Loss now', d.lossNow, basisLoss) +
      '</details>'
    );
  }
  function roomSide(st, c) {
    const s = series(st.z, c.chart_h),
      tr = trend(s, c),
      e = eta(st, tr, c),
      kind = st.kind === 'below' || st.kind === 'above' ? st.kind : 'in';
    const fields =
      row('Call', stateHtml('call', st.call, st.callSince)) +
      row('Valve', valveHtml(st)) +
      row('Trend', tr == null ? NONE : esc(offset(r1(tr))) + '/h') +
      (e ? row('To setpoint', '≈ ' + esc(clock(e))) : '');
    return (
      '<div class="hp-head"><div><h2>' +
      esc(roomName(st.r)) +
      '</h2><span>' +
      esc(FLOOR_NAMES[st.r.level] || '') +
      '</span></div><button type="button" class="icon-btn" data-home="house" aria-label="Close">' +
      icon('close') +
      '</button></div>' +
      '<section class="hp-now"><span class="hp-big' +
      (st.T == null ? ' none' : '') +
      '">' +
      (st.fault === 'stale' ? statusHtml('stale') : esc(roomTemp(st.T))) +
      '</span><span class="hp-set">Set ' +
      esc(degrees(st.sp)) +
      '</span><span class="home-off hp-off off-' +
      esc(kind) +
      '">' +
      (st.off == null ? '' : esc(offset(st.off))) +
      '</span></section><section class="hp-sec hp-fields">' +
      fields +
      '</section>' +
      '<section class="hp-sec"><div class="hp-chart-head"><h3>Last ' +
      esc(c.chart_h) +
      ' h</h3>' +
      (s && s !== 'none'
        ? '<span>°F</span><span class="key call">Call</span><span class="key band">Set ±' +
          esc(c.comfort_band_f % 1 ? roomTemp(c.comfort_band_f) : degrees(c.comfort_band_f)) +
          '</span><span class="key out">Outside</span>'
        : '') +
      '</div>' +
      dayChart(s, c) +
      '</section>' +
      '<section class="hp-sec"><h3>Equipment</h3>' +
      equipment(st, c) +
      '</section>' +
      heat(st) +
      '<div class="hp-links"><a href="' +
      systemHref(st.z.valve_id || st.z.thermostat_id || '') +
      '">' +
      icon('topology') +
      'System</a><a href="#plan/' +
      esc(st.r.id) +
      '">' +
      icon('plan') +
      'Plan</a></div>'
    );
  }
  // ---- hover card ----
  function cardHtml(st, c) {
    const sl = sparks(c),
      s =
        mode === 'demo'
          ? simSeries(st.z, c.sparkline_h)
          : sl && sl[zoneSignal(st.z, 'temperature')]
            ? {t: sl[zoneSignal(st.z, 'temperature')].t, temp: sl[zoneSignal(st.z, 'temperature')].v}
            : null;
    return (
      '<b class="hc-name">' +
      esc(roomName(st.r)) +
      '</b><div class="hc-now"><span class="hc-t">' +
      (st.fault === 'stale' ? statusHtml('stale', stateLabel(st)) : esc(roomTemp(st.T))) +
      '</span><span>Set ' +
      esc(degrees(st.sp)) +
      '</span>' +
      (st.off != null && st.kind !== 'ok' ? '<span>' + esc(offset(st.off)) + '</span>' : '') +
      '</div>' +
      row('Call', stateHtml('call', st.call)) +
      row('Valve', valveHtml(st)) +
      (s ? '<div class="hc-spark"><span>' + esc(c.sparkline_h) + ' h</span>' + spark(s, c) + '</div>' : '')
    );
  }
  function showCard(id, anchor) {
    const c = cfg(),
      fig = anchor.closest('.home-figure'),
      card = fig?.querySelector('.home-card'),
      st = c && statuses(c).find(s => s.id === id);
    if (!card || !st || st.kind === 'unheated') {
      if (card) card.hidden = true;
      return;
    }
    card.innerHTML = cardHtml(st, c);
    card.hidden = false;
    const F = fig.getBoundingClientRect(),
      R = (fig.querySelector('.fp-room[data-room="' + CSS.escape(id) + '"]') || anchor).getBoundingClientRect(),
      cw = card.offsetWidth,
      ch = card.offsetHeight,
      g = L.cardGap;
    const clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b)),
      others = [...fig.querySelectorAll('.fp-room[data-room]')]
        .filter(el => el.dataset.room !== id)
        .map(el => el.getBoundingClientRect());
    const overlap = (box, r) =>
      Math.max(0, Math.min(box.right, r.right) - Math.max(box.left, r.left)) *
      Math.max(0, Math.min(box.bottom, r.bottom) - Math.max(box.top, r.top));
    const spots = [
      [R.right - F.left + g, clamp(R.top - F.top, 0, F.height - ch)],
      [R.left - F.left - g - cw, clamp(R.top - F.top, 0, F.height - ch)],
      [clamp(R.left - F.left, 0, F.width - cw), R.bottom - F.top + g],
      [clamp(R.left - F.left, 0, F.width - cw), R.top - F.top - g - ch],
    ];
    const score = ([left, top]) => {
      if (left < 0 || top < 0 || left + cw > F.width || top + ch > F.height) return 1e9;
      const box = {left: F.left + left, right: F.left + left + cw, top: F.top + top, bottom: F.top + top + ch};
      return others.reduce((n, r) => n + overlap(box, r), overlap(box, R));
    };
    const [left, top] = spots.slice().sort((a, b) => score(a) - score(b))[0];
    card.style.left = left + 'px';
    card.style.top = top + 'px';
  }
  // ---- selection ----
  function select(id) {
    roomSel = id || null;
    hoverId = null;
    setRoute(roomSel || '');
    render();
  }
  function selectable(id) {
    const c = cfg();
    return !!c && statuses(c).some(s => s.id === id && s.kind !== 'unheated');
  }
  function step() {
    const c = cfg();
    if (!c) return;
    const off = summary(statuses(c)).off;
    if (!off.length) return;
    const i = off.findIndex(s => s.id === roomSel);
    select(off[(i + 1) % off.length].id);
  }
  function homeHtml() {
    const c = cfg();
    if (!c) return '<section class="home"><div class="home-state">No home config</div></section>';
    needHouse();
    const S = statuses(c),
      sel = S.find(s => s.id === roomSel && s.kind !== 'unheated') || null;
    return (
      '<section class="home' +
      (FloorPlan.narrow() ? ' home-narrow' : '') +
      '">' +
      readout(S, c) +
      '<div class="home-figure home-' +
      esc(figure) +
      '">' +
      (figure === 'list' ? listFigure(S, c, sel) : planFigure(S, c, sel)) +
      '</div><aside class="home-panel" aria-label="' +
      (sel ? esc(roomName(sel.r)) : 'House') +
      '">' +
      (sel ? roomSide(sel, c) : houseSide(S, c)) +
      '</aside></section>'
    );
  }
  // Chart text stays at its pixel size however wide the panel is: --hc-u is chart units per screen pixel.
  function fitCharts() {
    if (typeof document === 'undefined') return;
    for (const el of document.querySelectorAll('svg.home-chart')) {
      const w = el.getBoundingClientRect?.().width;
      if (w) el.style.setProperty('--hc-u', (L.chartW / w).toFixed(4));
    }
  }
  let resizeHooked = false;
  function after() {
    const c = cfg(),
      S = c ? statuses(c) : [],
      valid = S.some(s => s.id === roomSel && s.kind !== 'unheated');
    setRoute(valid ? roomSel : '');
    hoverId = null;
    if (typeof document !== 'undefined') FloorPlan.fit(document.querySelector('.home'));
    fitCharts();
    if (!resizeHooked && typeof window !== 'undefined' && window.addEventListener) {
      resizeHooked = true;
      window.addEventListener('resize', () => {
        if (page === 'home') fitCharts();
      });
    }
  }
  const noHover = () => typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;
  VIEWS.home = {
    snapshots: ['house'],
    render: homeHtml,
    after,
    route(rest) {
      try {
        roomSel = rest ? decodeURIComponent(rest) : null;
      } catch {
        roomSel = null;
      }
    },
    drawer(over, app) {
      over.innerHTML = '';
      app?.classList.remove('inspecting');
    },
    click(e) {
      const t = e.target;
      if (!t?.closest?.('.home')) return false;
      const a = t.closest('[data-home]');
      if (a) {
        const [k, v] = a.dataset.home.split(':');
        if (k === 'step') step();
        else if (k === 'house') select(null);
        else if (k === 'figure') {
          figure = v;
          render();
        } else if (k === 'sort') {
          sort = sort.key === v ? {key: v, dir: -sort.dir} : {key: v, dir: 1};
          render();
        }
        return true;
      }
      const r = t.closest('[data-room]');
      if (r && selectable(r.dataset.room)) {
        if (r.dataset.room !== roomSel) select(r.dataset.room);
        return true;
      }
      if (t.closest('.home-figure') && !t.closest('button,a,input,select')) {
        if (roomSel) select(null);
        return true;
      }
      return false;
    },
    keydown(e) {
      if (e.key === 'Escape' && roomSel && !modalOpen) {
        select(null);
        return true;
      }
      const r = e.target?.closest?.('.home [data-room]');
      if (r && (e.key === 'Enter' || e.key === ' ') && selectable(r.dataset.room)) {
        e.preventDefault?.();
        select(r.dataset.room);
        return true;
      }
      return false;
    },
    hover(e, entering) {
      if (noHover()) return;
      const el = e.target?.closest?.('.home-figure svg [data-room]');
      if (!el) return;
      const card = el.closest('.home-figure').querySelector('.home-card');
      if (!card) return;
      if (entering) {
        if (el.dataset.room !== hoverId) {
          hoverId = el.dataset.room;
          showCard(hoverId, el);
        }
        return;
      }
      const to = e.relatedTarget?.closest?.('.home-figure svg [data-room]');
      if (!to || to.dataset.room !== el.dataset.room) {
        hoverId = null;
        card.hidden = true;
      }
    },
  };
  return {
    cfg,
    KEYS,
    status,
    statuses,
    tile,
    stateLabel,
    summary,
    offTarget,
    sorted,
    setSort: (key, dir) => {
      sort = {key, dir};
    },
    setFigure: f => {
      figure = f;
    },
    trend,
    eta,
    series,
    simSeries,
    recent,
    dataAge,
    cardHtml,
    select,
    r1,
  };
})();
