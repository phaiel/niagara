// The app states things one way. Fails a page that writes a state, a missing value or a degree itself instead of
// calling dist/lib/display.js, and keeps the COLOURS table and dist/theme.css in step.
import {readdirSync, readFileSync} from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(file, 'utf8');
const problems = [];

const RULES = [
  [/(['"`])(On|Off|Open|Closed|Firing|Standby|Idle|Running|Active|Inactive)\1/, 'a state word: use stateHtml()'],
  [/(['"`])(OK|Stale|Down|Fault|Unknown|Offline)\1/, 'a status word: use statusHtml()'],
  [/(['"`])[–—]\1|>[–—-]</, 'a missing value: use NONE'],
  [/fmt\([^()]*(\([^()]*\)[^()]*)*\)\)?\s*\+\s*(['"`])\s?(°(?!\w|\/)|Btu\/h['"`]|gpm|%['"`])/, 'a unit: use amount()'],
];
const pages = [
  'dist/app.js',
  ...readdirSync('dist/views')
    .filter(f => f.endsWith('.js'))
    .map(f => 'dist/views/' + f),
];
for (const file of pages) {
  read(file)
    .split('\n')
    .forEach((line, i) => {
      if (/^\s*\/\//.test(line)) return;
      for (const [rule, text] of RULES) {
        const hit = line.match(rule);
        if (hit) problems.push(`${file}:${i + 1} ${hit[0].slice(0, 40)}  ${text}`);
      }
    });
}

const context = vm.createContext({});
const {COLOURS} = vm.runInContext(read('dist/lib/display.js') + '\n;({COLOURS})', context);
const listed = COLOURS.flatMap(c => c.tokens);
const theme = read('dist/theme.css');
const colours = block =>
  Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,8}|rgb\([^)]*\));/gi)].map(m => [m[1], m[2]]));
const light = colours(theme.slice(0, theme.indexOf('@media')));
const dark = colours(theme.slice(theme.indexOf(":root[data-theme='dark']")));
const themed = Object.keys(light);
for (const token of themed)
  if (!listed.includes(token)) problems.push(`theme.css --${token} has no meaning in COLOURS`);
for (const token of listed)
  if (!themed.includes(token)) problems.push(`COLOURS lists --${token}, which theme.css lacks`);
for (const token of new Set(listed.filter((t, i) => listed.indexOf(t) !== i))) {
  problems.push(`--${token} has two meanings in COLOURS`);
}
for (const token of themed) if (!dark[token]) problems.push(`theme.css --${token} has no dark value`);
for (const token of Object.keys(dark)) if (!light[token]) problems.push(`theme.css dark --${token} has no light value`);

const channel = value => {
  const n = value / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
};
const luminance = colour => {
  const hex = colour.startsWith('#')
    ? colour.slice(1)
    : colour
        .match(/\d+/g)
        .slice(0, 3)
        .map(n => Number(n).toString(16).padStart(2, '0'))
        .join('');
  const full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map(i => channel(parseInt(full.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// Body text keeps 4.5:1. Status colours that the light theme already draws below that keep a 3:1 floor.
const TEXT = {
  ink: 4.5,
  'text-2': 4.5,
  'text-3': 4.5,
  accent: 4.5,
  'accent-strong': 4.5,
  warn: 4.5,
  fault: 4.5,
  wire: 4.5,
};
const STATUS = {on: 3, heat: 3, 'heat-strong': 4.5, cool: 3, 'cool-strong': 4.5};
for (const [name, tokens] of [
  ['light', light],
  ['dark', dark],
]) {
  for (const [token, floor] of Object.entries({...TEXT, ...STATUS})) {
    const ratio = contrast(tokens[token], tokens.paper);
    if (ratio + 0.05 < floor) problems.push(`${name} --${token} on --paper is ${ratio.toFixed(2)}, below ${floor}`);
  }
  const onInk = contrast(tokens['on-ink'], tokens.ink);
  if (onInk + 0.05 < 4.5) problems.push(`${name} --on-ink on --ink is ${onInk.toFixed(2)}, below 4.5`);
}

for (const problem of problems) console.log(problem);
if (problems.length) process.exit(1);
console.log(`PASS: states, statuses and units come from display.js; ${themed.length} colours have one meaning each`);
