// Escaping, checked twice: the lint catches the mistakes it claims to, and a hostile model renders as plain text.
import assert from 'node:assert/strict';
import {lint} from './lint-html.mjs';
import {appScripts, loadApp} from './ui-harness.mjs';

const found = code => lint([{filename: 'case.js', code: 'const esc = v => v; ' + code}]).map(v => v.source);
const cases = [
  ['a plain member', `const f = r => '<b>' + r.name + '</b>'`, ['r.name']],
  ['an escaped member', `const f = r => '<b>' + esc(r.name) + '</b>'`, []],
  ['an attribute', `const f = r => 'data-id="' + r.id + '"'`, ['r.id']],
  ['a template literal', 'const f = r => `<b>${r.name}</b>`', ['r.name']],
  ['one branch of a conditional', `const f = r => '<b>' + (r.ok ? 'yes' : r.name) + '</b>'`, ['r.name']],
  ['a value through a variable', `const f = r => { const n = r.name; return '<b>' + n + '</b>'; }`, ['n']],
  ['a text function', `const name = r => r.name; const f = r => '<b>' + name(r) + '</b>'`, ['name(r)']],
  ['a markup function', `const b = r => '<b>' + esc(r.x) + '</b>'; const f = r => '<p>' + b(r) + '</p>'`, []],
  [
    'an argument that lands in markup',
    `const row = v => '<b>' + v + '</b>'; const a = r => row('<i>x</i>'); const c = r => row(r.name)`,
    ['r.name'],
  ],
  ['a sum is escaped whole', `const f = p => '<rect x="' + (p.x + 12) + '"/>'`, ['p.x + 12']],
  ['a difference is a number', `const f = p => '<rect x="' + (p.x - 12) + '"/>'`, []],
  ['a constant table', `const T = {a: 'x'}; const f = k => '<b>' + T[k] + '</b>'`, []],
  ['a direct innerHTML', `const f = (el, r) => { el.innerHTML = r.name; }`, ['r.name']],
];
for (const [name, code, expected] of cases) assert.deepEqual(found(code), expected, name);
assert.deepEqual(
  lint(appScripts()).map(v => `${v.file}:${v.line} ${v.source}`),
  [],
  'the page scripts are clean',
);

// Every free-text field of the model carries markup that would break out of text and of an attribute.
const ATTACK = `"'><img src=x onerror=alert(1)>`;
const TEXT = new Set(['name', 'label', 'description', 'model', 'protocol', 'unit', 'floor', 'title', 'value']);
const poison = node => {
  for (const [key, value] of Object.entries(node)) {
    if (value && typeof value === 'object') poison(value);
    else if (typeof value === 'string' && TEXT.has(key)) node[key] = value + ATTACK;
  }
};
const {ctx, root, overlay, evalCode, simulate, seed} = loadApp();
simulate();
poison(seed);
ctx.poisoned = seed;
evalCode('model=structuredClone(poisoned);defaultModel=structuredClone(poisoned);rebuildStores()');
let pages = 0;
let carried = 0;
const check = where => {
  const html = root.innerHTML + overlay.innerHTML;
  assert.ok(!html.includes('<img'), where + ' lets model text through as markup');
  pages += 1;
  carried += html.includes('&lt;img') ? 1 : 0;
};
const routes = ['home', 'system/map', 'system/devices', 'system/events', 'analytics', 'history', 'plan'];
for (const panel of seed.source_panels) routes.push('settings/' + panel.id);
for (const mode of ['demo', 'snapshot', 'local']) {
  for (const route of routes) {
    evalCode(`mode='${mode}';houseFor=mode;roomSel=null;selected=null;page='${route.split('/')[0]}'`);
    evalCode(`routeRest='${route.split('/')[1] ?? ''}';routePage();render()`);
    check(`${mode} ${route}`);
  }
}
evalCode(`mode='demo';houseFor=mode;page='system';systemTab='map'`);
for (const id of [...seed.assets.map(a => a.id), ...seed.zones.map(z => 'zone:' + z.id)]) {
  for (const tab of ['overview', 'ports', 'signals']) {
    evalCode(`selected='${id}';drawerTab='${tab}';render()`);
    check(`${id} ${tab}`);
  }
}
for (const room of JSON.parse(evalCode('JSON.stringify(phaseRooms(curHouse().phase).map(r=>r.id))'))) {
  for (const page of ['home', 'plan']) {
    evalCode(`page='${page}';selected=null;roomSel='${room}';render()`);
    check(`${page} ${room}`);
  }
}
assert.ok(carried > pages / 2, 'the hostile text reaches most pages, escaped');
console.log(`PASS: ${cases.length} lint cases; hostile model text stays text on ${pages} screens`);
