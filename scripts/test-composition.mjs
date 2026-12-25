// Frontend composition: the UI is assembled from resource APIs, signal roles and connection records.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {appScripts, SIGNAL_FOR} from './ui-harness.mjs';

const source = readFileSync('dist/app.js', 'utf8');
const seed = JSON.parse(readFileSync('dist/system.json', 'utf8'));

function boot() {
  const root = {innerHTML: ''},
    overlay = {innerHTML: ''},
    klass = {add() {}, remove() {}},
    calls = [],
    dom = {};
  const document = {
    activeElement: null,
    body: {
      insertAdjacentHTML() {},
      append(el) {
        calls.push({toast: el.innerHTML});
      },
    },
    querySelector(s) {
      return s === '#app' ? root : s === '#overlay' ? overlay : s === '.app' ? {classList: klass} : (dom[s] ?? null);
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {},
    getElementById() {
      return null;
    },
    createElement() {
      return {remove() {}};
    },
  };
  const ctx = vm.createContext({
    document,
    window: {addEventListener() {}},
    location: {hash: '', origin: 'https://example.com', search: ''},
    localStorage: {
      getItem() {
        return null;
      },
      setItem() {},
    },
    URL,
    URLSearchParams,
    structuredClone,
    requestAnimationFrame() {},
    console,
    setTimeout,
    calls,
  });
  ctx.fetch = async (url, opts = {}) => {
    calls.push({url: String(url), method: opts.method || 'GET', body: opts.body});
    return ctx.respond(String(url), opts);
  };
  for (const {filename, code} of appScripts()) vm.runInContext(code, ctx, {filename});
  vm.runInContext(SIGNAL_FOR, ctx);
  ctx.seed = structuredClone(seed);
  vm.runInContext('model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores()', ctx);
  return {ctx, root, overlay, calls, dom, run: code => vm.runInContext(code, ctx)};
}
const json = (body, headers = {}) =>
  new Response(JSON.stringify(body), {headers: {'content-type': 'application/json', ...headers}});

// 1. No signal ID is hard-coded in the frontend; everything resolves through roles.
{
  const literals = seed.signals.map(s => s.id).filter(id => source.includes(`'${id}'`) || source.includes(`"${id}"`));
  assert.deepEqual(literals, [], 'signal IDs must not appear as literals in app.js');
  assert.ok(
    seed.signals.every(s => s.meta?.role),
    'every signal declares a role',
  );
}

// 2. Renaming a signal keeps every mode working because lookups go through asset + role.
{
  const {run, root} = boot();
  run(`for(const s of model.signals)if(s.id==='boiler.active')s.id='vitodens.burner_state';for(const p of model.interval_profiles)if(p.state_signal==='boiler.active')p.state_signal='vitodens.burner_state';
       for(const v of model.views)JSON.stringify(v).includes('boiler.active')&&Object.assign(v,JSON.parse(JSON.stringify(v).replaceAll('boiler.active','vitodens.burner_state')));rebuildStores()`);
  assert.equal(run(`signalFor('boiler','burner_state')`), 'vitodens.burner_state');
  run(`mode='demo';page='overview';selected=null;render()`);
  assert.ok(root.innerHTML.includes('aria-label="On, 109°"'), 'simulated burner state follows the renamed signal');
  run(`mode='snapshot';render()`);
  assert.equal(run(`val('vitodens.burner_state')`), true, 'recorded store is keyed by role');
  assert.equal(run(`quality('vitodens.burner_state')`), 'recorded');
}

// 3. Manifold branches are wired from connection records.
{
  const {run, root} = boot();
  const living = run(`JSON.stringify(traceBranch('radman',zone('living')))`);
  assert.deepEqual(JSON.parse(living), {
    supply: 'radman.supply_living',
    return: 'radman.return_living',
    links: [
      'radman.supply_living>valve_living.in',
      'valve_living.out>emit_living.in',
      'emit_living.out>radman.return_living',
    ],
    complete: true,
    missing: [],
  });
  // Re-pipe the living branch onto a new manifold tapping: the drawing follows the record, not the port name.
  run(`model.ports.push({id:'radman.tap_7',asset_id:'radman',name:'Tapping 7',medium:'water',direction:'out'});
       model.connections.find(c=>c.id==='radman.supply_living>valve_living.in').from_port='radman.tap_7';rebuildStores()`);
  const moved = JSON.parse(run(`JSON.stringify(traceBranch('radman',zone('living')))`));
  assert.equal(moved.supply, 'radman.tap_7');
  assert.equal(moved.complete, true);
  run(`mode='demo';page='topology';show.control=true;show.measurement=true;render()`);
  assert.equal(
    (root.innerHTML.match(/class="map-edge-hit"/g) || []).length,
    run('model.connections.length'),
    'every connection still has a drawn route',
  );
  assert.ok(!root.innerHTML.includes('Not wired'), 'fully recorded branches carry no warning');
  // A branch whose valve-to-emitter pipe is not recorded is reported, not invented.
  run(`model.connections=model.connections.filter(c=>c.id!=='valve_bed1.out>emit_bed1.in');render()`);
  const branch = JSON.parse(run(`JSON.stringify(traceBranch('radman',zone('bed1')))`));
  assert.equal(branch.complete, false);
  assert.ok(branch.missing.some(m => /outlet/.test(m)));
  assert.ok(root.innerHTML.includes('Not wired'), 'incomplete branches are labelled on the map');
  // Removing the supply takeoff leaves the branch unwired.
  run(`model.connections=model.connections.filter(c=>c.from_port!=='radman.tap_7')`);
  assert.deepEqual(JSON.parse(run(`JSON.stringify(traceBranch('radman',zone('living')).missing)`)).slice(0, 1), [
    'supply takeoff',
  ]);
}

// 4. Telemetry is fetched from /api/signal_states in batches of at most 20 signals.
{
  const {ctx, run, calls} = boot();
  ctx.respond = url => {
    const ids = new URL(url, 'https://x').searchParams.get('signal_id').split(',');
    return json(
      ids.map(id => ({
        signal_id: id,
        quality: 'good',
        latest_observation: {value: 1, observed_at: '2026-12-21T20:00:00.000Z'},
      })),
    );
  };
  const result = await run('api.latest()');
  const batches = calls
    .filter(c => c.url.startsWith('/api/signal_states'))
    .map(c => new URL(c.url, 'https://x').searchParams.get('signal_id').split(','));
  assert.equal(batches.length, Math.ceil(seed.signals.length / 20));
  assert.ok(batches.every(b => b.length <= 20));
  assert.deepEqual(
    [...batches.flat()].sort(),
    seed.signals.map(s => s.id).sort(),
    'each signal requested exactly once',
  );
  assert.equal(Object.keys(result.values).length, seed.signals.length);
}

// 5. Resource lists follow X-After-Cursor until exhausted.
{
  const {ctx, run, calls} = boot();
  ctx.respond = url => {
    const c = new URL(url, 'https://x').searchParams.get('after_cursor');
    return c ? json([{id: 'b'}], {'X-After-Cursor': ''}) : json([{id: 'a'}], {'X-After-Cursor': 'next'});
  };
  const items = await run(`listResources('assets')`);
  assert.deepEqual(JSON.parse(JSON.stringify(items.map(i => i.id))), ['a', 'b']);
  assert.equal(calls.length, 2);
}

// 6. Simulated, recorded and live data never mix.
{
  const {run} = boot();
  run(`mode='local';live={backend:'timescaledb',values:{}};localAvailable=true`);
  assert.equal(run(`val(signalFor('boiler','modulation'))`), null, 'live mode never falls back to simulated values');
  assert.equal(run(`quality(signalFor('boiler','modulation'))`), 'unbound');
  run(`mode='demo'`);
  assert.equal(run(`val(signalFor('boiler','modulation'))`), 12.6);
  run(`mode='snapshot'`);
  assert.equal(run(`val(signalFor('boiler','modulation'))`), 10.5, 'recorded value from the real poll');
  assert.equal(
    run(`val(signalFor('boiler','supply_temperature'))`),
    null,
    'MQTT signals were not part of the recorded Viessmann poll',
  );
  run(`liveEvents=[{time:'x',signal_id:'z',state:true,kind:'transition'}];liveCycles={cycles:[1]}`);
  await run(`changeMode('demo')`);
  assert.equal(run('liveEvents.length'), 0, 'leaving live mode drops live events');
  assert.equal(run('liveCycles'), null);
}

// 7. Editing a connection outside live mode is a dry run applied to the local view only.
{
  const {ctx, run, calls, dom} = boot();
  ctx.respond = (url, opts) =>
    json({resource: {...JSON.parse(opts.body), id: 'boiler.supply>radpump.in', object: 'connection', metadata: {}}});
  run(`mode='demo'`);
  const handlers = {};
  Object.assign(dom, {
    '#edgeFrom': {value: 'boiler.supply', innerHTML: ''},
    '#edgeTo': {value: 'radpump.in', innerHTML: ''},
    '#edgeKind': {value: 'supply'},
    '#edgeProv': {checked: true},
    '#edgeForm': {
      set onsubmit(f) {
        handlers.submit = f;
      },
    },
  });
  run(`editEdge(null)`);
  await handlers.submit({preventDefault() {}});
  const writes = calls.filter(c => c.method && c.method !== 'GET');
  assert.ok(
    calls.some(c => c.toast?.includes('nothing was saved')),
    'the user is told the edit was not saved',
  );
  assert.equal(writes.length, 1);
  assert.ok(writes[0].url.includes('simulate=true'), 'demo edits are validated with simulate=true');
  assert.ok(run(`model.connections.some(c=>c.id==='boiler.supply>radpump.in')`), 'applied to the local view');
  assert.ok(
    !run(`defaultModel.connections.some(c=>c.id==='boiler.supply>radpump.in')`),
    'the saved model is untouched',
  );
}

console.log(
  'PASS: frontend composition (roles, connection-driven branches, batched signal_states, cursor paging, isolated data modes, dry-run edits)',
);

// 8. Simulated values do not depend on the order the API returns signals in.
{
  const a = boot(),
    b = boot();
  b.run('model.signals.reverse();rebuildStores()');
  assert.equal(
    a.run('JSON.stringify(Object.entries(mock).sort())'),
    b.run('JSON.stringify(Object.entries(mock).sort())'),
  );
  assert.equal(a.run(`val(signalFor('boiler','supply_temperature'))`), 109.7);
  assert.equal(a.run(`val(signalFor('ufman','supply_temperature'))`), 92.3);
  console.log('PASS: simulated values are independent of API ordering');
}
