'use strict';
// How the app states things: every colour's meaning, every quantity's units and rounding, every equipment state and
// every reading status. Pages call these functions; scripts/lint-display.mjs fails a page that words a state or formats
// a unit itself. docs/display-standard.md gives the reasons and the standards behind each table.

// What is shown when there is nothing to show.
const NONE = '–';

// One meaning per colour. `tokens` are the custom properties in dist/theme.css; lint-display checks that the two agree.
// Settings › Key draws this table.
const COLOURS = [
  {
    name: 'Gray',
    meaning: 'Normal, at rest, structure',
    tokens: [
      'text-2',
      'text-3',
      'canvas',
      'paper',
      'fill',
      'float',
      'fill-strong',
      'raised',
      'hair',
      'hair-strong',
      'wall',
      'partition',
      'glass',
      'fixture',
      'radiator',
      'wire',
    ],
  },
  {
    name: 'Ink',
    meaning: 'Readings, selected, pressable',
    tokens: ['ink', 'on-ink', 'accent', 'accent-strong', 'accent-tint', 'scrim'],
  },
  {name: 'Green', meaning: 'On', tokens: ['on']},
  {
    name: 'Orange',
    meaning: 'Heat, supply water, above setpoint',
    tokens: ['heat', 'heat-strong', 'heat-tint', 'heat-tint-2'],
  },
  {
    name: 'Blue',
    meaning: 'Cold, return water, below setpoint',
    tokens: ['cool', 'cool-strong', 'cool-tint', 'cool-tint-2'],
  },
  {name: 'Amber', meaning: 'Stale', tokens: ['warn', 'warn-tint']},
  {name: 'Red', meaning: 'Fault, down', tokens: ['fault', 'fault-tint']},
  {name: 'Yellow', meaning: 'Sun', tokens: ['sun-2', 'sun-1', 'sun-3']},
];

// Units as stored in the model → as written. `step` rounds to a multiple; `tight` means no space before the unit.
const QUANTITIES = {
  '°F': {unit: '°', tight: true, decimals: 0},
  // An angle, as a compass bearing.
  '°': {unit: '°', tight: true, decimals: 0},
  '%': {unit: '%', tight: true, decimals: 0},
  'BTU/h': {unit: 'Btu/h', step: 10, decimals: 0},
  gpm: {unit: 'gpm', decimals: 1},
  h: {unit: 'h', decimals: 0},
  'm³': {unit: 'm³', decimals: 1},
  starts: {unit: '', decimals: 0},
};
// Room air and temperature differences are read to a tenth; water, setpoints and outdoors to a degree.
const ROLE_DECIMALS = {temperature: 1, delta_t: 1};

// The two words for each on/off point, and what the point is called in an event.
const STATES = {
  burner_state: {noun: 'Burner', on: 'On', off: 'Off'},
  call: {noun: 'Call', on: 'On', off: 'Off'},
  end_switch: {noun: 'Valve', on: 'Open', off: 'Closed'},
  door: {noun: 'Door', on: 'Open', off: 'Closed'},
};
const PLAIN_STATE = {on: 'On', off: 'Off'};

// Whether a reading can be trusted. The words are Project Haystack's curStatus. OK is quiet; the others carry an icon,
// a word and a colour, so none depends on colour alone.
const STATUSES = {
  ok: {word: 'OK'},
  stale: {word: 'Stale', level: 'warn'},
  down: {word: 'Down', level: 'fault'},
  fault: {word: 'Fault', level: 'fault'},
  unknown: {word: 'Unknown'},
};
const QUALITY_STATUS = {
  good: 'ok',
  estimated: 'ok',
  simulated: 'ok',
  recorded: 'ok',
  stale: 'stale',
  unbound: 'unknown',
};
const qualityStatus = quality => QUALITY_STATUS[quality] || 'fault';

// ---- numbers ----
// Rounds half away from zero, so −0.05 and 0.05 read alike, and never writes −0.
function roundTo(v, step) {
  const r = Math.sign(v) * Math.round(Math.abs(v) / step + 1e-9) * step;
  return r === 0 ? 0 : r;
}
const fmt = (v, decimals = 1) =>
  typeof v === 'number'
    ? v.toLocaleString('en-US', {minimumFractionDigits: decimals, maximumFractionDigits: decimals})
    : (v ?? NONE);
const unitText = unit => QUANTITIES[unit]?.unit ?? unit ?? '';

// A quantity as text: 68.5°, 10,730 Btu/h, 13%. With `bare`, a column header carries the unit instead; degrees stay.
function amount(v, unit, role, bare = false) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return NONE;
  const q = QUANTITIES[unit] || {unit, decimals: 1};
  const decimals = ROLE_DECIMALS[role] ?? q.decimals;
  const text = fmt(roundTo(v, q.step || 10 ** -decimals), decimals);
  return q.tight ? text + q.unit : bare || !q.unit ? text : text + ' ' + q.unit;
}
const roomTemp = v => amount(v, '°F', 'temperature');
const degrees = v => amount(v, '°F');
// A difference from a target always carries its sign.
const offset = v => (v == null ? NONE : (v > 0 ? '+' : v < 0 ? '\u2212' : '') + amount(Math.abs(v), '°F', 'delta_t'));

// ---- times ----
const clock = t => {
  const d = new Date(t);
  return Date.now() - t < 864e5
    ? d.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'})
    : d.toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
};
function span(seconds) {
  const s = Math.max(0, seconds);
  if (s < 60) return Math.round(s) + ' s';
  if (s < 3600) return Math.round(s / 60) + ' min';
  return s < 172800 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' d';
}
function ago(t) {
  const s = (Date.now() - Date.parse(t)) / 1000;
  return t && Number.isFinite(s) ? span(s) : '';
}

// ---- marks ----
// The status light: filled when on, a ring when off, so shape says it as well as colour.
const light = on => '<i class="light' + (on ? ' on' : '') + '"></i>';
const stateWord = (role, v) => (STATES[role] || PLAIN_STATE)[v ? 'on' : 'off'];
// An on/off point: its light and its word, and when it took that state.
const stateHtml = (role, v, since) =>
  typeof v !== 'boolean'
    ? NONE
    : '<span class="state">' +
      light(v) +
      esc(stateWord(role, v)) +
      (since ? '<small>' + esc(clock(since)) + '</small>' : '') +
      '</span>';
// A reading that cannot be trusted, or equipment that has failed: icon, words, and for how long.
const statusHtml = (status, label = STATUSES[status].word, since) => {
  const level = STATUSES[status].level;
  return (
    '<span class="status ' +
    esc(level || 'quiet') +
    '">' +
    (level ? icon(level) : '') +
    esc(label) +
    (since ? '<small>' + esc(ago(since)) + '</small>' : '') +
    '</span>'
  );
};
// Any signal's current value, as HTML.
function signalHtml(id, bare) {
  const s = signal(id);
  const v = val(id);
  return s?.data_type === 'boolean' || typeof v === 'boolean'
    ? stateHtml(s?.meta?.role, v)
    : esc(typeof v === 'string' ? v : amount(v, s?.unit, s?.meta?.role, bare));
}
// The app's one label-and-value line.
const row = (label, value, cls = '') =>
  '<div class="row ' + esc(cls) + '"><span>' + label + '</span><b>' + value + '</b></div>';

// ---- the key ----
function keyHtml() {
  const swatch = c => '<i class="swatch" style="background:var(--' + esc(c.tokens[0]) + ')"></i>' + esc(c.name);
  return (
    '<h3>Color</h3>' +
    COLOURS.map(c => row(swatch(c), esc(c.meaning), 'key')).join('') +
    '<h3>State</h3>' +
    row(light(true) + 'Filled', 'On, open', 'key') +
    row(light(false) + 'Ring', 'Off, closed', 'key') +
    '<h3>Reading</h3>' +
    row(statusHtml('stale'), 'Older than its limit', 'key') +
    row(statusHtml('down'), 'No contact with the device', 'key') +
    row(statusHtml('fault'), 'Device reports a problem', 'key') +
    row(statusHtml('unknown'), 'Nothing connected', 'key') +
    row(NONE, 'No value', 'key')
  );
}
