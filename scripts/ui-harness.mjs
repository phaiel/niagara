// Shared harness for the UI tests: loads every script that dist/index.html lists, in order,
// into one vm context with the same DOM stubs as scripts/test-ui.mjs. Each view's tests live in its own file.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const START = /init\(\)\.catch\(\s*e\s*=>\s*\{[\s\S]*$/; // the call that boots the page; tests drive the app themselves
// Every page script in load order, without the boot call.
export const appScripts = () =>
  [...readFileSync('dist/index.html', 'utf8').matchAll(/<script src="\.\/([^"]+\.js)"/g)].map(m => ({
    filename: 'dist/' + m[1],
    code: readFileSync('dist/' + m[1], 'utf8').replace(START, ''),
  }));
// The theme's raw values, for scripts that ask the page for one.
const THEME = Object.fromEntries(
  [...readFileSync('dist/theme.css', 'utf8').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2]]),
);
// The signal an asset reports in a role, for tests that must not name signal IDs.
export const SIGNAL_FOR =
  'var signalFor=(assetId,role)=>model.signals.find(s=>s.asset_id===assetId&&s.meta?.role===role)?.id??null';
export function loadApp() {
  const root = {innerHTML: ''},
    overlay = {innerHTML: ''},
    klass = {add() {}, remove() {}, toggle() {}},
    toasts = [];
  const document = {
    activeElement: null,
    querySelector(s) {
      return s === '#app' ? root : s === '#overlay' ? overlay : s === '.app' ? {classList: klass} : null;
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {},
    getElementById() {
      return null;
    },
    createElement() {
      return {
        remove() {},
        set innerHTML(v) {
          toasts.push(v);
        },
      };
    },
    body: {append() {}},
  };
  const store = {};
  const ctx = vm.createContext({
    document,
    window: {addEventListener() {}, dispatchEvent() {}},
    Event,
    location: {hash: '', origin: 'https://example.com', search: ''},
    localStorage: {
      getItem(k) {
        return k in store ? store[k] : null;
      },
      setItem(k, v) {
        store[k] = String(v);
      },
      removeItem(k) {
        delete store[k];
      },
    },
    URL,
    URLSearchParams,
    structuredClone,
    requestAnimationFrame() {},
    setTimeout() {},
    console,
    btoa,
    getComputedStyle: () => ({getPropertyValue: name => THEME[name] ?? ''}),
  });
  for (const {filename, code} of appScripts()) vm.runInContext(code, ctx, {filename});
  const evalCode = s => vm.runInContext(s, ctx);
  evalCode(SIGNAL_FOR);
  const seed = JSON.parse(readFileSync('dist/system.json', 'utf8'));
  ctx.seed = seed;
  evalCode('model=structuredClone(seed); defaultModel=structuredClone(seed); rebuildStores()');
  const snap = k => JSON.parse(readFileSync('dist/analytics/' + k + '.json', 'utf8'));
  const snaps = {
    house: snap('house'),
    envelope: snap('envelope'),
    solar: snap('solar'),
    rooms: snap('rooms.simulation'),
  };
  ctx.houseSnaps = snaps;
  // Simulation mode with the house snapshot already loaded, as the page has it once loadHouse() resolves.
  const simulate = () =>
    evalCode(
      `mode='demo';live={backend:"hosted-sqlite",collector:{connected:false,polls:0,samples:0},sources:[],values:{}};localAvailable=true;houseData={...houseSnaps};houseFor=mode;housePhase=houseSnaps.house.data.installed||'current';houseChoice={...houseSnaps.envelope.data.base};selected=null`,
    );
  return {ctx, root, overlay, toasts, evalCode, seed, snaps, simulate};
}
