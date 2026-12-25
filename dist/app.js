'use strict';
const $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v =>
  String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const icon = (n, extra = '') =>
  '<svg class="icon ' +
  esc(extra) +
  '" viewBox="0 0 24 24" aria-hidden="true">' +
  (icons[n] || icons.sensor) +
  '</svg>';
const icons = {
  logo: '<path fill="currentColor" stroke-width=".5" d="M8.35 21.27A7.6 7.6 0 0 1 4.4 14.6C4.4 11.82 6.22 10.13 8.35 8.21ZM13.6 22.03A7.6 7.6 0 0 1 10.2 21.98V6.49C11.48 5.23 12.72 3.75 13.6 1.8ZM15.45 21.37V5.91C17.22 8.4 19.6 10.95 19.6 14.6A7.6 7.6 0 0 1 15.45 21.37Z"/>',
  sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>',
  overview:
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  topology:
    '<rect x="2" y="9" width="5" height="6" rx="1"/><rect x="17" y="2" width="5" height="6" rx="1"/><rect x="17" y="16" width="5" height="6" rx="1"/><path d="M7 12h5V5h5M12 12v7h5"/>',
  equipment:
    '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h2M7 17h2M15 7h3M15 17h3"/>',
  analytics: '<path d="M5 20v-8M12 20V4M19 20v-5"/>',
  events: '<path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2M5 17h14l-2-3V8a5 5 0 0 0-10 0v6z"/>',
  integrations: '<path d="M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0V8zM12 17v4"/>',
  settings: '<path d="M4 8h8M18 8h2M4 16h2M12 16h8"/><circle cx="15" cy="8" r="2.6"/><circle cx="9" cy="16" r="2.6"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V20H4zM10 20v-5.5h4V20"/>',
  plan: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 4v5M12 13v7M4 13h4.5M16 13h4"/>',
  boiler:
    '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M8 7h8M8 17h8"/><path d="M12 9c2 3 3 4 0 6-3-2-2-3 0-6z"/>',
  separator: '<rect x="8" y="3" width="8" height="18" rx="3"/><path d="M2 6h6m8 0h6M2 18h6m8 0h6M10 9l4 6m0-6-4 6"/>',
  filter: '<path d="M2 7h20l-7 7v7h-6v-7L2 7zM6 3h12"/>',
  pump: '<circle cx="12" cy="12" r="8"/><path d="M2 12h2m16 0h2m-10-5 4 5-4 5z"/>',
  mixing: '<circle cx="12" cy="12" r="5"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5M9 9l6 6"/>',
  manifold:
    '<path d="M3 6h18M3 18h18M5 6v12m5-12v12m4-12v12m5-12v12"/><circle cx="5" cy="12" r="1"/><circle cx="14" cy="12" r="1"/>',
  controller: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M6 9h3m3 0h3m3 0h1M6 15h3m3 0h3m3 0h1"/>',
  gateway: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9 5V2m6 3V2M9 19v3m6-3v3M7 10h10m-10 4h10"/>',
  sensor: '<path d="M10 4a2 2 0 0 1 4 0v10a4 4 0 1 1-4 0zM12 9v7"/><circle cx="12" cy="18" r="1"/>',
  flow_meter: '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M2 12h2m16 0h2M7 12h10m-3-3 3 3-3 3"/>',
  thermostat: '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M12 8v4l3 2"/>',
  valve: '<path d="M3 7l9 5-9 5zM21 7l-9 5 9 5zM12 12V3M8 3h8"/>',
  emitter: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14m5-14v14m5-14v14M5 19v2m14-2v2"/>',
  flame: '<path d="M12 2c2 5 6 7 6 12a6 6 0 1 1-12 0c0-3 2-6 3-8 1 4 3 5 3-4z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="M15 15l5 5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  refresh: '<path d="M20 10a8 8 0 1 0-2 7M20 4v6h-6"/>',
  check: '<path d="M4 12l5 5 11-11"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  warn: '<path d="M12 3l10 18H2zM12 9v5m0 3h.01"/>',
  fault: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3.5h.01"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6"/>',
  edit: '<path d="M4 20l5-1L20 8l-4-4L5 15zM13 7l4 4"/>',
  fit: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/>',
};
// Views that live in their own files (dist/views/*.js) register here. Contract, all members optional except render:
//   render() → page HTML string            after() → runs after the page is in the DOM
//   snapshots → the analytics snapshots the view cannot render without, e.g. ['house']; needHouse() loads them and
//     the page re-renders on arrival (dist/lib/snapshots.js)
//   drawer(over, app) → handles renderDrawer() for this page (selection changes); return nothing
//   click(e) → return true to consume a click before the shared handler
//   actions[name](arg, e, el) → data-action="name:arg" buttons on this page; consumes the click
//   change(e) / input(e) / keydown(e) → return true to consume
//   hover(e, entering) → mouseover / mouseout on this page
//   route(rest) → called with the part of the hash after #<page>/ before the page renders
const VIEWS = {};
// Faults that belong to no room: a boiler fault code, a stale outdoor sensor, an offline collector or gateway, a heat
// meter with no reading. Each {id, device, status, label, since}: status is a key of STATUSES; device is an asset id (null for the collector), since an ISO
// time or null. Labels and thresholds come from view('system').faults. A fault code counts in every mode; staleness and
// connections only in Live mode, and a source that has never reported is not deployed, so its devices are skipped.
// An offline collector or gateway hides the faults downstream of it. Home's heat-source row and the System badge read it.
function systemFaults() {
  const F = view('system').faults;
  if (!F || !model?.signals) return [];
  const out = [],
    hasValue = v => v === true || (typeof v === 'number' && v !== 0) || (typeof v === 'string' && v.trim() !== '');
  const seenAt = id => (mode === 'local' ? (live?.values?.[id]?.time ?? null) : null),
    older = (t, s) => !t || Date.now() - Date.parse(t) > s * 1000,
    src = id => live?.sources?.find(x => x.id === id),
    contact = x => x?.last_contact || x?.last_ok || null;
  if (F.boiler)
    for (const s of model.signals.filter(
      s => s.asset_id === F.boiler.asset_id && F.boiler.roles.includes(s.meta?.role),
    )) {
      const v = val(s.id);
      if (hasValue(v))
        out.push({
          id: 'fault:' + s.id,
          device: s.asset_id,
          status: 'fault',
          label: F.boiler.label + (v === true ? '' : ' ' + v),
          since: seenAt(s.id),
        });
    }
  if (mode !== 'local') return out;
  if (F.collector && (!localAvailable || (live?.backend === 'hosted-sqlite' && !live.collector?.connected))) {
    out.push({
      id: 'fault:collector',
      device: null,
      status: 'down',
      label: localAvailable ? F.collector.unauthorized_label : F.collector.label,
      since: contact(src(F.collector.source_id)),
    });
    return out;
  }
  if (F.outdoor) {
    const s = model.signals.find(s => s.meta?.role === F.outdoor.role),
      d = s && live?.values?.[s.id];
    if (
      s &&
      (!d ||
        d.value == null ||
        ['stale', 'unbound'].includes(d.quality) ||
        older(d.time, F.outdoor.stale_after_seconds))
    )
      out.push({
        id: 'fault:' + s.id,
        device: s.asset_id,
        status: 'stale',
        label: F.outdoor.label,
        since: d?.time ?? null,
      });
  }
  let gatewayDown = false;
  if (F.gateway) {
    const g = src(F.gateway.source_id);
    if (contact(g) && older(contact(g), F.gateway.stale_after_seconds)) {
      gatewayDown = true;
      out.push({
        id: 'fault:' + F.gateway.asset_id,
        device: F.gateway.asset_id,
        status: 'down',
        label: F.gateway.label,
        since: contact(g),
      });
    }
  }
  if (F.meters && !gatewayDown)
    for (const a of model.assets.filter(a => a.kind === F.meters.kind)) {
      const s = model.signals.find(s => s.asset_id === a.id && s.meta?.role === F.meters.role);
      if (s && contact(src(s.source_id)) && val(s.id) === null)
        out.push({
          id: 'fault:' + a.id,
          device: a.id,
          status: 'down',
          label: assetCircuit(a) + ' meter · ' + F.meters.label,
          since: seenAt(s.id),
        });
    }
  return out;
}
// The room selected on Home or Plan. Shared on purpose: switching between the two modes keeps it.
let roomSel = null;
// Hash routes are #<page> or #<page>/<rest>. A view reads <rest> in route(rest) and writes it back with setRoute(rest).
function setRoute(rest) {
  routeRest = rest || '';
  const h = '#' + page + (routeRest ? '/' + routeRest : '');
  if (location.hash !== h) window.history?.replaceState?.(null, '', h);
}
// The sidebar, in groups: the live house, the house as designed, the app. Pages in the live group show equipment and
// readings; a planned house has none, so it opens on Plan. Old hashes redirect to where their content went.
const NAV_GROUPS = [
  {
    live: true,
    items: [
      ['home', 'Home', 'home'],
      ['system', 'System', 'topology'],
      ['history', 'History', 'clock'],
    ],
  },
  {items: [['plan', 'Plan', 'plan']]},
  {items: [['settings', 'Settings', 'settings']]},
];
const nav = NAV_GROUPS.flatMap(g => g.items),
  LIVE_PAGES = NAV_GROUPS.filter(g => g.live).flatMap(g => g.items.map(n => n[0]));
// Houses from config (view 'houses'): each is its own house with its own rooms (a phase of the house snapshot).
const houseList = () => view('houses')?.items || [{id: 'house', name: 'House', phase: 'current', live: true}];
let houseId = (() => {
  try {
    return localStorage.getItem('niagara-house');
  } catch {
    return null;
  }
})();
const curHouse = () => houseList().find(h => h.id === houseId) || houseList()[0];
const REDIRECTS = {
  overview: 'home',
  topology: 'system',
  equipment: 'system/devices',
  events: 'system/events',
  rooms: 'home',
  house: 'plan',
  analytics: 'plan/loss',
  integrations: 'settings',
};
const PAGES = {system: systemPage, history: historyPage, settings: settingsPage};
const SYSTEM_TABS = [
  ['map', 'Schematic'],
  ['devices', 'Devices'],
  ['events', 'Events'],
];
const pageKnown = p => Object.hasOwn(PAGES, p) || Object.hasOwn(VIEWS, p);
// The page's own route handler reads the rest of the hash: #system/<tab>/<selection>, #settings/<panel>, views' route().
function routePage() {
  if (VIEWS[page]?.route) VIEWS[page].route(routeRest);
  else if (page === 'system') systemRoute(routeRest);
  else if (page === 'settings' && routeRest) sourceSelection = routeRest;
}
function resolvePage() {
  if (!curHouse().live && LIVE_PAGES.includes(page)) {
    page = 'plan';
    routeRest = '';
    setRoute('');
  }
  if (pageKnown(page)) return;
  const [p, ...r] = (REDIRECTS[page] ?? 'home').split('/');
  page = p;
  routeRest = r.join('/');
  if (!pageKnown(page)) {
    page = 'system';
    routeRest = '';
  }
  routePage();
  setRoute(routeRest);
}
function systemRoute(rest) {
  const [tab, ...sel] = (rest || '').split('/');
  systemTab = SYSTEM_TABS.some(t => t[0] === tab) ? tab : 'map';
  if (sel.length) selected = sel.join('/') || null;
}
const systemRest = () => (systemTab === 'map' && !selected ? '' : systemTab) + (selected ? '/' + selected : '');
const onSystemMap = () => page === 'system' && systemTab === 'map';
// Data modes never share a store. Simulated values are generated from signal roles, recorded values
// come from one real Viessmann poll keyed by role, and live values come only from /api/signal_states.
const RECORDED = {
  observed_at: '2026-12-21T20:04:00Z',
  source_id: 'viessmann',
  roles: {
    burner_state: true,
    modulation: 10.5,
    burner_hours: 471,
    burner_starts: 778,
    common_supply_temperature: 108.68,
    outdoor_temperature: 45.5,
    gas_daily: 5,
    gas_yearly: 249.2,
  },
};
const SIMULATED_ROLES = {
  burner_state: [true],
  modulation: [12.6],
  burner_hours: [471],
  burner_starts: [778],
  common_supply_temperature: [109.1],
  outdoor_temperature: [45.5],
  supply_temperature: [109.7, 108.8, 92.3],
  return_temperature: [98.8, 95.8, 84.3],
  flow: [3.15, 1.65, 1.1],
  gas_daily: [5],
  gas_yearly: [249.2],
  temperature: [70.8, 68.2, 67.8, 69.4, 70.1, 68.5, 71.2, 72.7],
  setpoint: [71, 69, 68, 69, 70, 69, 71, 73],
  call: [true, true, false, false, false, false, true, false],
  end_switch: [true, true, false, false, false, false, true, false],
};
function simulatedStore(m) {
  const out = {},
    seen = {};
  for (const s of [...(m.signals || [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const role = s.meta?.role,
      values = SIMULATED_ROLES[role];
    if (!values) continue;
    const n = (seen[role] = (seen[role] ?? -1) + 1);
    out[s.id] = values[n % values.length];
  }
  return out;
}
function recordedStore(m) {
  return Object.fromEntries(
    (m.signals || [])
      .filter(s => s.source_id === RECORDED.source_id && Object.hasOwn(RECORDED.roles, s.meta?.role))
      .map(s => [s.id, RECORDED.roles[s.meta.role]]),
  );
}
let actual = {};
let model,
  defaultModel,
  mode = localStorage.getItem('niagara-mode') || 'demo',
  page = location.hash.slice(1).split('/')[0] || 'home',
  systemTab = 'map',
  routeRest = location.hash.slice(1).split('/').slice(1).join('/'),
  range = 24,
  selected = null,
  drawerTab = 'overview',
  query = '',
  typeFilter = 'all',
  stateFilter = 'all',
  roomFilter = 'all',
  roomCircuit = 'all',
  sourceSelection = 'viessmann',
  eventQuery = '',
  eventKind = 'all',
  equipmentGroup = false,
  mapScale = 1,
  mapFocus = false,
  show = {supply: true, return: true, control: false, measurement: false},
  history = {},
  live = null,
  localAvailable = false,
  liveCycles = null,
  liveEvents = [],
  modalOpen = false;
let mock = {};
const asset = id => model.assets.find(a => a.id === id);
const port = id => model.ports.find(a => a.id === id);
const signal = id => model.signals.find(a => a.id === id);
const zone = id => model.zones.find(z => z.id === id);
function val(id) {
  if (id == null) return null;
  if (mode === 'demo' && model?.calculations?.some(p => p.id === id)) calculateDemo();
  if (mode === 'demo') return mock[id] ?? null;
  if (mode === 'snapshot') return actual[id] ?? null;
  const d = live?.values?.[id];
  return d && ['good', 'estimated'].includes(d.quality) ? d.value : null;
}
function quality(id) {
  if (id == null) return 'unbound';
  if (mode === 'demo') return id in mock ? 'simulated' : 'unbound';
  if (mode === 'snapshot') return id in actual ? 'recorded' : 'unbound';
  return live?.values?.[id]?.quality || 'unbound';
}
function segment(items, active, action) {
  return (
    '<div class="seg">' +
    items
      .map(
        ([id, t]) =>
          '<button data-action="' +
          esc(action) +
          ':' +
          esc(id) +
          '" class="' +
          (active === id ? 'active' : '') +
          '">' +
          esc(t) +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
function footText(n, noun) {
  return (n ? '1-' + n : '0') + ' of ' + n + ' ' + noun;
}
function empty(t, sub = '') {
  return '<div class="empty">' + icon('sensor') + '<b>' + esc(t) + '</b>' + esc(sub) + '</div>';
}
function modeLabel() {
  if (mode === 'demo') return '';
  if (mode === 'snapshot')
    return new Date(RECORDED.observed_at).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  return !localAvailable
    ? 'Collector offline'
    : live?.backend === 'hosted-sqlite'
      ? live.collector?.connected
        ? 'Live · Viessmann'
        : 'Awaiting authorization'
      : 'Live · Local';
}
function render() {
  resolvePage();
  const scrollState = {};
  for (const sel of ['.shell', '.map-viewport', '.inventory-table', '.filter-panel', '.drawer-body', '.system-side']) {
    const el = $(sel);
    if (el) scrollState[sel] = [el.scrollLeft, el.scrollTop];
  }
  const focus = document.activeElement;
  const activeId = focus?.tagName === 'INPUT' ? focus.id : null;
  const cursor = activeId ? [focus.selectionStart, focus.selectionEnd] : null;
  const faults = systemFaults();
  document.querySelector('#app').innerHTML =
    '<div class="app ' +
    (selected ? 'inspecting ' : '') +
    (sideCollapsed ? 'side-collapsed' : '') +
    '">' +
    sidebar(faults) +
    '<main class="shell"><div class="content page-' +
    esc(page) +
    '">' +
    (VIEWS[page] ? VIEWS[page].render() : PAGES[page](faults)) +
    '</div></main><div id="overlay"></div></div>';
  if (selected) renderDrawer();
  if (onSystemMap()) setupMap();
  if (page === 'system') setRoute(systemRest());
  VIEWS[page]?.after?.();
  for (const [sel, [left, top]] of Object.entries(scrollState)) {
    const el = $(sel);
    if (el) {
      el.scrollLeft = left;
      el.scrollTop = top;
    }
  }
  if (activeId) {
    const el = document.getElementById(activeId);
    if (el) {
      el.focus({preventScroll: true});
      try {
        el.setSelectionRange(...cursor);
      } catch {}
    }
  }
}
// Collapsed, the sidebar is icons only; the house and data-source pickers stay reachable under their icons. The choice
// is this browser's. The page is not drawn again, so a half-filled form survives.
const SIDE_KEY = 'niagara-sidebar';
let sideCollapsed = localStorage.getItem(SIDE_KEY) === 'collapsed';
function toggleSidebar() {
  sideCollapsed = !sideCollapsed;
  localStorage.setItem(SIDE_KEY, sideCollapsed ? 'collapsed' : 'open');
  const app = $('.app'),
    b = $('.side-toggle'),
    [label, open] = sideToggle();
  app?.classList.toggle('side-collapsed', sideCollapsed);
  b?.setAttribute('aria-label', label);
  b?.setAttribute('title', label);
  b?.setAttribute('aria-expanded', open);
  const refit = () => window.dispatchEvent(new Event('resize'));
  refit();
  app?.addEventListener?.(
    'transitionend',
    e => {
      if (e.target === app) refit();
    },
    {once: true},
  );
}
const sideToggle = () => [sideCollapsed ? 'Expand sidebar' : 'Collapse sidebar', String(!sideCollapsed)];
// The house, the pages, and where the readings come from. On a narrow window the pages become a tab bar at the bottom.
function sidebar(faults) {
  const house = curHouse(),
    live = house.live && mode === 'local',
    option = (v, text, on) =>
      '<option value="' + esc(v) + '" ' + (on ? 'selected' : '') + '>' + esc(text) + '</option>',
    state = modeLabel(),
    modes = [
      ['demo', 'Simulation'],
      ['snapshot', 'Recorded'],
      ['local', 'Live'],
    ],
    [toggle, open] = sideToggle();
  return (
    '<aside class="sidebar"><div class="side-top"><label class="side-house" title="' +
    esc(house.name) +
    '">' +
    icon('logo') +
    '<select id="houseSelect" aria-label="House">' +
    houseList()
      .map(h => option(h.id, h.name, h.id === house.id))
      .join('') +
    '</select></label><button class="icon-btn side-toggle" data-action="sidebar" title="' +
    esc(toggle) +
    '" aria-label="' +
    esc(toggle) +
    '" aria-expanded="' +
    esc(open) +
    '">' +
    icon('sidebar') +
    '</button></div>' +
    '<nav class="side-nav" aria-label="Pages">' +
    NAV_GROUPS.filter(g => house.live || !g.live)
      .map(g => '<div class="nav-group">' + g.items.map(n => navButton(n, faults)).join('') + '</div>')
      .join('') +
    '</nav>' +
    '<div class="side-source"><label title="' +
    esc([modes.find(m => m[0] === mode)?.[1], state].filter(Boolean).join(' · ')) +
    '">' +
    (live && !localAvailable ? icon('fault', 'status-icon') : light(live)) +
    '<span class="side-mode"><select id="modeSelect" aria-label="Data source">' +
    modes.map(([v, text]) => option(v, text, v === mode)).join('') +
    '</select>' +
    (state ? '<span class="source-state">' + esc(state) + '</span>' : '') +
    '</span></label><button class="icon-btn" title="Refresh" aria-label="Refresh" data-action="refresh">' +
    icon('refresh') +
    '</button></div></aside>'
  );
}
// A page in the sidebar; System carries the count of faults that belong to no room.
// The most serious level among some faults.
const worst = faults => (faults.some(f => STATUSES[f.status].level === 'fault') ? 'fault' : 'warn');
function navButton(n, faults = []) {
  const on = page === n[0],
    count = n[0] === 'system' ? faults.length : 0;
  return (
    '<button class="nav ' +
    (on ? 'active' : '') +
    '" data-nav="' +
    esc(n[0]) +
    '" title="' +
    esc([n[1], ...(count ? faults.map(f => f.label) : [])].join(' · ')) +
    '" aria-label="' +
    esc(n[1] + (count ? ' · ' + count + ' ' + (count === 1 ? 'fault' : 'faults') : '')) +
    '" ' +
    (on ? 'aria-current="page"' : '') +
    '>' +
    icon(n[2]) +
    '<span class="nav-text">' +
    esc(n[1]) +
    '</span>' +
    (count ? '<span class="nav-badge ' + esc(worst(faults)) + '">' + count + '</span>' : '') +
    '</button>'
  );
}
function deviceThumb(a, extra = '') {
  return (
    '<span class="device-thumb ' +
    esc(a?.kind || 'sensor') +
    ' ' +
    esc(extra) +
    '">' +
    icon(a?.kind || 'sensor') +
    '</span>'
  );
}
// Composition kernel: views bind to resources and signals; components render reusable projections.
const view = id => (model.views || []).find(v => v.id === id) || {};
const profile = id => (model.interval_profiles || []).find(p => p.id === id) || {};
const circuit = id => (model.circuits || []).find(c => c.asset_id === id || c.id === id);
const circuitLabel = id => circuit(id)?.label || asset(id)?.name || 'Shared';
const zoneSignal = (z, role) => model.signals.find(s => s.zone_id === z.id && s.meta?.role === role)?.id ?? null;
const zoneValue = (z, role) => val(zoneSignal(z, role));
const demand = zs => {
  const known = zs.filter(z => zoneValue(z, 'call') !== null);
  return {total: zs.length, known: known.length, active: known.filter(z => zoneValue(z, 'call') === true).length};
};
function calculateDemo() {
  for (const spec of model.calculations || []) {
    const vs = spec.inputs.map(id => mock[id]);
    if (!vs.every(Number.isFinite)) {
      mock[spec.id] = null;
      continue;
    }
    mock[spec.id] =
      spec.operation === 'difference'
        ? vs[0] - vs[1]
        : spec.operation === 'water_heat'
          ? vs[0] >= 0
            ? 500 * vs[0] * (vs[1] - vs[2])
            : null
          : spec.operation === 'sum'
            ? vs.reduce((a, b) => a + b, 0)
            : null;
  }
}
// A metric row; with asset_id the row selects that device.
function renderMetric(m) {
  const value = signalHtml(m.signal);
  return m.asset_id
    ? '<button class="row" data-select="' +
        esc(m.asset_id) +
        '"><span>' +
        esc(m.label) +
        '</span><b>' +
        value +
        '</b></button>'
    : row(esc(m.label), value);
}
const widgetRenderers = {
  device(w) {
    const a = asset(w.asset_id);
    return (
      '<section class="system-card"><button class="device-title" data-select="' +
      esc(w.asset_id) +
      '">' +
      deviceThumb(a) +
      '<div><h2>' +
      esc(a?.name) +
      '</h2><span>' +
      esc(a?.meta?.model || kindLabel(a?.kind || 'device')) +
      '</span></div>' +
      icon('chevron') +
      '</button><div class="system-data">' +
      w.metrics.map(renderMetric).join('') +
      '</div></section>'
    );
  },
};
// The circuits table beside the schematic. A column's unit sits in its header; only degrees ride on the values.
function projectionTable(w) {
  const rs = (model[w.collection] || []).filter(r => r.signals),
    columnUnit = c => signal(rs.find(r => r.signals[c.role])?.signals[c.role])?.unit;
  return (
    '<section class="system-card"><h3>' +
    esc(w.label) +
    '</h3><table class="table compact circuit-table"><thead><tr><th></th>' +
    w.columns
      .map(
        c =>
          '<th>' +
          esc(c.label) +
          (unitText(columnUnit(c)) === '°' ? '' : ' <small>' + esc(unitText(columnUnit(c))) + '</small>') +
          '</th>',
      )
      .join('') +
    '</tr></thead><tbody>' +
    rs
      .map(r => {
        const d = demand(model.zones.filter(z => z.manifold_id === r.asset_id));
        return (
          '<tr data-select="' +
          esc(r.asset_id) +
          '" class="clickable ' +
          (selected === r.asset_id ? 'selected' : '') +
          '" tabindex="0" role="button"><td><b>' +
          esc(r.label) +
          '</b></td>' +
          w.columns
            .map(
              c =>
                '<td>' +
                (c.role === 'demand'
                  ? (d.known ? esc(d.active) : NONE) + ' / ' + esc(d.total)
                  : signalHtml(r.signals[c.role], true)) +
                '</td>',
            )
            .join('') +
          '</tr>'
        );
      })
      .join('') +
    '</tbody></table></section>'
  );
}
function grafanaBase() {
  const raw = localStorage.getItem('niagara-grafana-url') || live?.collector?.grafana_url || '';
  try {
    const u = new URL(raw, location.origin);
    if (
      !raw ||
      !['http:', 'https:'].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      (location.protocol === 'https:' && u.protocol !== 'https:')
    )
      return null;
    return u.href.replace(/\/$/, '');
  } catch {
    return null;
  }
}
const grafanaDashboard = base =>
  base + '/d/niagara-telemetry/hydronic-telemetry?from=now-' + range + 'h&to=now&theme=' + resolvedTheme();
// Grafana panels appear only when Grafana is configured; its setup lives in Settings.
function grafanaPanels(v) {
  const base = grafanaBase(),
    panels = v.grafana_panels || [];
  if (!base || !panels.length) return '';
  return (
    '<section class="surface grafana-toolbar"><h3>Grafana</h3>' +
    segment(
      [
        [6, '6h'],
        [24, '24h'],
        [168, '7d'],
        [720, '30d'],
      ],
      range,
      'range',
    ) +
    '<a class="link-button" href="' +
    esc(grafanaDashboard(base)) +
    '" target="_blank" rel="noopener noreferrer">Open ↗</a></section><div class="grafana-panels">' +
    panels
      .map(p => {
        const params = new URLSearchParams({
          orgId: '1',
          panelId: String(p.panel_id),
          theme: resolvedTheme(),
          from: 'now-' + range + 'h',
          to: 'now',
        });
        for (const id of p.signal_ids || []) params.append('var-signal', id);
        const src = base + '/d-solo/niagara-telemetry/hydronic-telemetry?' + params;
        return (
          '<iframe class="grafana-panel" title="' +
          esc(p.title) +
          '" src="' +
          esc(src) +
          '" referrerpolicy="no-referrer" loading="lazy"></iframe>'
        );
      })
      .join('') +
    '</div>'
  );
}
// Saves the browser's Grafana URL (blank clears it and falls back to the collector's). No credentials or query parameters.
function saveGrafana(raw) {
  const v = String(raw ?? '').trim();
  if (v) {
    try {
      const u = new URL(v, location.origin);
      if (
        !['http:', 'https:'].includes(u.protocol) ||
        u.username ||
        u.password ||
        u.search ||
        u.hash ||
        (location.protocol === 'https:' && u.protocol !== 'https:')
      )
        throw Error();
      localStorage.setItem('niagara-grafana-url', u.href);
    } catch {
      toast('Invalid Grafana URL');
      return false;
    }
  } else localStorage.removeItem('niagara-grafana-url');
  render();
  toast(v ? 'Grafana URL saved' : 'Grafana URL cleared');
  return true;
}
// Manifold branches follow the connection records, never port naming conventions.
function portsOf(assetId, medium, direction) {
  return assetId
    ? model.ports.filter(
        p =>
          p.asset_id === assetId &&
          (!medium || p.medium === medium) &&
          (!direction || p.direction === direction || p.direction === 'both'),
      )
    : [];
}
function traceBranch(mid, z) {
  const portAsset = id => model.ports.find(p => p.id === id)?.asset_id,
    water = model.connections.filter(c => c.kind === 'supply' || c.kind === 'return'),
    members = [z.valve_id, z.meta?.emitter_id].filter(Boolean);
  const supply = water.find(c => portAsset(c.from_port) === mid && members.includes(portAsset(c.to_port))),
    back = water.find(c => portAsset(c.to_port) === mid && members.includes(portAsset(c.from_port)));
  const links = [];
  if (supply) links.push(supply);
  const seen = new Set();
  let at = supply && portAsset(supply.to_port);
  while (at && at !== mid && !seen.has(at)) {
    seen.add(at);
    const next = water.find(c => portAsset(c.from_port) === at && c !== supply);
    if (!next) break;
    links.push(next);
    at = portAsset(next.to_port);
  }
  const missing = [];
  if (!supply) missing.push('supply takeoff');
  if (!back) missing.push('return');
  if (supply && back && at !== mid) missing.push((asset(at)?.name || at) + ' outlet');
  return {
    supply: supply?.from_port ?? null,
    return: back?.to_port ?? null,
    links: links.map(c => c.id),
    complete: Boolean(supply && back && at === mid),
    missing,
  };
}
function diagram() {
  const layout = view('topology'),
    faulty = new Map(
      systemFaults()
        .filter(f => f.device)
        .map(f => [f.device, STATUSES[f.status].level]),
    ),
    pts = {},
    route = {...layout.routes},
    wires = [],
    nodes = [],
    hl = [],
    groups = [];
  let H = show.control || show.measurement ? layout.expanded_height : layout.height;
  const txt = (x, y, label, cls = 'map-label', anchor = 'middle') =>
    `<text x="${esc(x)}" y="${esc(y)}" class="${esc(cls)}" text-anchor="${esc(anchor)}">${esc(label)}</text>`;
  const r = (x, y, w, h, cls = 'map-device', radius = 4) =>
    `<rect x="${esc(x)}" y="${esc(y)}" width="${esc(w)}" height="${esc(h)}" rx="${esc(radius)}" class="${esc(cls)}"/>`;
  const circ = (x, y, rad, cls) => `<circle cx="${esc(x)}" cy="${esc(y)}" r="${esc(rad)}" class="${esc(cls)}"/>`;
  const mapLight = (x, y, on) => circ(x, y, 3.5, 'map-light' + (on === true ? ' on' : ''));
  const l = (x1, y1, x2, y2, cls = 'map-line') =>
    `<line x1="${esc(x1)}" y1="${esc(y1)}" x2="${esc(x2)}" y2="${esc(y2)}" class="${esc(cls)}"/>`;
  const grp = (id, content, z = false, cls = '') =>
    `<g tabindex="0" role="button" class="diagram-node ${esc(cls)} ${esc((!z && faulty.get(id)) || '')} ${selected === (z ? 'zone:' + id : id) ? 'selected' : ''}" ${z ? 'data-zone' : 'data-select'}="${esc(id)}" aria-label="${esc(z ? zone(id)?.name : asset(id)?.name)}">${content}</g>`;
  const put = (id, x, y) => {
    pts[id] = [x, y];
  };
  const link = (a, b, points) => {
    route[a + '>' + b] = points;
  };
  const glyph = (name, x, y, size = 24) =>
    `<svg x="${x - size / 2}" y="${y - size / 2}" width="${esc(size)}" height="${esc(size)}" viewBox="0 0 24 24" class="map-glyph">${icons[name] || icons.sensor}</svg>`;
  const label = (x, y, name, value) => txt(x, y, name) + (value ? txt(x, y + 16, value, 'map-value') : '');
  const thermometer = (x, y, id, c, alt) =>
    circ(x, y, 7, 'map-sensor ' + c) +
    txt(x, y + 3, 'T', 'map-letter') +
    txt(x, y - 18, amount(val(val(id) === null && alt ? alt : id), '°F'), 'map-value');
  // Reusable glyphs are anchored by a position in a layout resource.
  const glyphs = {
    boiler(n) {
      return (
        r(-47, -55, 95, 176, 'map-boiler', 8) +
        r(-35, -45, 71, 82, 'map-boiler-face', 4) +
        r(-21, 50, 42, 17, 'map-screen', 3) +
        glyph('flame', 0, 0, 30) +
        mapLight(0, 82, val(n.state)) +
        txt(0, 145, n.label)
      );
    },
    separator(n) {
      return (
        r(-25, -86, 51, 172, 'map-sep', 15) +
        l(0, -99, 0, -86) +
        l(0, 86, 0, 102) +
        l(-20, 0, 21, 0, 'map-sep-inner') +
        label(0, 121, n.label, 'Hydraulic separator')
      );
    },
    filter(n) {
      return r(-12, -16, 25, 32, 'map-device', 4) + l(0, 16, 0, 26) + txt(-12, 42, n.label, 'map-small', 'start');
    },
    strainer(n) {
      return r(-12, -10, 24, 20, 'map-device', 3) + l(0, 10, 0, 27) + txt(12, 43, n.label, 'map-small', 'end');
    },
    pump(n) {
      return (
        circ(0, 0, 21, 'map-device') + '<path d="M-10 -9l18 9-18 9Z" class="map-pump"/>' + label(0, 38, n.label, '')
      );
    },
    mixing(n) {
      return (
        r(-41, -72, 82, 190, 'map-device', 7) +
        circ(0, 0, 18, 'map-device') +
        '<path d="M-8 -9l16 9-16 9Z" class="map-pump"/><path d="M-21 101V25H0M0 19V56H25" class="map-glyph"/>' +
        label(0, 143, asset(n.asset_id)?.name || n.label, '')
      );
    },
    flow_meter(n) {
      return (
        r(-14, -12, 28, 24, 'map-device') +
        glyph('flow_meter', 0, 0, 17) +
        txt(0, -18, amount(val(n.metric), signal(n.metric)?.unit), 'map-value')
      );
    },
    sensor(n) {
      return glyph('sensor', 0, 0, 26) + txt(0, -26, n.label);
    },
    gateway(n) {
      return (
        r(-49, -21, 98, 43, 'map-control-device') + glyph('gateway', -33, 0, 22) + txt(10, 3, n.label, 'map-small')
      );
    },
    controller(n) {
      return r(-70, -20, 140, 40, 'map-control-device') + glyph('controller', -48, 0, 24) + txt(13, 4, n.label);
    },
  };
  // Where a fault badge sits on each glyph: its body's top-right corner, in the glyph's own coordinates.
  const faultAt = {
    boiler: [47, -55],
    separator: [25, -86],
    filter: [12, -16],
    strainer: [12, -10],
    pump: [21, -21],
    mixing: [41, -72],
    flow_meter: [14, -12],
    sensor: [10, -12],
    gateway: [49, -21],
    controller: [70, -20],
  };
  const faultBadge = (x, y, level) =>
    `<g class="map-fault ${esc(level)}" transform="translate(${esc(x)} ${esc(y)})"><circle r="8"/><path d="M0 -4v4.5M0 3.2v.3"/></g>`;
  for (const sec of layout.sections || []) groups.push(txt(sec.x, sec.y, sec.label, 'map-section', 'start'));
  for (const div of layout.dividers || []) groups.push(l(...div, 'map-divider'));
  for (const [id, xy] of Object.entries(layout.points || {})) put(id, ...xy);
  const rendered = new Set();
  for (const n of layout.nodes || []) {
    const a = asset(n.asset_id);
    if (!a) continue;
    rendered.add(n.asset_id);
    if (n.layer && !show[n.layer]) continue;
    const renderGlyph = glyphs[n.symbol] || (n => glyph(a.kind, 0, 0, 24) + txt(0, 32, n.label || a.name, 'map-small'));
    nodes.push(
      grp(
        n.asset_id,
        '<g transform="translate(' + esc(n.x) + ' ' + esc(n.y) + ')">' + renderGlyph({...n, signal: n.metric}) + '</g>',
      ),
    );
    if (faulty.has(n.asset_id)) {
      const [dx, dy] = faultAt[n.symbol] || faultAt.sensor;
      hl.push(faultBadge(n.x + dx, n.y + dy, faulty.get(n.asset_id)));
    }
  }
  for (const a of layout.annotations || []) hl.push(thermometer(a.x, a.y, a.signal, a.color, a.fallback));
  // Parallel manifold takeoffs and returns, each actual model connection gets its own path.
  for (const ml of layout.manifolds || []) {
    const c = circuit(ml.circuit_id);
    if (!c) continue;
    const mid = c.asset_id,
      ys = ml.supply_y,
      yr = ml.return_y,
      x0 = ml.x0,
      x1 = ml.x1;
    rendered.add(mid);
    const zs = model.zones.filter(z => z.manifold_id === mid);
    nodes.push(
      grp(
        mid,
        r(x0, ys - 5, x1 - x0, 10, 'map-header supply', 5) +
          r(x0, yr - 5, x1 - x0, 10, 'map-header return', 5) +
          txt(x1, ys - 12, 'Supply', 'map-header-caption', 'end') +
          txt(x1, yr - 12, 'Return', 'map-header-caption', 'end'),
      ),
    );
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i],
        x = zs.length === 1 ? 925 : 703 + ((x1 - 50 - 703) * i) / Math.max(1, zs.length - 1),
        y = (ys + yr) / 2,
        vY = y - 24,
        eY = y + 12,
        sv = x - 10,
        rv = x + 10;
      const br = traceBranch(mid, z);
      if (br.supply) put(br.supply, sv, ys);
      if (br.return) put(br.return, rv, yr);
      for (const p of portsOf(z.valve_id, 'water', 'in')) put(p.id, sv, vY - 11);
      for (const p of portsOf(z.valve_id, 'water', 'out')) put(p.id, sv, vY + 11);
      for (const p of portsOf(z.meta?.emitter_id, 'water', 'in')) put(p.id, sv, eY - 13);
      for (const p of portsOf(z.meta?.emitter_id, 'water', 'out')) put(p.id, rv, eY + 13);
      for (const p of portsOf(z.valve_id, 'control')) put(p.id, p.direction === 'in' ? sv - 13 : sv + 13, vY);
      for (const p of portsOf(z.thermostat_id, 'control')) put(p.id, x, yr + 54);
      if (br.missing.length) groups.push(txt(x, ys - 10, 'Not wired: ' + br.missing.join(', '), 'map-small'));
      const valveClass = val(zoneSignal(z, 'end_switch')) === true ? 'map-valve proven' : 'map-valve';
      nodes.push(
        grp(
          z.valve_id,
          r(sv - 14, vY - 13, 28, 26, 'map-hit', 3) +
            `<path d="M${sv - 7} ${vY - 10}l14 20h-14l14 -20Z M${sv + 7} ${vY}h10v-8" class="${valveClass}"/>`,
        ),
      );
      rendered.add(z.valve_id);
      rendered.add(z.meta.emitter_id);
      rendered.add(z.thermostat_id);
      const emit =
        ml.emitter === 'radiator'
          ? glyph('emitter', x, eY, 35)
          : `<rect x="${x - 23}" y="${eY - 12}" width="46" height="24" rx="3" class="map-floor"/><path d="M${x - 17} ${eY - 6}h34v6h-34v6h34" class="map-line"/>`;
      nodes.push(grp(z.meta.emitter_id, emit, false, val(zoneSignal(z, 'end_switch')) === true ? 'hot' : ''));
      const nm = z.name,
        words = nm.split(' ');
      let a = '',
        b = '';
      for (const q of words) {
        if ((a + ' ' + q).trim().length < 12 && !b) a = (a + ' ' + q).trim();
        else b = (b + ' ' + q).trim();
      }
      // Rooms are the loads at the end of each branch: name and heat call only; their temperatures stay on Home.
      nodes.push(
        grp(
          z.id,
          r(x - 43, yr + 10, 86, 36, 'map-room-bg', 3) +
            mapLight(x - 36, yr + 28, val(zoneSignal(z, 'call'))) +
            txt(x - 28, b ? yr + 25 : yr + 32, a, 'map-zone', 'start') +
            (b ? txt(x - 28, yr + 38, b, 'map-zone', 'start') : ''),
          true,
        ),
      );
      if (show.control) {
        nodes.push(
          grp(z.thermostat_id, glyph('thermostat', x, yr + 64, 20) + txt(x, yr + 84, 'Thermostat', 'map-small')),
        );
        put(z.thermostat_id + '.demand', x, yr + 56);
      }
    }
  }
  // Control and instrumentation layers use their own line style; only displayed when requested.
  if (show.control) {
    for (const ml of layout.manifolds || []) {
      const c = circuit(ml.circuit_id),
        ctrl = layout.nodes?.find(n => n.asset_id === ml.controller);
      if (!c || !ctrl) continue;
      for (const [i, z] of model.zones.filter(z => z.manifold_id === c.asset_id).entries()) {
        const zoneAssets = [z.valve_id, z.thermostat_id].filter(Boolean),
          pa = id => model.ports.find(p => p.id === id)?.asset_id;
        const ends = model.connections
          .filter(e => e.kind === 'control')
          .flatMap(e =>
            zoneAssets.includes(pa(e.from_port)) && pa(e.to_port) === ctrl.asset_id
              ? [e.to_port]
              : zoneAssets.includes(pa(e.to_port)) && pa(e.from_port) === ctrl.asset_id
                ? [e.from_port]
                : [],
          );
        [...new Set(ends)].forEach((port, j, all) =>
          put(port, ctrl.x + (j - (all.length - 1) / 2) * 44 + i * 4, ctrl.y - 20),
        );
      }
    }
  }
  // New equipment without configured map geometry is still inspectable, with typed ports.
  const remaining = model.assets.filter(a => !rendered.has(a.id));
  const visible = remaining.filter(a =>
    model.ports.some(
      p =>
        p.asset_id === a.id &&
        model.connections.some(e => show[e.kind] && (e.from_port === p.id || e.to_port === p.id)),
    ),
  );
  if (visible.length) {
    const start = H + 40;
    groups.push(txt(32, start, 'Unpositioned equipment', 'map-section', 'start'));
    for (const [i, a] of visible.entries()) {
      const x = 125 + (i % 7) * 165,
        y = start + 95 + Math.floor(i / 7) * 100;
      nodes.push(
        grp(
          a.id,
          r(x - 72, y - 30, 144, 60, 'map-device') +
            glyph(a.kind, x, y - 8, 24) +
            txt(x, y + 20, a.name.slice(0, 24), 'map-small'),
        ),
      );
      const ps = model.ports.filter(p => p.asset_id === a.id);
      for (const [j, p] of ps.entries())
        put(p.id, x + (p.direction === 'out' ? 72 : -72), y - 20 + (j * 40) / Math.max(1, ps.length - 1));
    }
    H = start + 140 + Math.floor((visible.length - 1) / 7) * 100;
  }
  // Map each stored connection using explicit port coordinates; unknown endpoints remain inspectable.
  let unresolved = 0;
  const connected = selected
    ? selected.startsWith('zone:')
      ? [
          zone(selected.slice(5))?.valve_id,
          zone(selected.slice(5))?.thermostat_id,
          zone(selected.slice(5))?.meta.emitter_id,
        ]
      : [selected]
    : [];
  for (const e of model.connections) {
    if (!show[e.kind]) continue;
    const a = pts[e.from_port],
      b = pts[e.to_port];
    if (!a || !b) {
      unresolved++;
      continue;
    }
    let extras = route[e.from_port + '>' + e.to_port];
    if (!extras) {
      extras =
        a[0] === b[0] || a[1] === b[1]
          ? []
          : e.kind === 'control' || e.kind === 'measurement'
            ? [
                [a[0], (a[1] + b[1]) / 2],
                [b[0], (a[1] + b[1]) / 2],
              ]
            : [
                [(a[0] + b[0]) / 2, a[1]],
                [(a[0] + b[0]) / 2, b[1]],
              ];
    }
    const p = [a, ...extras, b],
      d = p.map((v, i) => (i ? 'L' : 'M') + v.join(' ')).join(' '),
      adj = connected.includes(port(e.from_port)?.asset_id) || connected.includes(port(e.to_port)?.asset_id);
    wires.push(
      `<path d="${esc(d)}" class="map-edge ${esc(e.kind)} ${e.provisional ? 'provisional' : ''} ${mapFocus && connected.length && !adj ? 'dim' : ''}" marker-end="url(#arrow-${esc(e.kind)})"/><path d="${esc(d)}" class="map-edge-hit" data-edge="${esc(e.id)}" tabindex="0" role="button" aria-label="Edit ${esc(e.kind)} connection"><title>${esc(e.from_port)} → ${esc(e.to_port)}</title></path>`,
    );
  }
  const colors = {supply: 'var(--heat)', return: 'var(--cool)', control: 'var(--wire)', measurement: 'var(--wire)'};
  return `<svg id="hydronicSvg" viewBox="${esc(layout.x0 || 0)} 0 ${esc((layout.width || 1240) - (layout.x0 || 0))} ${esc(H)}" class="hydraulic-diagram" role="img" aria-label="Hydronic system map"><defs>${Object.entries(
    colors,
  )
    .map(
      ([k, c]) =>
        `<marker id="arrow-${esc(k)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 1l9 4-9 4Z" fill="${esc(c)}"/></marker>`,
    )
    .join(
      '',
    )}</defs>${groups.join('')}${wires.join('')}${nodes.join('')}${hl.join('')}${unresolved ? txt(1204, H - 14, unresolved + ' unmapped endpoints', 'map-small', 'end') : ''}</svg>`;
}
// ===== System: what the equipment is doing. Level 1 is the schematic with the boiler and circuits beside it; Devices
// and Events are sub-views (#system/devices, #system/events). A selection opens the device's side detail.
function systemPage(faults = systemFaults()) {
  calculateDemo();
  return (
    '<div class="system-page"><div class="page-bar"><div class="tabs" role="tablist">' +
    SYSTEM_TABS.map(
      ([id, t]) =>
        '<button role="tab" aria-selected="' +
        (systemTab === id) +
        '" data-action="system-tab:' +
        esc(id) +
        '" class="' +
        (systemTab === id ? 'active' : '') +
        '">' +
        esc(t) +
        '</button>',
    ).join('') +
    '</div></div><div class="system-body">' +
    (systemTab === 'devices' ? devicesView() : systemTab === 'events' ? eventsView() : mapView(faults)) +
    '</div></div>'
  );
}
// Signals the schematic page already shows: the boiler card, the circuits table, and the drawing's readings.
function pageSignals() {
  if (!onSystemMap()) return new Set();
  const v = view('system'),
    t = view('topology');
  return new Set(
    [
      ...(v.summary || []).flatMap(w => (w.metrics || []).map(m => m.signal)),
      ...(v.table ? (model[v.table.collection] || []).flatMap(r => v.table.columns.map(c => r.signals?.[c.role])) : []),
      ...(t.annotations || []).flatMap(a => [a.signal, a.fallback]),
      ...(t.nodes || []).flatMap(n => [n.metric, n.state]),
    ].filter(Boolean),
  );
}
function faultList(faults) {
  return faults.length
    ? '<section class="system-card fault-card ' +
        esc(worst(faults)) +
        '"><h3>Faults</h3>' +
        faults
          .map(
            f =>
              '<button class="fault-row" ' +
              (f.device ? 'data-select="' + esc(f.device) + '"' : 'data-nav="settings"') +
              '>' +
              statusHtml(f.status, f.label, f.since) +
              '</button>',
          )
          .join('') +
        '</section>'
    : '';
}
function mapView(faults) {
  const v = view('system'),
    layer = (k, t) =>
      '<label class="filter-option"><i class="edge-mark ' +
      esc(k) +
      '"></i><span>' +
      esc(t) +
      '</span><input type="checkbox" class="switch" data-layer="' +
      esc(k) +
      '" ' +
      (show[k] ? 'checked' : '') +
      '></label>';
  return (
    '<div class="system-map"><aside class="system-side">' +
    faultList(faults) +
    (v.summary || []).map(w => widgetRenderers[w.kind]?.(w) || '').join('') +
    (v.table ? projectionTable(v.table) : '') +
    '<section class="system-card map-layers"><h3>Layers</h3>' +
    layer('supply', 'Supply') +
    layer('return', 'Return') +
    layer('control', 'Controls') +
    layer('measurement', 'Instrumentation') +
    '<label class="filter-option"><i class="edge-mark none"></i><span>Focus</span><input type="checkbox" class="switch" id="mapFocus" ' +
    (mapFocus ? 'checked' : '') +
    '></label><div class="map-key"><span><i class="edge-mark dotted"></i>Provisional</span><span><i class="key-sensor">T</i>Water °F</span></div><button class="link-button" data-action="add-edge">' +
    icon('plus', 'small-icon') +
    'Add connection</button></section></aside><section class="map-main"><div class="map-viewport" id="mapViewport">' +
    diagram() +
    '</div><div class="map-zoom"><button class="icon-btn" aria-label="Fit" title="Fit" data-action="graph-fit">' +
    icon('fit') +
    '</button><button class="icon-btn" aria-label="Zoom in" title="Zoom in" data-action="zoom-in">' +
    icon('plus') +
    '</button><span id="mapScaleLabel">' +
    Math.round(mapScale * 100) +
    '%</span><button class="icon-btn" aria-label="Zoom out" title="Zoom out" data-action="zoom-out">' +
    icon('minus') +
    '</button></div></section></div>'
  );
}
const MAP_MIN_PX = 880; // narrower than this the schematic scrolls instead of shrinking
function mapFitScale(view) {
  const room = Math.max(1, (view?.clientWidth || MAP_MIN_PX) - 18);
  return room < MAP_MIN_PX ? Math.max(0.35, room / MAP_MIN_PX) : 1;
}
function setupMap(fit = false) {
  const svg = $('#hydronicSvg'),
    view = $('#mapViewport');
  if (!svg || !view) return;
  if (fit || (view.clientWidth < MAP_MIN_PX && mapScale === 1)) mapScale = mapFitScale(view);
  const width = Math.max(MAP_MIN_PX, view.clientWidth - 18) * mapScale;
  svg.style.width = width + 'px';
  $('#mapScaleLabel').textContent = Math.round(mapScale * 100) + '%';
  if (fit) {
    view.scrollLeft = 0;
    view.scrollTop = 0;
  }
  let drag = null;
  view.onpointerdown = e => {
    if (e.button !== 0 || e.target.closest('[data-select],[data-zone],[data-edge]')) return;
    drag = {x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop};
    view.setPointerCapture(e.pointerId);
    view.classList.add('dragging');
  };
  view.onpointermove = e => {
    if (!drag) return;
    view.scrollLeft = drag.l + drag.x - e.clientX;
    view.scrollTop = drag.t + drag.y - e.clientY;
  };
  view.onpointerup = view.onpointercancel = () => {
    drag = null;
    view.classList.remove('dragging');
  };
  view.onwheel = e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    mapScale = Math.max(mapFitScale(view), Math.min(2.5, mapScale * (e.deltaY < 0 ? 1.1 : 0.9)));
    svg.style.width = Math.max(MAP_MIN_PX, view.clientWidth - 18) * mapScale + 'px';
    $('#mapScaleLabel').textContent = Math.round(mapScale * 100) + '%';
  };
}
function kindLabel(k) {
  return k.replaceAll('_', ' ').replace(/^./, x => x.toUpperCase());
}

function filterHead(title, content) {
  return '<section class="filter-group"><h3>' + esc(title) + '</h3>' + content + '</section>';
}
function radioFilter(name, value, active, label, count) {
  return (
    '<label class="filter-option' +
    (count === 0 ? ' zero' : '') +
    '"><input type="radio" name="' +
    esc(name) +
    '" value="' +
    esc(value) +
    '" ' +
    (value === active ? 'checked' : '') +
    '><span>' +
    esc(label) +
    (count === undefined ? '' : ' <span class="filter-count">(' + esc(count) + ')</span>') +
    '</span></label>'
  );
}
function searchFilter(id, value, placeholder) {
  return (
    '<label class="search filter-search">' +
    icon('search') +
    '<input id="' +
    esc(id) +
    '" value="' +
    esc(value) +
    '" placeholder="' +
    esc(placeholder) +
    '" aria-label="' +
    esc(placeholder) +
    '"></label>'
  );
}
// A device's status is its fault's, else its best signal's; null for a device that has no signals.
function assetStatus(a) {
  const fault = systemFaults().find(f => f.device === a.id);
  if (fault) return fault.status;
  const all = model.signals
    .filter(s => s.asset_id === a.id)
    .map(s => (val(s.id) !== null ? 'ok' : qualityStatus(quality(s.id))));
  return all.length ? ['ok', 'stale', 'fault', 'unknown'].find(s => all.includes(s)) : null;
}
function assetCircuit(a) {
  const z = model.zones.find(z => [z.valve_id, z.thermostat_id, z.meta.emitter_id].includes(a.id));
  return z
    ? circuitLabel(z.manifold_id)
    : (model.circuits || []).find(c => c.members?.includes(a.id))?.label || 'Shared';
}
function equipmentList() {
  const q = query.toLowerCase();
  return model.assets
    .filter(a =>
      [a.name, a.kind, a.id, a.meta.model, assetCircuit(a)].some(v =>
        String(v || '')
          .toLowerCase()
          .includes(q),
      ),
    )
    .filter(a => typeFilter === 'all' || a.kind === typeFilter)
    .filter(a => stateFilter === 'all' || (assetStatus(a) || 'none') === stateFilter);
}
function equipmentRows() {
  let as = equipmentList();
  if (equipmentGroup)
    as = [...as].sort((a, b) => assetCircuit(a).localeCompare(assetCircuit(b)) || a.name.localeCompare(b.name));
  let last = '';
  return (
    as
      .map(a => {
        const ss = model.signals.filter(s => s.asset_id === a.id && val(s.id) !== null),
          sample = ss.find(s => s.meta?.role === 'burner_state') || ss.find(s => s.data_type === 'number') || ss[0],
          status = assetStatus(a),
          group =
            equipmentGroup && last !== assetCircuit(a)
              ? '<tr class="group-row"><td colspan="6">' + esc(assetCircuit(a)) + '</td></tr>'
              : '';
        last = assetCircuit(a);
        return (
          group +
          '<tr tabindex="0" role="button" class="clickable ' +
          (selected === a.id ? 'selected' : '') +
          '" data-select="' +
          esc(a.id) +
          '"><td><div class="t-name">' +
          deviceThumb(a) +
          '<span>' +
          esc(a.name) +
          '</span></div></td><td>' +
          esc(kindLabel(a.kind)) +
          '</td><td>' +
          esc(assetCircuit(a)) +
          '</td><td>' +
          (status ? statusHtml(status) : NONE) +
          '</td><td>' +
          esc(a.meta.model || NONE) +
          '</td><td>' +
          (sample ? signalHtml(sample.id) : NONE) +
          '</td></tr>'
        );
      })
      .join('') || '<tr><td colspan="6">' + empty('No matching devices') + '</td></tr>'
  );
}
function devicesView() {
  const kinds = [...new Set(model.assets.map(a => a.kind))];
  return (
    '<div class="workspace-split"><aside class="filter-panel">' +
    searchFilter('equipSearch', query, 'Search devices') +
    filterHead(
      'View',
      '<label class="filter-option"><span>Group by circuit</span><input type="checkbox" class="switch" id="equipGroup" ' +
        (equipmentGroup ? 'checked' : '') +
        '></label>',
    ) +
    filterHead(
      'Status',
      radioFilter('assetState', 'all', stateFilter, 'All', model.assets.length) +
        [...Object.entries(STATUSES).map(([k, s]) => [k, s.word]), ['none', 'No signals']]
          .map(([k, word]) =>
            radioFilter(
              'assetState',
              k,
              stateFilter,
              word,
              model.assets.filter(a => (assetStatus(a) || 'none') === k).length,
            ),
          )
          .join(''),
    ) +
    filterHead(
      'Type',
      radioFilter('assetType', 'all', typeFilter, 'All') +
        kinds
          .map(k =>
            radioFilter('assetType', k, typeFilter, kindLabel(k), model.assets.filter(a => a.kind === k).length),
          )
          .join(''),
    ) +
    '<button class="link-button clear-filters" data-action="clear-equipment">Clear filters</button></aside><section class="inventory"><div class="table-wrap inventory-table"><table class="table"><thead><tr><th>Name</th><th>Type</th><th>Circuit</th><th>Status</th><th>Model</th><th>Reading</th></tr></thead><tbody id="equipRows">' +
    equipmentRows() +
    '</tbody></table></div><div class="table-foot" id="equipFoot">' +
    esc(footText(equipmentList().length, 'devices')) +
    '</div></section></div>'
  );
}
// ===== History: how the boiler did over days and weeks. Burner cycles from the interval profile; Grafana panels only
// when Grafana is configured.
function historyPage() {
  const v = view('history'),
    p = profile(v.interval_profile),
    sum = mode === 'local' ? liveCycles?.summary : null,
    hours = sum?.hours ?? v.window_hours,
    win = hours ? (hours % 24 ? fmt(hours, 0) + ' h' : fmt(hours / 24, 0) + ' d') : NONE,
    life =
      mode === 'local' && val(v.hours_signal) !== null && val(p.counter_signal) > 0
        ? fmt((val(v.hours_signal) * 60) / val(p.counter_signal))
        : NONE,
    stat = (label, value, unit = '') =>
      '<div><span>' +
      esc(label) +
      '</span><b>' +
      esc(value) +
      (unit && value !== NONE ? ' <small>' + esc(unit) + '</small>' : '') +
      '</b></div>';
  return (
    '<div class="history-page"><div class="page-bar"><h1>History</h1></div><section class="surface"><div class="panel-line"><h3>' +
    esc(p.label || 'Burner') +
    ' cycles</h3></div><div class="trend-metrics">' +
    stat('Average burn · lifetime', life, 'min') +
    stat('Average burn · ' + win, fmt(sum?.avg_minutes), 'min') +
    stat(
      'Under ' + (p.short_seconds ? fmt(p.short_seconds / 60, 0) : NONE) + ' min · ' + win,
      fmt(sum?.short_cycles, 0),
    ) +
    stat(
      'Gas today',
      amount(val(v.gas_signal), signal(v.gas_signal)?.unit, null, true).split(' ')[0],
      signal(v.gas_signal)?.unit,
    ) +
    '</div>' +
    (mode === 'local' && liveCycles?.cycles?.length
      ? '<div class="table-wrap"><table class="table"><thead><tr><th>Start</th><th>Duration</th><th>Quality</th></tr></thead><tbody>' +
        liveCycles.cycles
          .slice(0, v.cycle_rows || liveCycles.cycles.length)
          .map(
            c =>
              '<tr><td>' +
              esc(new Date(c.start_time).toLocaleString()) +
              '</td><td>' +
              esc(fmt(c.duration_seconds == null ? null : c.duration_seconds / 60)) +
              ' min</td><td>' +
              esc(c.completeness ? kindLabel(c.completeness) : NONE) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table></div>'
      : empty('No cycles')) +
    '</section>' +
    grafanaPanels(v) +
    '</div>'
  );
}
function demoEvents() {
  const zs = model.zones || [],
    burner = (model.signals || []).find(s => s.meta?.role === 'burner_state')?.id;
  return [
    [zs[0], 'call', true],
    [zs[0], 'end_switch', true],
    [null, burner, true],
    [zs[1], 'call', false],
  ]
    .map(([z, r, state]) => ({time: 'Sample', signal_id: z ? zoneSignal(z, r) : r, state, kind: 'transition'}))
    .filter(e => e.signal_id);
}
function eventDevice(e) {
  const s = signal(e.signal_id);
  return s?.zone_id
    ? {name: zone(s.zone_id)?.name, zone: s.zone_id}
    : s?.asset_id
      ? {name: asset(s.asset_id)?.name, asset: s.asset_id}
      : {name: ''};
}
function eventList() {
  return (mode === 'local' ? liveEvents : mode === 'demo' ? demoEvents() : []).filter(
    e =>
      (eventKind === 'all' || e.kind === eventKind) &&
      [e.signal_id, signal(e.signal_id)?.label, eventDevice(e).name, e.kind, String(e.state)].some(v =>
        String(v || '')
          .toLowerCase()
          .includes(eventQuery.toLowerCase()),
      ),
  );
}
const eventState = e =>
  typeof e.state === 'boolean' ? stateHtml(signal(e.signal_id)?.meta?.role, e.state) : esc(e.state);
function eventRows() {
  return (
    eventList()
      .map(e => {
        const d = eventDevice(e);
        return (
          '<tr ' +
          (d.zone || d.asset
            ? 'class="clickable" tabindex="0" role="button" data-' +
              (d.zone ? 'zone' : 'select') +
              '="' +
              esc(d.zone || d.asset) +
              '"'
            : '') +
          '><td>' +
          esc(e.time === 'Sample' ? 'Sample' : new Date(e.time).toLocaleString()) +
          '</td><td><div class="t-name">' +
          esc(d.name || NONE) +
          '</div></td><td>' +
          esc(signal(e.signal_id)?.label || e.signal_id) +
          '</td><td>' +
          esc(kindLabel(e.kind)) +
          '</td><td>' +
          eventState(e) +
          '</td><td>' +
          (e.details?.gap ? 'Gap' : NONE) +
          '</td></tr>'
        );
      })
      .join('') || '<tr><td colspan="6">' + empty('No events') + '</td></tr>'
  );
}
function eventsView() {
  return (
    '<div class="workspace-split"><aside class="filter-panel">' +
    searchFilter('eventSearch', eventQuery, 'Search events') +
    filterHead(
      'Type',
      radioFilter('eventKind', 'all', eventKind, 'All') +
        radioFilter('eventKind', 'transition', eventKind, 'State transition') +
        radioFilter('eventKind', 'counter_reset', eventKind, 'Counter reset') +
        radioFilter('eventKind', 'unobserved_start', eventKind, 'Unobserved start'),
    ) +
    '<button class="link-button clear-filters" data-action="clear-events">Clear filters</button></aside><section class="inventory"><div class="table-wrap inventory-table"><table class="table"><thead><tr><th>Time</th><th>Device</th><th>Signal</th><th>Event</th><th>State</th><th>Quality</th></tr></thead><tbody id="eventRows">' +
    eventRows() +
    '</tbody></table></div><div class="table-foot" id="eventFoot">' +
    esc(footText(eventList().length, 'events')) +
    '</div></section></div>'
  );
}
// ===== Settings: where the data comes from. Source panels come from configuration; Grafana and the model export are
// built in. #settings/<panel> selects one.
function sourceStatus(panel, source, hosted, c) {
  if (source.last_error) return 'Attention';
  switch (panel.status) {
    case 'oauth':
      return hosted ? (c.connected ? 'Authorized' : 'Disconnected') : source.last_ok ? 'Connected' : 'Not configured';
    case 'connection':
      return source.last_ok ? 'Connected' : 'Not configured';
    case 'storage':
      return localAvailable ? 'Connected' : 'Unavailable';
    default:
      return 'Planned';
  }
}
const sourceActionRenderers = {
  oauth({hosted, c, err}) {
    return hosted
      ? {
          fields:
            '<div class="setting-field"><label>Redirect URI</label><div class="copy-field"><code>' +
            esc(location.origin + '/api/oauth/callback') +
            '</code><button class="btn" data-action="copy-redirect">Copy</button></div></div>' +
            (err && err !== 'connected'
              ? '<div class="source-error">' +
                statusHtml(
                  'fault',
                  err === 'failed'
                    ? 'OAuth exchange failed'
                    : err === 'invalid'
                      ? 'Authorization expired'
                      : 'Authorization incomplete',
                ) +
                '</div>'
              : ''),
          actions:
            '<a class="btn primary" href="/api/oauth/start" target="_top">' +
            (c.connected ? 'Reconnect' : 'Connect Viessmann') +
            '</a>',
        }
      : {
          fields:
            '<div class="setting-field"><label>Authorize on NAS</label><code class="code-block">docker compose run --rm --no-deps collector python oauth.py</code></div>',
          actions: '',
        };
  },
  poll({hosted, c}) {
    return {
      fields: '',
      actions: hosted
        ? '<button class="btn" ' + (!c.connected ? 'disabled' : '') + ' data-action="poll-now">Poll now</button>'
        : '',
    };
  },
};
const SETTINGS_PANELS = [
  ['grafana', 'Grafana', 'analytics'],
  ['model', 'Model', 'database'],
  ['appearance', 'Appearance', 'settings'],
  ['key', 'Key', 'info'],
];
const OK_STATES = ['Connected', 'Authorized', 'Configured'];
// Radiators with no rating in the model: configuration still to enter, so it is listed here and not on Home or Plan.
function unsizedRadiators() {
  return model.zones.flatMap(z => {
    const em = zoneEmitter(z.id);
    return (em?.meta?.plan?.units || []).map((u, i) => ({zone: z, index: i, u})).filter(x => !x.u.rating?.type);
  });
}
function unsizedRows() {
  const by = {};
  for (const x of unsizedRadiators()) (by[x.zone.id] || (by[x.zone.id] = {zone: x.zone, n: 0})).n++;
  const list = Object.values(by);
  return (
    row(
      'Radiators without size',
      esc(
        fmt(
          list.reduce((a, x) => a + x.n, 0),
          0,
        ),
      ),
    ) +
    list
      .map(x => {
        const r = hHouse() ? roomOfZone(x.zone.id) : null;
        return row(
          '<a href="#plan' + (r ? '/' + esc(r.id) : '') + '">' + esc(x.zone.name) + '</a>',
          esc(fmt(x.n, 0)),
          'sub',
        );
      })
      .join('')
  );
}
function settingsPage() {
  const hosted = live?.backend === 'hosted-sqlite',
    c = live?.collector || {},
    err = new URLSearchParams(location.search).get('oauth'),
    panels = (model.source_panels || []).map(p => {
      const source = live?.sources?.find(s => s.id === p.source_id) || {};
      return {...p, source, statusText: sourceStatus(p, source, hosted, c)};
    }),
    builtins = SETTINGS_PANELS.map(([id, label, ic]) => ({
      id,
      label,
      icon: ic,
      builtin: true,
      source: {},
      statusText: id === 'grafana' ? (grafanaBase() ? 'Configured' : 'Not configured') : '',
    })),
    active = [...panels, ...builtins].find(s => s.id === sourceSelection) || panels[0] || builtins[0];
  const mark = t => (t === 'Attention' ? icon('fault', 'status-icon') : t ? light(OK_STATES.includes(t)) : ''),
    status = t =>
      t === 'Attention' ? statusHtml('fault', t) : t ? '<span class="state">' + mark(t) + esc(t) + '</span>' : '',
    item = s =>
      '<button class="source-nav-item ' +
      (active.id === s.id ? 'active' : '') +
      '" data-action="source:' +
      esc(s.id) +
      '">' +
      icon(s.icon) +
      '<span>' +
      esc(s.label) +
      '</span>' +
      mark(s.statusText) +
      '</button>';
  let body;
  if (active.id === 'grafana') {
    const stored = localStorage.getItem('niagara-grafana-url') || '',
      collector = live?.collector?.grafana_url || '',
      base = grafanaBase();
    body =
      row('Source', stored ? 'Browser' : collector ? 'Collector' : NONE) +
      '<div class="setting-field"><label for="grafanaUrl">URL</label><div class="copy-field"><input id="grafanaUrl" value="' +
      esc(stored) +
      '" placeholder="' +
      esc(collector || 'https://') +
      '" spellcheck="false" autocomplete="off"><button class="btn" data-action="grafana-save">Save</button></div></div>' +
      row('Panels', esc(fmt((view('history').grafana_panels || []).length, 0))) +
      '<div class="setting-actions">' +
      (stored ? '<button class="btn" data-action="grafana-clear">Clear</button>' : '') +
      (base
        ? '<a class="btn" href="' +
          esc(grafanaDashboard(base)) +
          '" target="_blank" rel="noopener noreferrer">Open ↗</a>'
        : '') +
      '</div>';
  } else if (active.id === 'model') {
    const n = k => fmt((model[k] || []).length, 0);
    body =
      row('Assets', esc(n('assets'))) +
      row('Connections', esc(n('connections'))) +
      row('Provisional connections', esc(fmt(model.connections.filter(e => e.provisional).length, 0))) +
      row('Signals', esc(n('signals'))) +
      row('Zones', esc(n('zones'))) +
      unsizedRows() +
      '<div class="setting-actions"><button class="btn primary" data-action="export-model">' +
      icon('download', 'small-icon') +
      'Export JSON</button></div>';
  } else if (active.id === 'appearance')
    body =
      '<div class="setting-field"><label>Theme</label>' +
      segment(
        [
          ['system', 'System'],
          ['light', 'Light'],
          ['dark', 'Dark'],
        ],
        themeChoice(),
        'theme',
      ) +
      '</div>';
  else if (active.id === 'key') body = keyHtml();
  else {
    const context = {
      ...active.source,
      collector: c,
      signal_count: model.signals.filter(s => s.source_id === active.source_id).length,
      zone_count: model.zones.length,
      engine: hosted ? 'Cloudflare D1 / SQLite' : live?.backend === 'timescaledb' ? 'PostgreSQL / TimescaleDB' : NONE,
      collection: hosted ? (c.background ? 'Background' : 'Dashboard open') : 'Local service',
    };
    const fields = active.fields
      .map(f => {
        const raw = f.asset_id
          ? asset(f.asset_id)?.name
          : (f.value ?? f.value_from?.split('.').reduce((v, k) => v?.[k], context));
        return row(
          esc(f.label),
          esc(
            f.format === 'date' && raw
              ? new Date(raw).toLocaleString()
              : f.format === 'number'
                ? fmt(raw, 0)
                : (raw ?? NONE),
          ),
        );
      })
      .join('');
    const extras = (active.actions || []).map(k => sourceActionRenderers[k]?.({hosted, c, err, panel: active}) || {});
    const renderExtras = part => extras.map(x => x[part] || '').join('');
    body =
      fields +
      renderExtras('fields') +
      (active.source.last_error
        ? '<div class="source-error">' + statusHtml('fault', active.source.last_error) + '</div>'
        : '') +
      '<div class="setting-actions">' +
      renderExtras('actions') +
      '</div>';
  }
  return (
    '<div class="workspace-split source-workspace"><aside class="filter-panel source-nav"><h3>Data sources</h3>' +
    panels.map(item).join('') +
    '<div class="section-rule"></div>' +
    builtins.map(item).join('') +
    '</aside><section class="source-settings"><div class="inventory-toolbar"><h1>' +
    esc(active.label) +
    '</h1>' +
    status(active.statusText) +
    '</div><div class="settings-box">' +
    body +
    '</div></section></div>'
  );
}
function renderDrawer() {
  const over = $('#overlay'),
    app = $('.app');
  if (VIEWS[page]?.drawer) {
    VIEWS[page].drawer(over, app);
    return;
  }
  if (page === 'system') setRoute(systemRest());
  $$('tr.selected,button.selected').forEach(e => e.classList.remove('selected'));
  $$('.diagram-node.selected').forEach(e => e.classList.remove('selected'));
  if (!selected) {
    over.innerHTML = '';
    app?.classList.remove('inspecting');
    if (onSystemMap()) requestAnimationFrame(() => setupMap());
    if (onSystemMap() && mapFocus && $('#mapViewport')) {
      $('#mapViewport').innerHTML = diagram();
      setupMap();
    }
    if (H3) H3.update();
    return;
  }
  if (/^(el|room):/.test(selected)) {
    selected = null;
    over.innerHTML = '';
    app?.classList.remove('inspecting');
    return;
  }
  const isZone = selected.startsWith('zone:'),
    z = isZone ? zone(selected.slice(5)) : null,
    a = isZone ? null : asset(selected);
  if (!z && !a) {
    selected = null;
    over.innerHTML = '';
    app?.classList.remove('inspecting');
    return;
  }
  app?.classList.add('inspecting');
  for (const t of $$('[data-select],[data-zone]')) {
    if ((isZone && t.dataset.zone === z.id) || (!isZone && t.dataset.select === a.id)) t.classList.add('selected');
  }
  const id = isZone ? z.id : a.id,
    name = isZone ? z.name : a.name,
    signals = model.signals.filter(s => (isZone ? s.zone_id === id : s.asset_id === id));
  const ids = isZone ? [z.valve_id, z.thermostat_id, z.meta.emitter_id] : [id],
    ports = model.ports.filter(p => ids.includes(p.asset_id)),
    edges = model.connections.filter(e => ports.some(p => p.id === e.from_port || p.id === e.to_port));
  const link = id =>
    '<button class="link-button" data-select="' + esc(id) + '">' + esc(asset(id)?.name || NONE) + '</button>';
  // Details open on the device's faults (the schematic lists them beside the drawing) and close on its recent events.
  // Fault codes read as faults, and on the schematic the readings already beside it or on the drawing stay out of the
  // side detail, so no number appears twice; the Signals tab lists every one.
  const faults = isZone || onSystemMap() ? [] : systemFaults().filter(f => f.device === id),
    faultSection = faults.length
      ? '<div class="drawer-section"><h3>Faults</h3>' +
        faults.map(f => '<div class="row">' + statusHtml(f.status, f.label, f.since) + '</div>').join('') +
        '</div>'
      : '';
  const recent = (mode === 'local' ? liveEvents : mode === 'demo' ? demoEvents() : [])
      .filter(e => signals.some(s => s.id === e.signal_id))
      .slice(0, view('system').recent_events || 0),
    recentSection = recent.length
      ? '<div class="drawer-section"><h3>Recent events</h3>' +
        recent
          .map(e =>
            row(
              esc(e.time === 'Sample' ? 'Sample' : new Date(e.time).toLocaleString()) +
                ' · ' +
                esc(signal(e.signal_id)?.label || e.signal_id),
              eventState(e),
            ),
          )
          .join('') +
        '</div>'
      : '';
  let body = '';
  if (drawerTab === 'ports') {
    body =
      '<div class="drawer-section"><div class="panel-line"><h3>Connections</h3><button class="link-button" data-action="add-edge">Add</button></div>' +
      (edges.length
        ? edges
            .map(e => {
              const p = port(e.from_port),
                q = port(e.to_port);
              const outward = ids.includes(p?.asset_id),
                remote = outward ? q : p,
                local = outward ? p : q;
              return (
                '<div class="connection-row"><i class="edge-mark ' +
                esc(e.kind) +
                '"></i><div><b>' +
                esc(local?.name || local?.id) +
                '</b><span>' +
                link(remote?.asset_id) +
                ' · ' +
                esc(remote?.name || remote?.id) +
                '</span><small>' +
                esc(kindLabel(e.kind)) +
                (e.provisional ? ' · Provisional' : '') +
                '</small></div><button class="icon-btn" title="Edit connection" data-edge="' +
                esc(e.id) +
                '">' +
                icon('edit') +
                '</button></div>'
              );
            })
            .join('')
        : empty('No connections')) +
      '</div><div class="drawer-section"><h3>Ports</h3>' +
      ports.map(p => row(esc(p.name || p.id), esc(p.medium + ' · ' + p.direction))).join('') +
      '</div>';
  } else if (drawerTab === 'signals') {
    body =
      '<div class="drawer-section"><h3>Signals</h3>' +
      (signals.length
        ? signals
            .map(
              s =>
                '<div class="signal-row"><div><b>' +
                esc(s.label) +
                '</b><small>' +
                esc(s.source_id) +
                ' · ' +
                esc(STATUSES[qualityStatus(quality(s.id))].word) +
                '</small><code>' +
                esc(s.binding?.topic || s.meta?.feature || s.id) +
                '</code></div><strong>' +
                signalHtml(s.id) +
                '</strong></div>',
            )
            .join('')
        : empty('No direct observations')) +
      '</div>';
  } else if (isZone) {
    body =
      '<div class="drawer-section room-readout"><div><span>Room temperature</span><b>' +
      signalHtml(id + '.temperature') +
      '</b></div><div><span>Setpoint</span><b>' +
      signalHtml(id + '.setpoint') +
      '</b></div></div><div class="drawer-section"><h3>Demand</h3>' +
      row('Call', signalHtml(id + '.call')) +
      row('Valve', signalHtml(id + '.end_switch')) +
      '</div><div class="drawer-section"><h3>Equipment</h3>' +
      row('Manifold', link(z.manifold_id)) +
      row('Thermostat', link(z.thermostat_id)) +
      row('Valve', link(z.valve_id)) +
      row('Emitter', link(z.meta.emitter_id)) +
      '</div>' +
      recentSection;
  } else {
    const linked = model.zones.filter(z => z.manifold_id === id);
    body =
      faultSection +
      '<div class="drawer-section">' +
      row('Type', esc(kindLabel(a.kind))) +
      row('Model', esc(a.meta.model || NONE)) +
      row('Circuit', esc(assetCircuit(a))) +
      row('Identity', a.provisional ? 'Provisional' : 'Known') +
      '</div>';
    const shown = pageSignals(),
      codes = view('system').faults?.boiler?.roles || [],
      rest = signals.filter(s => !shown.has(s.id) && !codes.includes(s.meta?.role));
    if (rest.length)
      body +=
        '<div class="drawer-section"><h3>Current readings</h3>' +
        rest.map(s => row(esc(s.label), signalHtml(s.id))).join('') +
        '</div>';
    if (linked.length)
      body +=
        '<div class="drawer-section"><h3>Branches</h3><div class="branch-grid">' +
        linked
          .map(
            z =>
              '<button class="' +
              (val(zoneSignal(z, 'end_switch')) === true ? 'open' : '') +
              '" data-zone="' +
              esc(z.id) +
              '" title="' +
              esc(z.name) +
              '">' +
              icon('valve') +
              '<span>' +
              esc(z.name) +
              '</span></button>',
          )
          .join('') +
        '</div></div>';
    body += recentSection;
  }
  over.innerHTML =
    '<aside class="side-detail"><div class="drawer-head">' +
    deviceThumb(isZone ? asset(z.thermostat_id) : a, 'large') +
    '<div><h2>' +
    esc(name) +
    '</h2><p>' +
    esc(isZone ? 'Room' : kindLabel(a.kind)) +
    '</p></div><button class="icon-btn" aria-label="Close" title="Close" data-action="close-drawer">' +
    icon('close') +
    '</button></div><div class="drawer-tabs">' +
    [
      ['overview', 'overview', 'Details'],
      ['ports', 'topology', 'Ports'],
      ['signals', 'analytics', 'Signals'],
    ]
      .map(
        ([v, i, n]) =>
          '<button data-action="drawer:' +
          esc(v) +
          '" class="' +
          (drawerTab === v ? 'active' : '') +
          '">' +
          icon(i) +
          '<span>' +
          esc(n) +
          '</span></button>',
      )
      .join('') +
    '</div><div class="drawer-body">' +
    body +
    '</div></aside>';
  if (onSystemMap())
    requestAnimationFrame(() => {
      setupMap();
      $('.diagram-node.selected')?.scrollIntoView?.({block: 'nearest', inline: 'nearest'});
    });
  if (onSystemMap() && mapFocus && $('#mapViewport')) {
    $('#mapViewport').innerHTML = diagram();
    setupMap();
  }
}
function editEdge(id) {
  const e = model.connections.find(e => e.id === id),
    kind = e?.kind || 'supply';
  modalOpen = true;
  document.body.insertAdjacentHTML(
    'beforeend',
    '<div class="modal-shade" id="editModal"><div class="modal"><div class="modal-head"><h2>' +
      (e ? 'Edit connection' : 'New connection') +
      '</h2><button data-action="close-modal">' +
      icon('close') +
      '</button></div><form id="edgeForm"><div class="modal-content"><div class="field"><label>Layer</label><select id="edgeKind">' +
      Object.keys(CONTRACT.connection_media)
        .map(
          k =>
            '<option value="' + esc(k) + '" ' + (kind === k ? 'selected' : '') + '>' + esc(kindLabel(k)) + '</option>',
        )
        .join('') +
      '</select></div><div class="field"><label>From port</label><select id="edgeFrom"></select></div><div class="field"><label>To port</label><select id="edgeTo"></select></div><label class="check-toggle"><input type="checkbox" id="edgeProv" ' +
      (e?.provisional !== false ? 'checked' : '') +
      '> Provisional</label>' +
      (live?.backend === 'timescaledb'
        ? '<div class="field"><label>Local admin token</label><input type="password" id="edgeToken" placeholder="Configured on NAS"></div>'
        : '') +
      '</div><div class="modal-footer">' +
      '<button type="button" class="btn" data-action="close-modal">' +
      icon('close') +
      ' Cancel</button>' +
      '<button type="submit" class="btn primary">' +
      icon('check') +
      ' Save connection</button></div></form></div></div>',
  );
  const populate = () => {
    const med = CONTRACT.connection_media[$('#edgeKind').value];
    for (const [sel, dir, want] of [
      ['#edgeFrom', 'in', e?.from_port],
      ['#edgeTo', 'out', e?.to_port],
    ]) {
      $(sel).innerHTML = model.ports
        .filter(p => p.medium === med && p.direction !== dir)
        .map(
          p =>
            '<option value="' +
            esc(p.id) +
            '" ' +
            (p.id === want ? 'selected' : '') +
            '>' +
            esc(asset(p.asset_id)?.name) +
            ' · ' +
            esc(p.name) +
            '</option>',
        )
        .join('');
    }
  };
  populate();
  $('#edgeKind').onchange = populate;
  $('#edgeForm').onsubmit = async ev => {
    ev.preventDefault();
    const f = $('#edgeFrom').value,
      t = $('#edgeTo').value;
    if (!f || !t || port(f).asset_id === port(t).asset_id) {
      toast('Incompatible ports');
      return;
    }
    const obj = {
      id: e?.id || f + '>' + t,
      from_port: f,
      to_port: t,
      kind: $('#edgeKind').value,
      provisional: $('#edgeProv').checked,
      meta: {},
    };
    try {
      const token = $('#edgeToken')?.value;
      const body = {
        from_port_id: f,
        to_port_id: t,
        kind: obj.kind,
        provisional: obj.provisional,
        ...(!e ? {id: obj.id} : {}),
      };
      const headers = {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})};
      const dry = mode !== 'local';
      const result = await getJSON(
        '/api/connections' + (e ? '/' + encodeURIComponent(e.id) : '') + (dry ? '?simulate=true' : ''),
        {method: e ? 'PATCH' : 'POST', headers, body: JSON.stringify(body)},
      );
      if (dry) {
        const rec = modelRecord('connections', result.resource);
        model.connections = model.connections.filter(c => c.id !== rec.id).concat(rec);
      } else {
        defaultModel = await api.resources();
        model = structuredClone(defaultModel);
      }
      rebuildStores();
      closeModal();
      render();
      toast(dry ? (mode === 'demo' ? 'Simulation' : 'Recorded view') + ' · nothing was saved' : 'Connection saved');
      return;
    } catch (err) {
      toast('Save failed: ' + err.message);
      return;
    }
  };
}
function closeModal() {
  $('#editModal')?.remove();
  modalOpen = false;
}
function toast(t) {
  $('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = icon('info') + esc(t);
  document.body.append(el);
  setTimeout(() => el.remove(), 3200);
}
function exportModel() {
  const blob = new Blob([JSON.stringify(model, null, 2)], {type: 'application/json'}),
    a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'niagara-system.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// ===== House: the envelope model in 3D, what-if controls, sun by facade and learned rooms ===========================
// Every number comes from an analytics snapshot: /api/analytics_snapshots/{kind} in Live mode, the snapshots bundled
// in ./analytics/ otherwise (rooms only as a labelled simulation, and only in Simulation mode). The page draws and looks
// values up by the unknowns' option names; the physics stays in the analytics package.
let housePhase = null,
  houseLayer = 'loss',
  houseChoice = null,
  houseGroup = null,
  H3 = null,
  H3loading = false;
const HOUSE_RAMP = {
  loss: ['#fff0e8', '#ffd3bf', '#ffae8a', '#f98455', '#ee5a24', '#b93c0c', '#7c2405'],
  sun: ['#fff8e3', '#fdebb0', '#f9d25c', '#efb322', '#e09a00', '#a86f00', '#6f4800'],
};
// WebGL cannot read a CSS variable, so the 3D view asks the theme for its value.
const themeColor = name =>
  typeof getComputedStyle === 'function' && document.documentElement
    ? getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    : '';
const themeChoice = () => {
  try {
    const v = localStorage.getItem('niagara-theme');
    if (v === 'light' || v === 'dark') return v;
  } catch {}
  return 'system';
};
const resolvedTheme = () => {
  const forced = document.documentElement?.dataset?.theme;
  if (forced === 'light' || forced === 'dark') return forced;
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};
function applyTheme() {
  const choice = themeChoice(),
    root = document.documentElement;
  if (root) {
    if (choice === 'system') delete root.dataset.theme;
    else root.dataset.theme = choice;
  }
  if (H3) {
    H3.built = '';
    H3.update();
  }
}
function setTheme(choice) {
  try {
    if (choice === 'system') localStorage.removeItem('niagara-theme');
    else localStorage.setItem('niagara-theme', choice);
  } catch {}
  applyTheme();
  render();
}
const houseRamp = layer => {
  const r = HOUSE_RAMP[layer];
  return resolvedTheme() === 'dark' ? [...r].reverse() : r;
};
const HOUSE_NEUTRAL = {roof: '#d9dadf', context: '#e9e9ed', wall: '#f4f4f6', neighbour: '#d0d1d7', ground: '#ececef'};
const HOUSE_NEUTRAL_DARK = {
  roof: '#3a3b40',
  context: '#2a2b2e',
  wall: '#303134',
  neighbour: '#4a4b50',
  ground: '#28292c',
};
const houseNeutral = () => (resolvedTheme() === 'dark' ? HOUSE_NEUTRAL_DARK : HOUSE_NEUTRAL);
const HOUSE_UNKNOWNS = {
  basement_insulation: [
    'Basement insulation',
    {none: 'None', spray_foam_2in: '2″ closed-cell foam', spray_foam_2in_rockwool_2x4: '2″ foam + Rockwool 2×4'},
  ],
  foundation_wall: [
    'Foundation',
    {concrete_block_8in: '8″ hollow block', poured_concrete_8in: '8″ poured concrete', brick_12in: '12″ brick'},
  ],
  basement_depth_ft: ['Basement floor', {model_stair: '3 ft below grade', seven_foot_ceiling: '4¾ ft below grade'}],
  windows: [
    'Windows',
    {
      single: 'Single pane',
      single_with_storm: 'Single + storm',
      double_clear: 'Double, clear',
      double_low_e: 'Double, low-e',
    },
  ],
  vented_attic_insulation: ['Vented attic insulation', {none: 'None', r19: 'R-19', r38: 'R-38', r49: 'R-49'}],
  existing_cavity: [
    'Wood-wall cavity',
    {empty: 'Empty', partial_fill: 'Partly filled', r11_batt: 'R-11 batts', r13_dense_pack: 'R-13 dense-pack'},
  ],
};
const compass = d => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((d % 360) + 360) % 360) / 45) % 8];
const unknownLabel = (k, o) => HOUSE_UNKNOWNS[k]?.[1]?.[o] || kindLabel(o);
const hEnv = () => houseData?.envelope?.data,
  hHouse = () => houseData?.house?.data,
  hSolar = () => houseData?.solar?.data;
const designDelta = () => (hEnv() ? hEnv().design.indoor_f - hEnv().design.outdoor_f : 0);
// An element's area, U and UA for a choice of the unknowns, as measured: what the drawings give, times the ratio of the heat
// the boiler makes to the heat the drawings add up to.
const pickValue = (el, choice = houseChoice) => {
  const v = el.values[el.depends.map(d => choice[d]).join('|')],
    k = hEnv().calibration.factor;
  return v && {...v, ua: v.ua * k, u: v.u == null ? null : v.u * k};
};
// The house for one choice of the unknowns: heat loss by group and in total. An unheated space counts through ISO 13789's
// b, the share of what the house loses into it that goes on outdoors.
const BUFFERS = {sunroom: ['house_sunroom', 'sunroom_outdoors'], basement: ['house_basement', 'basement_outdoors']};
function houseCase(phase = housePhase, choice = houseChoice) {
  const els = hEnv()?.phases[phase]?.elements;
  if (!els || !choice) return null;
  const by = {},
    b = {},
    groups = Object.fromEntries(Object.keys(hEnv().groups).map(g => [g, 0]));
  for (const el of els) {
    const v = pickValue(el, choice);
    if (!v) return null;
    by[el.boundary] = (by[el.boundary] || 0) + v.ua;
    if (el.boundary === 'outdoors') groups[el.group] += v.ua;
  }
  for (const [name, [into, out]] of Object.entries(BUFFERS)) {
    const i = by[into] || 0,
      o = by[out] || 0;
    b[name] = i ? o / (i + o) : 0;
    groups[name] += i * b[name];
  }
  return {groups, b, total: Object.values(groups).reduce((a, x) => a + x, 0)};
}
function houseElements(key, phase = housePhase) {
  return (hEnv()?.phases[phase]?.elements || []).filter(e => e.key === key);
}
function elementLabel(key) {
  const [kind, rest] = key.split(/:(.*)/s);
  if (kind === 'roof' || kind === 'knee_walls')
    return (
      (kind === 'roof' ? 'Roof · ' : 'Knee walls · ') +
      (hEnv()?.phases[housePhase || installedPhase()]?.roof['roof:' + rest]?.name || rest)
    );
  const side = rest && hHouse()?.facades[rest];
  return {masonry: 'Brick wall', wood: 'Wood wall', sunroom: 'Sunroom wall'}[kind]
    ? {masonry: 'Brick wall', wood: 'Wood wall', sunroom: 'Sunroom wall'}[kind] + ' · ' + (side?.label || rest)
    : kind === 'window'
      ? 'Window · ' + rest
      : kind === 'door'
        ? 'Door · ' + rest
        : {
            basement_above: 'Basement wall · above grade',
            basement_below: 'Basement wall · below grade',
            basement_floor: 'Basement floor',
            first_floor: 'First floor over the basement',
            basement_air_leakage: 'Basement air leakage',
            sunroom_roof: 'Sunroom roof',
            sunroom_floor: 'Sunroom floor',
            sunroom_air_leakage: 'Sunroom air leakage',
            air_leakage: 'Air leakage',
          }[key] || kindLabel(key);
}
// The part of the envelope a room's ceiling or knee wall belongs to, by its name.
const coverElement = (name, phase) => hEnv().phases[phase].elements.find(e => e.name === name),
  coverUA = (name, ft2, phase, choice = houseChoice) => {
    const v = pickValue(coverElement(name, phase), choice);
    return (ft2 * v.ua) / v.area_ft2;
  };
function elementFlux(key) {
  const els = houseElements(key);
  if (!els.length) return null;
  const v = pickValue(els[0]);
  return v && v.u != null ? v.u * designDelta() : null;
}
const solarSurfaces = (phase = housePhase) => hSolar()?.phases[phase]?.surfaces || {};
function solarWindows(phase = housePhase) {
  return hSolar()?.phases[phase]?.windows || {};
}
function ramp(layer, t) {
  const r = houseRamp(layer),
    x = Math.max(0, Math.min(1, t)) * (r.length - 1),
    i = Math.min(r.length - 2, Math.floor(x)),
    f = x - i;
  const a = parseInt(r[i].slice(1), 16),
    b = parseInt(r[i + 1].slice(1), 16);
  const ch = s => Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f);
  return '#' + [16, 8, 0].map(s => ch(s).toString(16).padStart(2, '0')).join('');
}
function sunScaleMax() {
  const w = Object.values(solarWindows());
  return Math.max(1, Math.ceil(Math.max(...w.map(x => (x.glass_ft2 ? x.kwh.with_neighbours / x.glass_ft2 : 0)))));
}
const LOSS_MAX = 60,
  SENSOR_3D = {radius_m: 0.16, height_ft: 4.5}; // thermostat height
function surfaceColor(key) {
  const kind = key.split(':')[0],
    n = houseNeutral();
  if (kind === 'context') return n.context;
  if (houseLayer === 'sun') {
    const s = solarSurfaces()[key];
    if (s) return ramp('sun', s.kwh.with_neighbours / s.area_ft2 / sunScaleMax());
    if (kind !== 'window') return n.wall;
    const w = solarWindows()[key.slice(7)];
    return w && w.glass_ft2 ? ramp('sun', w.kwh.with_neighbours / w.glass_ft2 / sunScaleMax()) : n.wall;
  }
  const f = elementFlux(key);
  return f == null ? n.wall : ramp('loss', f / LOSS_MAX);
}
function keyGroup(key) {
  return houseElements(key)[0]?.group || null;
}

// ---- Rooms and emitters ----
// Room outlines come from the architect's drawings (rooms_plan.toml, through the house snapshot): today's rooms name
// the zone that heats them, and the renovated plan says which zones carry on and which rooms get a planned radiant
// floor. Radiators live on the zone's emitter asset (where each hangs and its size). Every emitter gives
// output = Q_ref × (ΔT / ΔT_ref)^n, with ΔT the mean water temperature less the room's, and the reference ratings,
// exponents, room-load assumptions and design defaults read from the snapshot's library.
const FT_M = 0.3048,
  RADIATOR_INSET_FT = 0.5,
  RADIATOR_FT = {length: 3, height: 2, depth: 0.6},
  RADIANT_PITCH_FT = 1,
  LABEL_FIT_FRAME = 0.96,
  LABEL_FIT_GROWTH = 1.06,
  LABEL_FIT_TRIES = 12,
  SOLVE_STEPS = 40,
  MOVES_KEY = 'niagara-renovation-moves';
const PLAN = {
  x0: -1.2,
  width: 31,
  gap: 2.5,
  top: 52,
  bottom: -2.2,
  pad: 0.7,
  glyph: 0.56,
  font: 0.95,
  minFont: 0.5,
  valueScale: 1.75,
  subScale: 0.78,
}; // feet; label sizes in feet of text   // feet: each floor's panel, front (street) at the bottom

const FLOOR_NAMES = {1: 'First floor', 2: 'Second floor'};
// A wall by the direction it faces, as people name it.
const COMPASS_WALLS = {
  N: 'North',
  NE: 'Northeast',
  E: 'East',
  SE: 'Southeast',
  S: 'South',
  SW: 'Southwest',
  W: 'West',
  NW: 'Northwest',
};
const wallName = side =>
  hHouse()?.facades[side] ? COMPASS_WALLS[compass(hHouse().facades[side].faces_deg)] + ' wall' : '';
const PAINT_NAMES = {plain: 'Plain paint', metallic: 'Metallic paint'},
  COVER_NAMES = {none: 'No cover', open_top: 'Open-top cover', enclosed: 'Enclosed cabinet'};
let emitterDraft = null,
  placing = false,
  roomToken = '',
  houseSupply = null,
  renoMoves = (() => {
    try {
      return JSON.parse(localStorage.getItem(MOVES_KEY) || '{}') || {};
    } catch {
      return {};
    }
  })();
const lib = () => hHouse()?.rooms_library;
const installedPhase = () => hHouse()?.installed || 'current';
const phaseRooms = phase => hHouse()?.phases[phase]?.rooms || [];
// The rooms of the house proper: the attic is drawn on the plan but has no temperature or load of its own.
const roomsInside = phase => phaseRooms(phase).filter(r => !r.attic);
const roomById = (id, phase = installedPhase()) => phaseRooms(phase).find(r => r.id === id) || null;
const roomOfZone = (zid, phase = installedPhase()) => phaseRooms(phase).find(r => r.zone === zid) || null;
const roomName = r => r.name || zone(r.zone)?.name || r.id;
const learnedRoom = id => houseData?.rooms?.data.rooms.find(r => r.id === id) || null;
const outdoorNow = () => val(model.signals.find(s => s.meta?.role === 'outdoor_temperature')?.id);
const normRect = ([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
const rectArea = rects => rects.map(normRect).reduce((a, [x0, d0, x1, d1]) => a + (x1 - x0) * (d1 - d0), 0);
const supplies = () => houseSupply || (houseSupply = {...lib()?.design.default_supply_f});
// A room's outer walls and openings, as the snapshot assigns them. Into an unheated sunroom only b of the flow leaves the
// house (ISO 13789), and the sunroom's own walls are not the house's loss.
function roomEnvelope(room, phase = installedPhase(), choice = houseChoice) {
  const c = houseCase(phase, choice);
  if (!room?.rects_ft?.length || !c) return null;
  const parts = {},
    factor = b => (b === 'outdoors' ? 1 : b === 'house_sunroom' ? c.b.sunroom : 0);
  for (const w of envelopeParts(phase, choice)) {
    if (w.room !== room.id) continue;
    const k = w.key + '|' + w.boundary,
      p =
        parts[k] ||
        (parts[k] = {
          key: w.key,
          label: elementLabel(w.key) + (w.boundary === 'house_sunroom' ? ' · to the sunroom' : ''),
          area: 0,
          ua: 0,
        });
    p.area += w.area;
    p.ua += w.ua * factor(w.boundary);
  }
  const list = Object.values(parts)
      .filter(p => p.ua > 0)
      .sort((a, b) => b.ua - a.ua),
    sum = f => list.filter(f).reduce((a, p) => a + p.area, 0);
  return {
    ua: list.reduce((a, p) => a + p.ua, 0),
    wall_ft2: sum(p => !/^(window|door):/.test(p.key)),
    glass_ft2: sum(p => p.key.startsWith('window:')),
    floor_ft2: rectArea(room.rects_ft),
    parts: list,
  };
}
// A room's heat loss coefficient: the walls and openings its outline touches, its share of the house's air leakage by
// volume, its ceiling where the attic is above, and its floor where that is over the open porch void.
function roomLoad(room, phase) {
  const L = lib()?.loads,
    env = roomEnvelope(room, phase);
  if (!L || !env) return null;
  const at = key => {
    const el = houseElements(key, phase)[0];
    return el && pickValue(el);
  };
  const leak = at('air_leakage'),
    air = (leak.ua / leak.volume_ft3) * env.floor_ft2 * L.ceiling_height_ft[String(room.level)],
    per = v => v.ua / v.area_ft2,
    ceiling = room.ceilings.reduce((a, c) => a + coverUA('ceilings: ' + c.cover, c.area_ft2, phase), 0),
    floor =
      (room.open_floor_ft2 ? per(at('sunroom_floor')) * room.open_floor_ft2 : 0) +
      (room.basement_ft2 ? per(at('first_floor')) * room.basement_ft2 * houseCase(phase).b.basement : 0);
  return {ua: env.ua + air + ceiling + floor, walls: env.ua, air, ceiling, floor, area: env.floor_ft2, env};
}
function roomNow(z) {
  if (!z) return {state: 'unzoned'};
  const T = val(zoneSignal(z, 'temperature')),
    setpoint = val(zoneSignal(z, 'setpoint')),
    call = val(zoneSignal(z, 'call')),
    valve = val(zoneSignal(z, 'end_switch'));
  return {
    T,
    setpoint,
    call,
    valve,
    state: valve === true ? 'heating' : call === true ? 'calling' : call === false ? 'satisfied' : 'unknown',
  };
}
function emitterK(x) {
  const e = x?.emitter_output_btuh,
    n = x?.emitter_exponent;
  return e && n ? {K: e.mean / e.at_delta_t_f ** n, n} : null;
}
function circuitNow(c) {
  const s = c.signals,
    supply = val(s.supply),
    ret = val(s.return);
  return {btuh: val(s.btu), supply, ret, mean: supply != null && ret != null ? (supply + ret) / 2 : null};
}

// ---- emitter ratings ----
// A radiator's rated output at a reference temperature difference: EDR from the I=B=R section tables or as entered,
// watts at ΔT50 for EN 442 panels, Btu/h per foot at 180 °F for baseboard, or any rated point; then paint and cover.
function radiatorRef(r) {
  const E = lib()?.emitters,
    t = r && E?.types[r.type];
  if (!t) return null;
  const P = E.rating_points,
    n = +r.exponent > 0 ? +r.exponent : t.exponent,
    edrDt = E.edr_mean_water_f - E.edr_room_f;
  let q = null,
    dt = null,
    edr = null;
  if (t.basis === 'edr_table') {
    const per = E.edr_per_section[t.table]?.[String(r.count)]?.[String(r.height_in)];
    if (per && r.sections > 0) {
      edr = per * r.sections;
      q = edr * E.edr_btuh_per_ft2;
      dt = edrDt;
    }
  } else if (t.basis === 'edr') {
    if (r.edr > 0) {
      edr = +r.edr;
      q = edr * E.edr_btuh_per_ft2;
      dt = edrDt;
    }
  } else if (t.basis === 'rated_w_dt50') {
    if (r.watts_dt50 > 0) {
      q = r.watts_dt50 * P.watts_to_btuh;
      dt = P.dt50_mean_water_f - P.dt50_room_f;
    }
  } else if (t.basis === 'per_ft_180') {
    if (r.btuh_per_ft > 0 && r.length_ft > 0) {
      q = (r.btuh_per_ft / P.per_ft_heating_effect) * r.length_ft;
      dt = P.per_ft_mean_water_f - P.per_ft_room_f;
    }
  } else if (t.basis === 'rated_btuh') {
    if (r.btuh > 0 && r.at_mean_f > r.at_room_f) {
      q = +r.btuh;
      dt = r.at_mean_f - r.at_room_f;
    }
  }
  if (q == null) return null;
  const derate = (E.derate.paint[r.paint || 'plain'] ?? 1) * (E.derate.cover[r.cover || 'none'] ?? 1);
  return {q: q * derate, dt, n, edr, derate};
}
// A radiator's size on the plan: by its sections when they are known, else as recorded.
function radiatorFt(u) {
  const E = lib().emitters,
    r = u.rating;
  return {
    height: u.height_ft || (r?.height_in > 0 ? r.height_in / 12 : RADIATOR_FT.height),
    length:
      E.types[r?.type]?.basis === 'edr_table' && r.sections > 0
        ? (r.sections * E.section_in) / 12
        : u.length_ft || RADIATOR_FT.length,
    depth: u.depth_ft || RADIATOR_FT.depth,
  };
}
function radiatorOutput(r, meanF, roomF) {
  const ref = radiatorRef(r);
  return ref ? ref.q * Math.max(0, (meanF - roomF) / ref.dt) ** ref.n : null;
}
// The old straight-line rule for EDR: 150 Btu/h per EDR at 170 °F, 20 less for every 10 °F cooler.
function oldRuleOutput(r, meanF, roomF) {
  const E = lib()?.emitters,
    ref = radiatorRef(r);
  if (!ref?.edr) return null;
  const shift = meanF - roomF - (E.edr_mean_water_f - E.edr_room_f);
  return Math.max(0, ref.edr * (E.edr_btuh_per_ft2 + E.old_rule_btuh_per_edr_per_f * shift)) * ref.derate;
}
function radiantProduct(p) {
  const base = lib()?.emitters.radiant[p?.product];
  if (!base) return null;
  const own = Object.fromEntries(
    Object.entries(p)
      .filter(([k, v]) => k !== 'product' && v !== '' && v != null)
      .map(([k, v]) => [k, typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : v]),
  );
  return {...base, ...own, product: p.product};
}
// The floor with tubing under it: the panels as installed, or the product's usual share of the room.
const panelArea = (p, room) => (p.panels_ft ? rectArea(p.panels_ft) : rectArea(room.rects_ft) * p.coverage);
// What a warm floor gives the room. Panels under cabinets and appliances (outside p.open_ft) work through their base too.
function radiantArea(p, room) {
  const E = lib().emitters,
    all = panelArea(p, room),
    open = p.open_ft ? rectArea(p.open_ft) : all,
    r = p.panel_r + p.cover_r + E.surface_r;
  return open + ((all - open) * r) / (r + E.covered_r);
}
const radiantHeat = (p, room, meanF, roomF) => radiantFlux(p, meanF, roomF) * radiantArea(p, room);
// Radiant floors: Btu/h per square foot of panel, (mean water - room) over the resistances, up to the floor's surface limit.
function radiantFlux(p, meanF, roomF) {
  const r = lib().emitters.surface_r;
  return Math.max(0, Math.min((meanF - roomF) / (p.panel_r + p.cover_r + r), (p.max_floor_f - roomF) / r));
}
function radiantMeanFor(p, flux, roomF) {
  const E = lib().emitters;
  return flux > (p.max_floor_f - roomF) / E.surface_r ? null : roomF + flux * (p.panel_r + p.cover_r + E.surface_r);
}
const meanOf = (supply, radiant) => supply - lib().emitters[radiant ? 'radiant_drop_f' : 'radiator_drop_f'] / 2;

// ---- which emitters heat which room ----
// Today every radiator stays with its zone's room. After the renovation a room that carries on its zone keeps the
// zone's radiators; a radiator can be moved to another room as a what-if (kept in this browser), and radiators of
// zones with no room left are spare.
function zoneEmitter(zid) {
  return asset(zone(zid)?.meta?.emitter_id) || null;
}
// The emitter that heats a room: its zone's, or one placed in the room whose thermostat is not known yet.
const roomEmitter = r =>
  r?.zone
    ? zoneEmitter(r.zone)
    : model.assets.find(a => a.kind === 'emitter' && r && a.meta?.plan?.room === r.id) || null;
function emitterUnits(em) {
  return emitterDraft?.emitter === em?.id ? emitterDraft.units : em?.meta?.plan?.units || [];
}
function emitterRadiant(em) {
  const p = emitterDraft?.emitter === em?.id ? emitterDraft.radiant : em?.meta?.plan?.radiant;
  return p ? radiantProduct(p) : null;
}
function radiatorsByRoom(phase) {
  const rooms = phaseRooms(phase),
    today = phase === installedPhase(),
    out = Object.fromEntries(rooms.map(r => [r.id, []])),
    spare = [];
  for (const z of model.zones) {
    const em = zoneEmitter(z.id);
    if (!em || emitterRadiant(em)) continue;
    const home = rooms.find(r => r.zone === z.id && (today || r.emitters === 'zone'));
    emitterUnits(em).forEach((u, i) => {
      const key = em.id + '#' + (u.id || i),
        moved = today ? null : renoMoves[key],
        target = moved ? rooms.find(r => r.id === moved) : home;
      (target ? out[target.id] : spare).push({
        key,
        unit: u,
        index: i,
        emitter: em,
        zone: z,
        home,
        moved: !!target && target !== home,
      });
    });
  }
  if (today)
    for (const r of rooms) {
      const em = r.zone ? null : roomEmitter(r);
      if (em)
        emitterUnits(em).forEach((u, i) =>
          out[r.id].push({
            key: em.id + '#' + (u.id || i),
            unit: u,
            index: i,
            emitter: em,
            zone: null,
            home: r,
            moved: false,
          }),
        );
    }
  for (const r of rooms) {
    const moved = out[r.id].filter(x => x.moved);
    if (!moved.length) continue;
    const [x0, d0, x1] = normRect(r.rects_ft[0]);
    moved.forEach((x, j) => {
      x.unit = {
        ...x.unit,
        floor: r.level,
        wall: 'front',
        x_ft: x0 + ((x1 - x0) * (j + 1)) / (moved.length + 1),
        d_ft: d0 + RADIATOR_INSET_FT,
      };
    });
  }
  return {out, spare};
}
function roomRadiant(room, phase) {
  if (room.radiant) return {p: radiantProduct({product: room.radiant}), planned: true};
  const em = room.zone && (phase === installedPhase() || room.emitters === 'zone') ? zoneEmitter(room.zone) : null;
  const p = em && emitterRadiant(em);
  return p ? {p, emitter: em} : null;
}

// ---- live: today's rooms ----
// The meter's heat is shared among the rooms whose valves are proven open: by each room's emitter output at the
// current mean water temperature when every open room's emitters are known (rated, or learned), otherwise evenly.
function emitterCapacity(z, meanF, roomF) {
  const em = zoneEmitter(z.id),
    room = roomOfZone(z.id);
  const rp = em && emitterRadiant(em);
  if (rp && room) return radiantHeat(rp, room, meanF, roomF);
  const units = emitterUnits(em),
    outs = units.map(u => radiatorOutput(u.rating, meanF, roomF));
  if (units.length && outs.every(v => v != null)) return outs.reduce((a, b) => a + b, 0);
  const k = emitterK(learnedRoom(z.id));
  return k ? k.K * Math.max(0, meanF - roomF) ** k.n : null;
}
function heatSplit() {
  const out = {};
  for (const c of model.circuits || []) {
    if (!c.signals) continue;
    const now = circuitNow(c),
      zs = model.zones.filter(z => z.manifold_id === c.asset_id);
    const cap = z => {
      const T = val(zoneSignal(z, 'temperature'));
      return now.mean != null && T != null ? emitterCapacity(z, now.mean, T) : null;
    };
    const open = zs.filter(z => val(zoneSignal(z, 'end_switch')) === true),
      caps = open.map(cap),
      byEmitter = open.length > 0 && caps.every(x => x > 0),
      total = byEmitter ? caps.reduce((a, b) => a + b, 0) : open.length;
    for (const z of zs) {
      const valve = val(zoneSignal(z, 'end_switch')),
        i = open.indexOf(z);
      out[z.id] = {
        circuit: c,
        now,
        basis: byEmitter ? 'emitter' : 'even',
        expected: byEmitter ? total : null,
        capacity: cap(z),
        btuh: valve === false ? 0 : i < 0 || now.btuh == null ? null : (now.btuh * (byEmitter ? caps[i] : 1)) / total,
      };
    }
  }
  return out;
}
function roomDemand(room, split = heatSplit()) {
  const z = zone(room.zone),
    phase = installedPhase(),
    load = roomLoad(room, phase),
    learned = z ? learnedRoom(z.id) : null,
    now = roomNow(z),
    outdoor = outdoorNow(),
    e = hEnv(),
    k = emitterK(learned);
  const ua = learned ? learned.ua.mean : load ? load.ua : null,
    design = ua != null && e ? ua * designDelta() : null;
  return {
    room,
    z,
    env: load?.env || null,
    load,
    learned,
    now,
    outdoor,
    ua,
    k,
    design,
    source: learned ? (learned.published ? 'learned' : 'learning') : load ? 'modeled' : null,
    lossNow: ua != null && now.T != null && outdoor != null ? ua * (now.T - outdoor) : null,
    split: z ? split[z.id] || null : null,
    heatIn: z ? (split[z.id]?.btuh ?? null) : null,
    waterAtDesign: k && design != null ? e.design.indoor_f + (design / k.K) ** (1 / k.n) : null,
  };
}

// ---- design-day check: does each room's emitter cover its load at the chosen supply temperatures? ----
// heat: what the room's emitters give on the coldest day, its share of the spaces without emitters included.
function roomCheck(room, phase, byRoom = radiatorsByRoom(phase), heat = coldestDay(phase)?.heat[room.id]) {
  const e = hEnv(),
    L = lib(),
    Tin = e.design.indoor_f,
    sup = supplies(),
    range = L.design.supply_range_f;
  const learned =
      phase === installedPhase() && room.zone && houseData?.rooms?.source === 'live' ? learnedRoom(room.zone) : null,
    load = roomLoad(room, phase),
    ua = learned ? learned.ua.mean : (load?.ua ?? null);
  const need = room.heated === false || ua == null ? null : !learned && heat != null ? heat : ua * designDelta(),
    radiant = roomRadiant(room, phase),
    rads = radiant ? [] : byRoom.out[room.id] || [],
    circuit = radiant ? 'radiant' : 'radiators',
    mean = meanOf(sup[circuit], !!radiant);
  const area = rectArea(room.rects_ft),
    warm = radiant ? panelArea(radiant.p, room) : null,
    outs = rads.map(x => radiatorOutput(x.unit.rating, mean, Tin)),
    rated = outs.every(v => v != null);
  const have = radiant
    ? radiantHeat(radiant.p, room, mean, Tin)
    : rads.length
      ? outs.reduce((a, b) => a + (b || 0), 0)
      : null;
  let minSupply = null;
  if (need != null && radiant) {
    const m = radiantMeanFor(radiant.p, need / radiantArea(radiant.p, room), Tin);
    minSupply = m == null ? Infinity : m + L.emitters.radiant_drop_f / 2;
  } else if (need != null && rads.length && rated) {
    const give = m => rads.reduce((a, x) => a + radiatorOutput(x.unit.rating, m, Tin), 0);
    let lo = Tin,
      hi = meanOf(range[1], false);
    if (give(hi) < need) minSupply = Infinity;
    else {
      for (let i = 0; i < SOLVE_STEPS; i++) {
        const mid = (lo + hi) / 2;
        if (give(mid) >= need) hi = mid;
        else lo = mid;
      }
      minSupply = hi + L.emitters.radiator_drop_f / 2;
    }
  }
  const status =
    room.heated === false
      ? 'unheated'
      : need == null
        ? 'unrated'
        : !radiant && !rads.length
          ? 'none'
          : !rated
            ? 'unrated'
            : have >= need * (1 + L.design.margin_tight)
              ? 'ok'
              : have >= need
                ? 'tight'
                : 'short';
  const floorF = radiant ? Tin + radiantFlux(radiant.p, mean, Tin) * L.emitters.surface_r : null;
  return {
    room,
    need,
    have,
    mean,
    circuit,
    radiant,
    rads,
    outs,
    rated,
    minSupply,
    status,
    learned,
    load,
    ua,
    area,
    warm,
    floorF,
    source: learned ? (learned.published ? 'learned' : 'learning') : 'modeled',
  };
}
function phaseChecks(phase) {
  const by = radiatorsByRoom(phase),
    heat = coldestDay(phase)?.heat || {};
  return {checks: roomsInside(phase).map(r => roomCheck(r, phase, by, heat[r.id])), spare: by.spare};
}
function circuitNeeds(checks) {
  const out = {};
  for (const c of checks) {
    if (c.minSupply == null || c.room.heated === false) continue;
    const k = c.circuit;
    if (!out[k] || c.minSupply > out[k].minSupply) out[k] = {minSupply: c.minSupply, room: c.room};
  }
  return out;
}
const CIRCUIT_NAMES = {radiators: 'Radiators', radiant: 'Floors'};

// ---- the floor plan: both floors side by side, front (street) at the bottom, as in the drawings ----

// ---- cards ----
// ---- the radiator form in the inspector ----
function ratingForm(u, i) {
  const E = lib().emitters,
    r = u.rating || {},
    t = E.types[r.type],
    num = (f, label, v, extra = '') =>
      '<label class="house-field"><span>' +
      esc(label) +
      '</span><input type="number" step="any" min="0" data-unit="' +
      esc(i) +
      '" data-field="' +
      esc(f) +
      '" value="' +
      (esc(v) ?? '') +
      '" ' +
      extra +
      '></label>';
  const sel = (f, label, opts, v) =>
    '<label class="house-field"><span>' +
    esc(label) +
    '</span><select data-unit="' +
    esc(i) +
    '" data-field="' +
    esc(f) +
    '">' +
    opts
      .map(
        ([k, txt]) =>
          '<option value="' +
          esc(k) +
          '" ' +
          (String(v ?? '') === String(k) ? 'selected' : '') +
          '>' +
          esc(txt) +
          '</option>',
      )
      .join('') +
    '</select></label>';
  let h = sel(
    'type',
    'Type',
    [['', 'Not known yet'], ...Object.entries(E.types).map(([k, x]) => [k, x.label])],
    r.type,
  );
  if (t?.basis === 'edr_table') {
    const tab = E.edr_per_section[t.table],
      counts = Object.keys(tab),
      heights = Object.keys(tab[r.count] || {});
    h +=
      sel('count', t.table === 'column' ? 'Columns' : 'Tubes', [['', ''], ...counts.map(k => [k, k])], r.count) +
      sel('height_in', 'Height', [['', ''], ...heights.map(k => [k, k + '″'])], r.height_in) +
      num('sections', 'Sections', r.sections);
  }
  if (t?.basis === 'edr') h += num('edr', 'EDR, ft²', r.edr);
  if (t?.basis === 'rated_w_dt50') h += num('watts_dt50', 'Watts at ΔT50', r.watts_dt50);
  if (t?.basis === 'per_ft_180')
    h +=
      num('btuh_per_ft', 'Btu/h per ft at 180 °F', r.btuh_per_ft) +
      num('length_ft', 'Length, ft', r.length_ft ?? u.length_ft);
  if (t?.basis === 'rated_btuh')
    h +=
      num('btuh', 'Rated Btu/h', r.btuh) +
      num('at_mean_f', 'At mean water, °F', r.at_mean_f) +
      num('at_room_f', 'In a room at, °F', r.at_room_f);
  if (t)
    h +=
      num('exponent', 'Exponent n', r.exponent, 'placeholder="' + esc(t.exponent) + '"') +
      sel('paint', 'Finish', Object.entries(PAINT_NAMES), r.paint || 'plain') +
      sel('cover', 'Cover', Object.entries(COVER_NAMES), r.cover || 'none');
  return '<div class="rating-form">' + h + '</div>';
}
function startEmitterDraft(roomId) {
  const r = roomById(roomId, installedPhase()) || roomById(roomId);
  const em = roomEmitter(r);
  if (!em) {
    toast('This room has no emitter on record');
    return;
  }
  const plan = em.meta?.plan || {};
  emitterDraft = {
    emitter: em.id,
    room: r.id,
    units: (plan.units || []).map(u => ({...u, rating: u.rating ? {...u.rating} : null})),
    radiant: plan.radiant ? {...plan.radiant} : null,
  };
  render();
}
function placeUnitAt(q) {
  const d = emitterDraft,
    r = d && roomById(d.room, installedPhase());
  if (!r || q.level !== r.level) {
    toast('Click inside ' + (r ? roomName(r) : 'the room'));
    return false;
  }
  const rects = r.rects_ft.map(normRect);
  let best = null;
  for (const [x0, d0, x1, d1] of rects) {
    if (q.x < x0 - 1 || q.x > x1 + 1 || q.d < d0 - 1 || q.d > d1 + 1) continue;
    for (const [wall, dist] of [
      ['front', Math.abs(q.d - d0)],
      ['back', Math.abs(q.d - d1)],
      ['left', Math.abs(q.x - x0)],
      ['right', Math.abs(q.x - x1)],
    ])
      if (!best || dist < best.dist) best = {wall, dist, r: [x0, d0, x1, d1]};
  }
  if (!best) {
    toast('Click inside ' + roomName(r));
    return false;
  }
  const [x0, d0, x1, d1] = best.r,
    clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
    w = best.wall,
    i = typeof placing === 'number' ? placing : d.units.length;
  const unit = {
    ...(d.units[i] || {
      id: 'r' + (Math.max(0, ...d.units.map(u => +String(u.id || '').replace(/\D/g, '') || 0)) + 1),
      length_ft: RADIATOR_FT.length,
      rating: null,
    }),
    floor: r.level,
    wall: w,
    x_ft: +(
      w === 'left' ? x0 + RADIATOR_INSET_FT : w === 'right' ? x1 - RADIATOR_INSET_FT : clamp(q.x, x0 + 1, x1 - 1)
    ).toFixed(2),
    d_ft: +(
      w === 'front' ? d0 + RADIATOR_INSET_FT : w === 'back' ? d1 - RADIATOR_INSET_FT : clamp(q.d, d0 + 1, d1 - 1)
    ).toFixed(2),
  };
  d.units[i] = unit;
  return true;
}
async function saveEmitterDraft() {
  const d = emitterDraft,
    em = asset(d.emitter);
  if (!em) return;
  const plan = {...(em.meta?.plan || {}), provisional: em.meta?.plan?.provisional ?? true};
  if (d.radiant)
    plan.radiant = Object.fromEntries(
      Object.entries(d.radiant)
        .filter(([, v]) => v !== '' && v != null)
        .map(([k, v]) => [k, Number.isFinite(+v) && typeof v !== 'object' ? +v : v]),
    );
  else
    plan.units = d.units.map(u => ({
      ...u,
      rating:
        u.rating && u.rating.type
          ? Object.fromEntries(Object.entries(u.rating).filter(([, v]) => v !== '' && v != null))
          : null,
    }));
  const body = {metadata: {...em.meta, plan}},
    token = $('#roomToken')?.value || roomToken,
    headers = {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    dry = mode !== 'local';
  try {
    const res = await getJSON('/api/assets/' + encodeURIComponent(em.id) + (dry ? '?simulate=true' : ''), {
      method: 'PATCH',
      headers,
      body: JSON.stringify(body),
    });
    if (dry) {
      const rec = modelRecord('assets', res.resource);
      model.assets = model.assets.map(x => (x.id === rec.id ? rec : x));
    } else {
      defaultModel = await api.resources();
      model = structuredClone(defaultModel);
    }
  } catch (err) {
    if (!dry) {
      toast('Save failed: ' + err.message);
      return;
    }
    em.meta = body.metadata;
  }
  emitterDraft = null;
  placing = false;
  rebuildStores();
  render();
  toast(
    dry
      ? 'Applied to this ' + (mode === 'demo' ? 'simulation' : 'recorded view') + ' only; nothing was saved.'
      : 'Emitters saved',
  );
}
function setMove(key, roomId) {
  if (roomId) renoMoves[key] = roomId;
  else delete renoMoves[key];
  try {
    localStorage.setItem(MOVES_KEY, JSON.stringify(renoMoves));
  } catch {}
}
// ---- 3D view (three.js, bundled in ./vendor). Built once and moved into each re-rendered page. ----
async function mountHouse() {
  if (!$('#houseCanvas') || !hHouse()) return;
  if (!H3) {
    if (H3loading) return;
    H3loading = true;
    try {
      H3 = createHouse3D(await import('./vendor/three-house.min.js'));
    } catch (err) {
      H3loading = false;
      const host = $('#houseCanvas');
      if (host) host.innerHTML = empty('3D view unavailable', err.message);
      return;
    }
    H3loading = false;
  }
  const host = $('#houseCanvas');
  if (host) H3.attach(host);
}
function createHouse3D(T) {
  const renderer = new T.WebGLRenderer({antialias: true, alpha: true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.1, 600),
    controls = new T.OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI * 0.6;
  controls.minDistance = 6;
  controls.maxDistance = 120;
  controls.screenSpacePanning = true;
  scene.add(new T.HemisphereLight(0xffffff, 0xd8d9de, 2.0));
  const light = new T.DirectionalLight(0xffffff, 1.5);
  light.position.set(-20, 40, 25);
  scene.add(light);
  const root = new T.Group(),
    overlay = new T.Group();
  scene.add(root, overlay);
  const ray = new T.Raycaster(),
    pointer = new T.Vector2();
  const S = {
    T,
    renderer,
    scene,
    camera,
    controls,
    root,
    overlay,
    pick: [],
    built: '',
    host: null,
    centre: new T.Vector3(),
    hover: null,
    north: null,
  };
  const draw = () => {
    renderer.render(scene, camera);
    const rose = $('#houseCompass');
    if (rose && S.north) {
      const a = S.centre.clone().project(camera),
        b = S.centre.clone().addScaledVector(S.north, 5).project(camera);
      rose.style.transform = 'rotate(' + (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI + 'deg)';
    }
  };
  S.draw = draw;
  controls.addEventListener('change', draw);
  const fromCm = a => {
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = a[i] / 100;
    return out;
  };
  const meshFrom = (positions, key, opts = {}) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshLambertMaterial({color: 0xffffff, side: T.DoubleSide, ...opts}));
    m.userData.key = key;
    return m;
  };
  const label = (text, size = 1) => {
    const c = document.createElement('canvas'),
      x = c.getContext('2d');
    c.width = 512;
    c.height = 96;
    x.font = '600 44px Inter,-apple-system,Segoe UI,Arial,sans-serif';
    x.fillStyle = themeColor('--paper') || '#ffffff';
    const w = Math.min(500, x.measureText(text).width + 40);
    x.beginPath();
    x.roundRect((512 - w) / 2, 14, w, 68, 12);
    x.fill();
    x.fillStyle = themeColor('--text-2') || '#5b5e68';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(text, 256, 49);
    const s = new T.Sprite(
      new T.SpriteMaterial({map: new T.CanvasTexture(c), depthTest: true, depthWrite: false, transparent: true}),
    );
    s.scale.set(6 * size, 1.125 * size, 1);
    s.renderOrder = 10;
    s.userData.halfW = ((w / 512) * s.scale.x) / 2;
    return s;
  };
  const toModel = (alt, az) => {
    const f = (hHouse().site.front_azimuth_deg * Math.PI) / 180,
      a = (alt * Math.PI) / 180,
      z = (az * Math.PI) / 180,
      e = Math.cos(a) * Math.sin(z),
      n = Math.cos(a) * Math.cos(z);
    return new T.Vector3(n * Math.sin(f) - e * Math.cos(f), Math.sin(a), e * Math.sin(f) + n * Math.cos(f));
  };
  S.build = () => {
    const h = hHouse(),
      phase = housePhase,
      ph = h.phases[phase],
      depth = h.basement_depth_m[houseChoice.basement_depth_ft];
    const sig =
      phase +
      '|' +
      depth +
      '|' +
      houseLayer +
      '|' +
      resolvedTheme() +
      '|' +
      JSON.stringify(temperatureSensors().map(q => q.plan));
    if (S.built === sig) return;
    const fresh = !S.built;
    S.built = sig;
    for (const g of [root, overlay])
      while (g.children.length) {
        const c = g.children.pop();
        c.geometry?.dispose();
        c.material?.map?.dispose();
        c.material?.dispose();
      }
    S.pick = [];
    for (const [key, pos] of Object.entries(ph.meshes)) {
      const m = meshFrom(fromCm(pos), key, key.startsWith('roof:') ? {transparent: true, opacity: 0.94} : {});
      root.add(m);
      if (key !== 'context') S.pick.push(m);
      if (!key.startsWith('window') && !key.startsWith('door') && key !== 'context') {
        const ed = new T.LineSegments(
          new T.EdgesGeometry(m.geometry, 28),
          new T.LineBasicMaterial({color: themeColor('--wire') || '#868892', transparent: true, opacity: 0.32}),
        );
        ed.userData.edge = true;
        root.add(ed);
      }
    }
    const [[x0, z0], [x1, z1]] = ph.basement.footprint_m,
      y = -depth;
    const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
    const walls = [].concat(
      quad([x0, 0, z0], [x1, 0, z0], [x1, y, z0], [x0, y, z0]),
      quad([x1, 0, z0], [x1, 0, z1], [x1, y, z1], [x1, y, z0]),
      quad([x1, 0, z1], [x0, 0, z1], [x0, y, z1], [x1, y, z1]),
      quad([x0, 0, z1], [x0, 0, z0], [x0, y, z0], [x0, y, z1]),
    );
    for (const [key, pos] of [
      ['basement_below', walls],
      ['basement_floor', quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1])],
    ]) {
      const m = meshFrom(new Float32Array(pos), key);
      S.pick.push(m);
      root.add(m);
    }
    const gap = 2.4,
      R = 70,
      cxm = (x0 + x1) / 2,
      czm = (z0 + z1) / 2,
      gm = new T.MeshBasicMaterial({
        color: houseNeutral().ground,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        side: T.DoubleSide,
      });
    for (const [ax, az, bx, bz] of [
      [cxm - R, czm - R, x0 - gap, czm + R],
      [x1 + gap, czm - R, cxm + R, czm + R],
      [x0 - gap, czm - R, x1 + gap, z0 - gap],
      [x0 - gap, z1 + gap, x1 + gap, czm + R],
    ]) {
      const g = new T.Mesh(new T.PlaneGeometry(bx - ax, bz - az), gm);
      g.rotation.x = -Math.PI / 2;
      g.position.set((ax + bx) / 2, -0.005, (az + bz) / 2);
      g.renderOrder = 2;
      overlay.add(g);
    }
    const pit = new T.Mesh(
      new T.PlaneGeometry(x1 - x0 + 2 * gap, z1 - z0 + 2 * gap),
      new T.MeshBasicMaterial({color: themeColor('--fill-strong') || '#d8d9de'}),
    );
    pit.rotation.x = -Math.PI / 2;
    pit.position.set(cxm, y - 0.02, czm);
    overlay.add(pit);
    const cut = new T.LineSegments(
      new T.EdgesGeometry(new T.PlaneGeometry(x1 - x0 + 2 * gap, z1 - z0 + 2 * gap)),
      new T.LineBasicMaterial({color: themeColor('--partition') || '#a7a9b2'}),
    );
    cut.rotation.x = -Math.PI / 2;
    cut.position.set(cxm, 0.01, czm);
    overlay.add(cut);
    if (h.neighbours.length) {
      const n = meshFrom(fromCm(h.neighbours), 'neighbour', {
        color: houseNeutral().neighbour,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      overlay.add(n);
      const ne = new T.LineSegments(
        new T.EdgesGeometry(n.geometry, 25),
        new T.LineBasicMaterial({color: themeColor('--hair-strong') || '#bfc0c7', transparent: true, opacity: 0.45}),
      );
      overlay.add(ne);
    }
    if (phase === installedPhase())
      for (const q of temperatureSensors()) {
        if (!q.plan) continue;
        const base = ph.floors.find(f => f.level === q.plan.floor).floor_ft,
          dot = new T.Mesh(
            new T.SphereGeometry(SENSOR_3D.radius_m, 16, 12),
            new T.MeshBasicMaterial({color: themeColor('--ink'), depthTest: false, transparent: true}),
          );
        dot.position.set(q.plan.x_ft * FT_M, (base + SENSOR_3D.height_ft) * FT_M, -q.plan.d_ft * FT_M);
        dot.renderOrder = 11;
        overlay.add(dot);
      }
    const c = S.centre.set((x0 + x1) / 2, 1.6, (z0 + z1) / 2),
      north = new T.Vector3(...h.site.north_model).normalize();
    S.north = north;
    S.facadeLabels = [];
    for (const [k, f] of Object.entries(h.facades)) {
      const n = new T.Vector3(...f.normal),
        reach = Math.abs(n.x) > 0.5 ? (x1 - x0) / 2 + 1.2 : (z1 - z0) / 2 + (k === 'front' ? 4.0 : 1.2);
      const l = label(f.label + ' · ' + Math.round(f.faces_deg) + '° ' + compass(f.faces_deg), 0.8);
      l.position
        .copy(c)
        .addScaledVector(n, reach)
        .setY(k === 'front' ? 0.6 : 2.4);
      overlay.add(l);
      S.facadeLabels.push(l);
    }
    if (houseLayer === 'sun') {
      const colours = [
        themeColor('--heat-strong') || '#963a10',
        themeColor('--sun-3') || '#d49506',
        themeColor('--warn') || '#a87300',
      ];
      h.sun_paths.forEach((p, i) => {
        const pts = p.points.map(q => c.clone().addScaledVector(toModel(q.altitude, q.azimuth), 12));
        if (pts.length < 2) return;
        overlay.add(
          new T.Line(
            new T.BufferGeometry().setFromPoints(pts),
            new T.LineBasicMaterial({color: colours[i % 3], transparent: true, opacity: 0.85}),
          ),
        );
        const hourly = p.points
          .filter(q => new Date(q.time).getUTCMinutes() === 0)
          .map(q => c.clone().addScaledVector(toModel(q.altitude, q.azimuth), 12));
        overlay.add(
          new T.Points(
            new T.BufferGeometry().setFromPoints(hourly),
            new T.PointsMaterial({color: colours[i % 3], size: 7, sizeAttenuation: false}),
          ),
        );
        const top = p.points.reduce((a, q) => (q.altitude > a.altitude ? q : a));
        const l = label(
          new Date(p.date + 'T12:00:00Z').toLocaleString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'}) +
            ' · ' +
            Math.round(top.altitude) +
            '°',
          0.5,
        );
        l.position.copy(c).addScaledVector(toModel(top.altitude, top.azimuth), 13.4);
        overlay.add(l);
      });
    }
    if (fresh) S.view('iso', false);
  };

  S.recolor = () => {
    const sel = selected?.startsWith('el:') ? selected.slice(3) : null;
    for (const m of root.children) {
      if (!m.userData.key) continue;
      const key = m.userData.key,
        g = keyGroup(key),
        dim = houseGroup && g !== houseGroup && !key.startsWith('roof:');
      const col = new T.Color(surfaceColor(key));
      if (dim) col.lerp(new T.Color(themeColor('--fill') || '#f4f4f6'), 0.78);
      m.material.color.copy(col);
      m.material.emissive?.set(
        key === sel ? themeColor('--accent') : key === S.hover ? themeColor('--wall') || '#35373f' : 0x000000,
      );
      m.material.emissiveIntensity = key === sel ? 0.55 : 0.22;
    }
    for (const c of root.children) if (c.userData.edge) c.material.opacity = houseGroup ? 0.12 : 0.32;
  };
  S.update = () => {
    if (!S.host) return;
    S.build();
    S.recolor();
    draw();
  };
  S.view = (v, animate = true) => {
    const c = S.centre,
      dir = {
        sun: [-1.1, 1.55, 0.75],
        iso: [-1.05, 0.72, 1],
        front: [0, 0.32, 1],
        left: [-1, 0.32, 0],
        back: [0, 0.32, -1],
        top: [0, 1, 0.012],
      }[v] || [-1.05, 0.72, 1];
    const d = new T.Vector3(...dir).normalize();
    let dist = v === 'top' ? 40 : v === 'sun' ? 46 : 31;
    controls.target.copy(c);
    // Pull back until every facade label sits inside the frame, so a narrow canvas never cuts a label off.
    for (let i = 0; i <= LABEL_FIT_TRIES; i++) {
      camera.position.copy(c).addScaledVector(d, dist);
      camera.lookAt(c);
      camera.updateMatrixWorld();
      if (S.labelsInFrame()) break;
      dist *= LABEL_FIT_GROWTH;
    }
    controls.update();
    draw();
  };
  S.labelsInFrame = () => {
    const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0),
      p = new T.Vector3();
    return (S.facadeLabels || []).every(l =>
      [-1, 1].every(sg => {
        p.copy(l.position)
          .addScaledVector(right, sg * l.userData.halfW)
          .project(camera);
        return Math.abs(p.x) <= LABEL_FIT_FRAME && Math.abs(p.y) <= LABEL_FIT_FRAME;
      }),
    );
  };
  const hit = ev => {
    const r = renderer.domElement.getBoundingClientRect();
    pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, (-(ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const h = ray.intersectObjects(S.pick, false)[0];
    return h ? h.object.userData.key : null;
  };
  let down = null;
  renderer.domElement.addEventListener('pointerdown', ev => {
    down = [ev.clientX, ev.clientY];
  });
  renderer.domElement.addEventListener('pointerup', ev => {
    if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 4) return;
    const key = hit(ev);
    if (key && !key.startsWith('roof:')) {
      selected = 'el:' + key;
      renderDrawer();
    } else if (selected?.startsWith('el:')) {
      selected = null;
      renderDrawer();
    }
    S.update();
  });
  renderer.domElement.addEventListener('pointermove', ev => {
    if (ev.buttons) return;
    const key = hit(ev),
      tip = $('#houseTip');
    if (key !== S.hover) {
      S.hover = key;
      S.recolor();
      draw();
    }
    if (!tip) return;
    if (!key) {
      tip.hidden = true;
      renderer.domElement.style.cursor = '';
      return;
    }
    renderer.domElement.style.cursor = 'pointer';
    const r = S.host.getBoundingClientRect(),
      f = elementFlux(key),
      w = solarWindows()[key.startsWith('window:') ? key.slice(7) : ''],
      s = solarSurfaces()[key];
    tip.hidden = false;
    tip.innerHTML =
      '<b>' +
      esc(elementLabel(key)) +
      '</b>' +
      (houseLayer === 'sun' && (s || w)
        ? '<span>' + esc(fmt((s || w).kwh.with_neighbours, 1)) + ' kWh in January</span>'
        : f != null
          ? '<span>' + esc(fmt(f, 1)) + ' Btu/h·ft² at design</span>'
          : '');
    tip.style.left = Math.min(ev.clientX - r.left + 14, r.width - 220) + 'px';
    tip.style.top = ev.clientY - r.top + 14 + 'px';
  });
  renderer.domElement.addEventListener('pointerleave', () => {
    S.hover = null;
    const tip = $('#houseTip');
    if (tip) tip.hidden = true;
    S.recolor();
    draw();
  });
  const ro = new ResizeObserver(() => {
    if (!S.host) return;
    const w = S.host.clientWidth,
      h = S.host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  });
  S.attach = host => {
    if (S.host !== host) {
      ro.disconnect();
      S.host = host;
      host.appendChild(renderer.domElement);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      ro.observe(host);
    }
    const w = host.clientWidth,
      h = host.clientHeight;
    if (w && h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    S.update();
  };
  return S;
}

async function getJSON(path, opts) {
  const r = await fetch(path, {cache: 'no-store', ...opts});
  if (!r.ok) throw Error('HTTP ' + r.status);
  const ct = r.headers.get('content-type') || '';
  if (!ct.includes('json')) throw Error('Local API unavailable');
  return r.json();
}
async function listResources(type, params = {}) {
  let items = [],
    cursor = '';
  do {
    const q = new URLSearchParams({...params, per_page: '100'});
    if (cursor) q.set('after_cursor', cursor);
    const r = await fetch('/api/' + type + '?' + q, {cache: 'no-store'});
    if (!r.ok) throw Error('HTTP ' + r.status);
    items.push(...(await r.json()));
    cursor = r.headers.get('X-After-Cursor') || '';
  } while (cursor);
  return items;
}
const catalogTypes = [
  'assets',
  'ports',
  'connections',
  'rooms',
  'zones',
  'signals',
  'sources',
  'circuits',
  'calculations',
  'interval_profiles',
  'views',
  'source_panels',
];
function modelRecord(type, r) {
  const {object, live_mode, created_at, updated_at, metadata, ...fields} = r;
  const x = {...fields, meta: metadata || {}};
  if (type === 'connections') {
    x.from_port = x.from_port_id;
    x.to_port = x.to_port_id;
    delete x.from_port_id;
    delete x.to_port_id;
  }
  if (type === 'interval_profiles') {
    x.state_signal = x.state_signal_id;
    x.counter_signal = x.counter_signal_id;
    x.context_signal = x.context_signal_id;
  }
  return x;
}
const api = {
  resources: async () =>
    Object.fromEntries(
      await Promise.all(
        catalogTypes.map(async type => [
          type,
          (
            await listResources(
              type,
              ['assets', 'rooms', 'zones', 'connections', 'sources', 'circuits'].includes(type)
                ? {include: 'none'}
                : {},
            )
          ).map(r => modelRecord(type, r)),
        ]),
      ),
    ),
  latest: async () => {
    const ids = model.signals.map(s => s.id),
      batches = [];
    for (let i = 0; i < ids.length; i += 20)
      batches.push(getJSON('/api/signal_states?signal_id=' + encodeURIComponent(ids.slice(i, i + 20).join(','))));
    const states = (await Promise.all(batches)).flat();
    return {
      values: Object.fromEntries(
        states.map(s => [
          s.signal_id,
          {value: s.latest_observation?.value ?? null, time: s.latest_observation?.observed_at, quality: s.quality},
        ]),
      ),
    };
  },
  sources: async () => {
    const [collector, sources] = await Promise.all([getJSON('/api/collector'), listResources('source_statuses')]);
    return {
      mode: 'live',
      backend: collector.backend,
      collector,
      sources: sources.map(s => ({...s, last_ok: s.last_success_at, last_contact: s.last_contact_at})),
    };
  },
  intervals: async (id, hours) => {
    const r = await getJSON(
      '/api/interval_profiles/' +
        encodeURIComponent(id) +
        '/summary' +
        (hours ? '?hours=' + encodeURIComponent(hours) : ''),
    );
    return {summary: r, cycles: r.intervals.map(c => ({...c, start_time: c.start_at, stop_time: c.end_at}))};
  },
  events: async () => ({
    events: (
      await getJSON(
        '/api/events?per_page=100&occurred_at%5Bin_the_last%5D%5Bamount%5D=7&occurred_at%5Bin_the_last%5D%5Bunit%5D=days',
      )
    )
      .slice(0, 200)
      .map(e => ({...e, time: e.occurred_at, details: e.metadata})),
  }),
  poll: () => getJSON('/api/sources/viessmann/poll', {method: 'POST'}),
};
async function refreshLive(initial = false) {
  try {
    const [observations, sources] = await Promise.all([api.latest(), api.sources()]);
    live = {...observations, ...sources};
    localAvailable = true;
    if (
      initial &&
      !localStorage.getItem('niagara-mode') &&
      (live.backend !== 'hosted-sqlite' || live.collector?.connected)
    )
      mode = 'local';
    if (mode === 'local') {
      const calls = await Promise.allSettled([
        api.intervals(view('history').interval_profile, view('history').window_hours),
        api.events(),
      ]);
      if (calls[0].status === 'fulfilled') liveCycles = calls[0].value;
      if (calls[1].status === 'fulfilled') liveEvents = calls[1].value.events;
    }
  } catch {
    localAvailable = false;
    live = null;
  }
  if (!modalOpen && ((!initial && (mode === 'local' || page === 'settings')) || initial)) render();
}
// Views' route() runs only when the address names something; a bare click in the sidebar keeps a view's own state (roomSel).
function navigate(p) {
  const [pg, ...r] = String(p).split('/');
  page = pg || 'home';
  routeRest = r.join('/');
  query = '';
  selected = null;
  location.hash = page + (routeRest ? '/' + routeRest : '');
  if (!VIEWS[page] || routeRest) routePage();
  render();
  if (mode === 'local') refreshLive();
}
async function changeMode(v) {
  mode = v;
  localStorage.setItem('niagara-mode', v);
  selected = null;
  roomSel = null;
  if (typeof Home !== 'undefined') Home.setFigure('plan');
  if (mode !== 'local') {
    liveCycles = null;
    liveEvents = [];
  }
  if (mode === 'local') {
    await refreshLive();
  } else {
    model = structuredClone(defaultModel);
    rebuildStores();
    render();
  }
}
document.addEventListener('click', async e => {
  const V = VIEWS[page];
  if (V?.click && (await V.click(e))) return;
  if (placing && emitterDraft && e.target.closest?.('svg.fp')) {
    const q = FloorPlan.point(e);
    if (q && placeUnitAt(q)) {
      placing = false;
      render();
    }
    return;
  }
  const b = e.target.closest('button,[data-select],[data-zone],[data-nav],[data-edge]');
  if (!b) return;
  if (b.dataset.nav) {
    navigate(b.dataset.nav);
    return;
  }
  if (b.dataset.select) {
    selected = b.dataset.select;
    drawerTab = 'overview';
    renderDrawer();
    return;
  }
  if (b.dataset.zone) {
    selected = 'zone:' + b.dataset.zone;
    drawerTab = 'overview';
    renderDrawer();
    return;
  }
  if (b.dataset.edge) {
    editEdge(b.dataset.edge);
    return;
  }
  const act = b.dataset.action;
  if (!act) return;
  if (b.tagName === 'BUTTON' && b.type === 'submit' && act === 'close-modal') e.preventDefault();
  const [k, v] = act.split(':');
  if (V?.actions?.[k]) {
    await V.actions[k](v, e, b);
    return;
  }
  switch (k) {
    case 'sidebar':
      toggleSidebar();
      break;
    case 'navigate':
      navigate(v);
      break;
    case 'mode':
      changeMode(v);
      break;
    case 'range':
      range = Number(v);
      render();
      break;
    case 'grafana-config':
      navigate('settings/grafana');
      break;
    case 'grafana-save':
      saveGrafana($('#grafanaUrl')?.value);
      break;
    case 'grafana-clear':
      saveGrafana('');
      break;
    case 'system-tab':
      systemTab = v;
      selected = null;
      routeRest = v === 'map' ? '' : v;
      location.hash = 'system' + (routeRest ? '/' + routeRest : '');
      render();
      break;
    case 'room-filter':
      roomFilter = v;
      render();
      break;
    case 'close-drawer':
      selected = null;
      if (emitterDraft) {
        emitterDraft = null;
        placing = false;
        render();
      } else renderDrawer();
      break;
    case 'drawer':
      drawerTab = v;
      renderDrawer();
      break;
    case 'refresh':
      await refreshLive();
      toast(localAvailable ? 'Collector refreshed' : 'Collector unavailable');
      break;
    case 'poll-now': {
      const r = await pollHosted(true);
      toast(r?.error || (r?.skipped ? 'Poll rate limited' : r?.ok ? 'Viessmann readings stored' : 'Poll unavailable'));
      await refreshLive();
      break;
    }
    case 'export-model':
      exportModel();
      break;
    case 'add-edge':
      editEdge();
      break;
    case 'close-modal':
      closeModal();
      break;
    case 'clear-equipment':
      query = '';
      typeFilter = 'all';
      stateFilter = 'all';
      equipmentGroup = false;
      render();
      break;
    case 'clear-rooms':
      roomFilter = 'all';
      roomCircuit = 'all';
      render();
      break;
    case 'clear-events':
      eventQuery = '';
      eventKind = 'all';
      render();
      break;
    case 'source':
      sourceSelection = v;
      setRoute(v);
      render();
      break;
    case 'theme':
      setTheme(v);
      break;
    case 'copy-redirect':
      try {
        await navigator.clipboard.writeText(location.origin + '/api/oauth/callback');
        toast('Redirect URI copied');
      } catch {
        toast('Copy failed');
      }
      break;
    case 'graph-fit':
      setupMap(true);
      break;
    case 'zoom-out':
      mapScale = Math.max(mapFitScale($('#mapViewport')), mapScale - 0.15);
      setupMap();
      break;
    case 'zoom-in':
      mapScale = Math.min(2.5, mapScale + 0.15);
      setupMap();
      break;
    case 'map-focus':
      mapFocus = !mapFocus;
      render();
      break;
    case 'house-moves-reset':
      renoMoves = {};
      try {
        localStorage.removeItem(MOVES_KEY);
      } catch {}
      render();
      break;
    case 'emit-edit':
      startEmitterDraft(v);
      break;
    case 'emit-cancel':
      emitterDraft = null;
      placing = false;
      render();
      break;
    case 'emit-save':
      await saveEmitterDraft();
      break;
    case 'unit-add':
      placing = true;
      render();
      break;
    case 'unit-place':
      placing = Number(v);
      render();
      break;
    case 'unit-remove':
      if (emitterDraft) {
        emitterDraft.units.splice(Number(v), 1);
        placing = false;
        render();
      }
      break;
    case 'house-group':
      houseGroup = houseGroup === v ? null : v;
      render();
      break;
    case 'house-view':
      H3?.view(v);
      break;
    case 'house-reset':
      houseChoice = {...hEnv().base};
      housePhase = hEnv().installed;
      houseGroup = null;
      render();
      break;
  }
});

document.addEventListener('change', e => {
  if (VIEWS[page]?.change?.(e)) return;
  const t = e.target;
  if (t.id === 'modeSelect') changeMode(t.value);
  if (t.id === 'houseSelect') {
    houseId = t.value;
    try {
      localStorage.setItem('niagara-house', houseId);
    } catch {}
    roomSel = null;
    selected = null;
    render();
    return;
  }
  if (t.dataset.houseUnknown) {
    houseChoice = {...houseChoice, [t.dataset.houseUnknown]: t.value};
    render();
  }
  if (t.dataset?.unit !== undefined && emitterDraft) {
    const u = emitterDraft.units[Number(t.dataset.unit)],
      f = t.dataset.field,
      v = t.value;
    if (u) {
      const r = u.rating || (u.rating = {});
      if (f === 'type') {
        u.rating = {type: v, paint: r.paint, cover: r.cover};
      } else if (v === '') delete r[f];
      else r[f] = ['paint', 'cover'].includes(f) ? v : Number(v);
      if (f === 'count') {
        const t2 = lib().emitters.types[r.type],
          tab = t2 && lib().emitters.edr_per_section[t2.table];
        if (tab && !tab[String(r.count)]?.[String(r.height_in)]) delete r.height_in;
      }
      if (f === 'length_ft' && v !== '') u.length_ft = Number(v);
    }
    render();
  }
  if (t.dataset?.radiant && emitterDraft?.radiant) {
    emitterDraft.radiant[t.dataset.radiant] = t.value;
    render();
  }
  if (t.dataset?.move !== undefined) {
    setMove(t.dataset.move, t.value);
    render();
  }
  if (t.id === 'roomToken') roomToken = t.value;
  if (t.dataset.layer) {
    show[t.dataset.layer] = t.checked;
    render();
  }
  if (t.id === 'mapFocus') {
    mapFocus = t.checked;
    render();
  }
  if (t.name === 'assetType') {
    typeFilter = t.value;
    render();
  }
  if (t.name === 'assetState') {
    stateFilter = t.value;
    render();
  }
  if (t.id === 'equipGroup') {
    equipmentGroup = t.checked;
    render();
  }
  if (t.name === 'roomDemand') {
    roomFilter = t.value;
    render();
  }
  if (t.name === 'roomCircuit') {
    roomCircuit = t.value;
    render();
  }
  if (t.name === 'eventKind') {
    eventKind = t.value;
    render();
  }
});
document.addEventListener('input', e => {
  if (VIEWS[page]?.input?.(e)) return;
  if (e.target.dataset?.supply) {
    supplies()[e.target.dataset.supply] = Number(e.target.value);
    render();
    return;
  }
  if (e.target.id === 'equipSearch') {
    query = e.target.value;
    $('#equipRows').innerHTML = equipmentRows();
    const f = $('#equipFoot');
    if (f) f.textContent = footText(equipmentList().length, 'devices');
  }
  if (e.target.id === 'eventSearch') {
    eventQuery = e.target.value;
    $('#eventRows').innerHTML = eventRows();
    const f = $('#eventFoot');
    if (f) f.textContent = footText(eventList().length, 'events');
  }
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key?.toLowerCase() === 'b') {
    e.preventDefault();
    toggleSidebar();
    return;
  }
  if (VIEWS[page]?.keydown?.(e)) return;
  if (e.key === 'Enter' && e.target.id === 'grafanaUrl') {
    e.preventDefault();
    saveGrafana(e.target.value);
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.map-edge-hit')) {
    e.preventDefault();
    editEdge(e.target.dataset.edge);
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.diagram-node,tr[data-select],tr[data-zone]')) {
    e.preventDefault();
    selected = e.target.dataset.zone ? 'zone:' + e.target.dataset.zone : e.target.dataset.select;
    drawerTab = 'overview';
    renderDrawer();
    return;
  }
  if (e.key === 'Escape') {
    if (placing && !modalOpen) {
      placing = false;
      render();
      return;
    }
    if (emitterDraft && !modalOpen) {
      emitterDraft = null;
      render();
      return;
    }
    if (modalOpen) closeModal();
    else if (selected) {
      selected = null;
      renderDrawer();
    }
  }
});
document.addEventListener('mouseover', e => VIEWS[page]?.hover?.(e, true));
document.addEventListener('mouseout', e => VIEWS[page]?.hover?.(e, false));
window.addEventListener('resize', () => {
  if (onSystemMap()) setupMap();
});
window.addEventListener('hashchange', () => {
  const [p, ...r] = location.hash.slice(1).split('/'),
    rest = r.join('/');
  if (p !== page || rest !== routeRest) {
    if (p !== page || (p === 'system' && r.length < 2)) selected = null;
    page = p || 'home';
    routeRest = rest;
    routePage();
    render();
  }
});
let hostedPollBusy = false;
async function pollHosted(force = false) {
  if (hostedPollBusy || live?.backend !== 'hosted-sqlite' || !live.collector?.connected) return;
  const due = Date.parse(live.collector.next_due || '1970-01-01');
  if (!force && Number.isFinite(due) && Date.now() < due) return;
  hostedPollBusy = true;
  try {
    return await api.poll();
  } catch (e) {
    return {error: e.message};
  } finally {
    hostedPollBusy = false;
  }
}
function rebuildStores() {
  mock = simulatedStore(model);
  actual = recordedStore(model);
  calculateDemo();
}
if (typeof matchMedia === 'function')
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (themeChoice() === 'system') {
      applyTheme();
      if (model) render();
    }
  });
applyTheme();
async function init() {
  defaultModel = await api.resources().catch(() => getJSON('./system.json'));
  const shipped = await getJSON('./system.json').catch(() => null);
  if (shipped?.views) defaultModel.views = shipped.views;
  model = structuredClone(defaultModel);
  rebuildStores();
  routePage();
  render();
  await refreshLive(true);
  if (new URLSearchParams(location.search).get('oauth') === 'connected') {
    mode = 'local';
    localStorage.setItem('niagara-mode', 'local');
    render();
  }
  await pollHosted();
  if (live?.backend === 'hosted-sqlite') await refreshLive();
  setInterval(async () => {
    if (live?.backend === 'hosted-sqlite') {
      await pollHosted();
      await refreshLive();
    } else if (mode === 'local') await refreshLive();
  }, 30000);
}
init().catch(e => {
  $('#app').innerHTML = '<div class="empty"><b>Unable to initialize Niagara</b><p>' + esc(e.message) + '</p></div>';
});
