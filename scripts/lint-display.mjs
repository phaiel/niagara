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
const themed = [...read('dist/theme.css').matchAll(/--([\w-]+):\s*(?:#[0-9a-f]{3,8}|rgb\([^)]*\));/gi)].map(m => m[1]);
for (const token of themed)
  if (!listed.includes(token)) problems.push(`theme.css --${token} has no meaning in COLOURS`);
for (const token of listed)
  if (!themed.includes(token)) problems.push(`COLOURS lists --${token}, which theme.css lacks`);
for (const token of new Set(listed.filter((t, i) => listed.indexOf(t) !== i))) {
  problems.push(`--${token} has two meanings in COLOURS`);
}

for (const problem of problems) console.log(problem);
if (problems.length) process.exit(1);
console.log(`PASS: states, statuses and units come from display.js; ${themed.length} colours have one meaning each`);
