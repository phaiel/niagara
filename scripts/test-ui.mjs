import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {loadApp} from './ui-harness.mjs';
// Shell, System, History and Settings. Views in dist/views have their own tests (test-ui-views.mjs and one file per
// view); the room and emitter model behind Home and Plan is tested in test-model.mjs.
const {ctx, root, overlay, toasts, evalCode, seed} = loadApp();
const LIVE0 =
  'live={backend:"hosted-sqlite",collector:{connected:false,polls:0,samples:0},sources:[],values:{}};localAvailable=true';
// Visible copy: text nodes plus the attributes a reader sees (tooltips, accessible names, placeholders).
const texts = html =>
  [...html.matchAll(/>([^<]+)</g)]
    .map(m => m[1])
    .concat([...html.matchAll(/\b(?:title|aria-label|placeholder)="([^"]*)"/g)].map(m => m[1]))
    .map(t =>
      t
        .replace(/&#39;/g, "'")
        .replace(/&[a-z]+;/g, ' ')
        .trim(),
    )
    .filter(Boolean);
function noSentences(html, where) {
  for (const t of texts(html)) {
    assert.ok(!/\.$/.test(t), where + ' ends a sentence: ' + t);
    assert.ok(!/[a-z]\. +[A-Z]/.test(t), where + ' has a sentence break: ' + t);
  }
  for (const old of [
    'Not connected',
    'Grafana · stored observations',
    'Layer visibility',
    'Selection focus',
    'not as-built verified',
    'leave blank',
    'Check the redirect URI',
    'Validated',
    'Observed burner intervals',
    'Lifetime average',
    'Burns under',
    'Open in Grafana',
    'Hydronics overview',
    'System map',
    'House model ·',
  ])
    assert.ok(!html.includes(old), where + ' still says ' + old);
}
const railOf = html =>
  [...html.matchAll(/data-nav="([a-z]+)"[^>]*>(?:(?!<\/button>).)*?<span class="nav-text">([^<]+)<\/span>/g)].map(m => [
    m[1],
    m[2],
  ]);
// Home and Plan read the house snapshot; the tests hand it over as loaded so no fetch starts.
const show = (p, extra = '') => {
  evalCode(`page=${JSON.stringify(p)};routeRest='';selected=null;houseFor=mode;routePage();${extra};render()`);
  return root.innerHTML;
};

{
  // 1. The rail: six labelled destinations in every data mode; Home is the default; the old
  //    House and Rooms hashes land on Plan and Home.
  assert.equal(loadApp().evalCode('page'), 'home', 'Home is the default route');
  evalCode(
    `${LIVE0};houseData={...houseSnaps};houseFor='demo';housePhase='current';houseChoice={...houseSnaps.envelope.data.base}`,
  );
  for (const m of ['demo', 'snapshot', 'local']) {
    evalCode(`mode=${JSON.stringify(m)};houseFor=mode`);
    for (const p of ['home', 'system', 'history', 'plan', 'settings']) {
      const html = show(p);
      assert.ok(html.includes('class="content page-' + p), m + ' ' + p);
      assert.deepEqual(
        railOf(html),
        [
          ['home', 'Home'],
          ['system', 'System'],
          ['history', 'History'],
          ['plan', 'Plan'],
          ['settings', 'Settings'],
        ],
        m + ' ' + p + ' rail',
      );
      assert.ok(html.includes('data-nav="' + p + '" title="'), p + ' is on the rail');
      assert.match(html, new RegExp('class="nav active" data-nav="' + p + '"'), p + ' is the active rail item');
      assert.equal(
        (html.match(/class="nav-group"/g) || []).length,
        3,
        'live pages, design pages and settings are separate groups',
      );
      assert.ok(html.includes('id="modeSelect"'), 'the data-mode select sits in the sidebar');
      for (const gone of ['overview', 'topology', 'equipment', 'rooms', 'house', 'events', 'integrations'])
        assert.ok(!html.includes('data-nav="' + gone + '"'), m + ' ' + p + ' rail has no ' + gone);
    }
    for (const [p, to] of [
      ['house', 'plan'],
      ['rooms', 'home'],
    ]) {
      assert.ok(show(p).includes('class="content page-' + to), m + ' ' + p + ' lands on ' + to);
      assert.equal(evalCode('page'), to);
    }
  }
  // a planned house (the renovation) has no live equipment: its rail is Plan and Settings, and live pages land on Plan
  evalCode(`houseId='niagara-renovation';mode='demo'`);
  for (const p of ['home', 'system', 'history']) {
    const html = show(p);
    assert.equal(evalCode('page'), 'plan', p + ' on a planned house');
    assert.deepEqual(railOf(html), [
      ['plan', 'Plan'],
      ['settings', 'Settings'],
    ]);
  }
  {
    const html = show('plan');
    assert.match(
      html,
      /<select id="houseSelect"[^>]*>.*<option value="niagara-renovation" selected>Niagara renovation<\/option>/,
      'the sidebar names the selected house',
    );
    assert.equal(evalCode('curHouse().phase'), 'renovated');
  }
  evalCode(`houseId='niagara'`);
  assert.equal(evalCode('curHouse().live'), true);
  assert.ok(!show('home').includes('side-collapsed'), 'the sidebar starts open');
  evalCode('toggleSidebar()');
  assert.equal(evalCode(`localStorage.getItem('niagara-sidebar')`), 'collapsed');
  {
    const html = show('home');
    assert.match(html, /class="app side-collapsed"/, 'a new render keeps it folded');
    assert.match(html, /side-toggle"[^>]*aria-label="Expand sidebar" aria-expanded="false"/);
    for (const id of ['houseSelect', 'modeSelect'])
      assert.ok(html.includes('id="' + id + '"'), id + ' is still there when folded');
  }
  evalCode('toggleSidebar()');
  assert.equal(evalCode(`localStorage.getItem('niagara-sidebar')`), 'open');
  console.log(
    'PASS: rail of five labelled destinations in every data mode, Home by default, old House and Rooms hashes land on Plan and Home; a planned house shows Plan and Settings',
  );

  // 2. Old hashes redirect to where their content went, with the matching System sub-view; unknown pages go Home.
  evalCode('mode="demo"');
  for (const [from, to, tab] of [
    ['overview', 'home'],
    ['topology', 'system', 'map'],
    ['equipment', 'system', 'devices'],
    ['events', 'system', 'events'],
    ['analytics', 'plan'],
    ['history', 'history'],
    ['integrations', 'settings'],
    ['nonsense', 'home'],
  ]) {
    const html = show(from);
    assert.equal(evalCode('page'), to, from);
    if (tab) assert.equal(evalCode('systemTab'), tab, from);
    assert.ok(html.includes('class="content page-' + to), from + ' renders ' + to);
  }
  evalCode(`navigate('equipment')`);
  assert.equal(evalCode('page+"/"+systemTab'), 'system/devices');
  evalCode(`navigate('system/events')`);
  assert.equal(evalCode('page+"/"+systemTab'), 'system/events');
  {
    const R = JSON.parse(evalCode('JSON.stringify(REDIRECTS)'));
    assert.equal(R.rooms, 'home');
    assert.equal(R.house, 'plan');
  }
  // selection rides in the address: #system/<tab>/<device>
  evalCode(`page='system';routeRest='devices/boiler';selected=null;routePage();render()`);
  assert.equal(evalCode('systemTab'), 'devices');
  assert.ok(overlay.innerHTML.includes('Vitodens 100-W'));
  assert.equal(evalCode('systemRest()'), 'devices/boiler');
  evalCode(`navigate('system/map/valve_living')`);
  assert.equal(evalCode('page+"/"+systemTab+"/"+selected'), 'system/map/valve_living');
  assert.ok(overlay.innerHTML.includes('Living area valve'));
  // without the Home view script (as in the composition test) the landing page falls back to System
  evalCode(`{const h=VIEWS.home;delete VIEWS.home;page='overview';selected=null;render();VIEWS.home=h}`);
  assert.equal(evalCode('page'), 'system');
  console.log(
    'PASS: old hashes redirect (overview, topology, equipment, events, analytics, integrations), System routes carry tab and selection',
  );

  // 3. System: the schematic with the boiler card and circuits table beside it, each number once; Devices and Events as
  //    sub-views; selecting a device opens its side detail.
  let html = show('system', "systemTab='map'");
  for (const t of [
    'id="hydronicSvg"',
    '>Schematic<',
    '>Devices<',
    '>Events<',
    'Vitodens 100-W',
    '<i class="light on"></i>On</span>',
    'Operating hours',
    '>471 h<',
    'Burner starts',
    '>778<',
    '>Outside<',
    '>46°<',
    '>13%<',
    '>Circuits<',
    '>Cast iron<',
    '>10,730<',
    '>4,400<',
    '>13.0°<',
    '>1 / 5<',
    '>2 / 2<',
    'Btu/h',
    '>110°<',
    '>99°<',
    '>1.7 gpm<',
    'Water °F',
    'Add connection',
  ])
    assert.ok(html.includes(t), 'System shows ' + t);
  assert.match(html, /role="tab" aria-selected="true" data-action="system-tab:map"/);
  for (const t of ['71.2', '72.7', '98.8', '109.1', '10,725', 'BTU/h', '°F</text>'])
    assert.ok(!html.includes(t), 'System does not show ' + t);
  {
    const nums = texts(html.slice(html.indexOf('class="content'))).filter(t => /^[-−+]?\d/.test(t)),
      dup = nums.filter((t, i) => nums.indexOf(t) !== i);
    assert.deepEqual(dup, [], 'no number appears twice on the System page');
  }
  evalCode('show.control=true;show.measurement=true;render()');
  html = root.innerHTML;
  assert.equal(
    (html.match(/class="map-edge-hit"/g) || []).length,
    seed.connections.length,
    'all current model connections have a rendered route',
  );
  assert.ok(!html.includes('unmapped endpoints'));
  evalCode(
    'const edge=model.connections.find(e=>e.id==="boiler.supply>separator.primary_supply");edge.to_port="radpump.in";render()',
  );
  assert.ok(root.innerHTML.includes('boiler.supply → radpump.in'));
  evalCode('model=structuredClone(seed);rebuildStores();show.control=false;show.measurement=false');
  // in Recorded mode only the Viessmann poll exists: the boiler supply annotation falls back to the common supply
  evalCode(`mode='snapshot';render()`);
  assert.ok(root.innerHTML.includes('>109°<'), 'recorded common supply on the boiler outlet');
  evalCode(`mode='demo'`);
  html = show('system', "systemTab='devices'");
  for (const t of ['Search devices', '>Reading<', 'Vitodens 100-W', '1-36 of 36 devices'])
    assert.ok(html.includes(t), 'Devices shows ' + t);
  assert.ok(!html.includes('<canvas'));
  evalCode('query="vitodens";typeFilter="all";stateFilter="all"');
  assert.equal(evalCode('equipmentList().length'), 1);
  evalCode('query=""');
  evalCode('systemTab="devices";selected="boiler";drawerTab="ports";render()');
  assert.ok(overlay.innerHTML.includes('Edit connection'));
  assert.ok(overlay.innerHTML.includes('Ports'));
  evalCode('drawerTab="signals";renderDrawer()');
  assert.ok(overlay.innerHTML.includes('Burner'));
  evalCode('drawerTab="overview";renderDrawer()');
  assert.ok(overlay.innerHTML.includes('Recent events'), 'device detail lists its recent events');
  assert.ok(overlay.innerHTML.includes('13%'), 'Devices: the detail lists every reading');
  evalCode('systemTab="map";render()');
  assert.ok(
    overlay.innerHTML.includes('Heating gas year') &&
      !overlay.innerHTML.includes('13%') &&
      !overlay.innerHTML.includes('109.7'),
    'Schematic: the detail leaves out readings already on the page',
  );
  html = show('system', "systemTab='events'");
  for (const t of [
    '>Device<',
    '>Living, dining, kitchen<',
    '>Thermostat heat call<',
    '1-4 of 4 events',
    'data-zone="living"',
  ])
    assert.ok(html.includes(t), 'Events shows ' + t);
  evalCode('page="system";routeRest="";routePage();selected="zone:living";drawerTab="overview";render()');
  assert.ok(overlay.innerHTML.includes('<span>Valve</span><b><span class="state">'));
  console.log(
    'PASS: System schematic with boiler card and circuits table (each number once), every map edge, edited endpoint, Devices and Events sub-views, device and room detail',
  );

  // 4. systemFaults(): faults that belong to no room, in each condition, with thresholds from config, and the rail badge.
  const faults = () => JSON.parse(evalCode('JSON.stringify(systemFaults())'));
  const iso = s => `new Date(Date.now()-${s}*1000).toISOString()`;
  assert.equal(
    readFileSync('dist/system.json', 'utf8'),
    readFileSync('local/config/system.json', 'utf8'),
    'both system.json copies are identical',
  );
  {
    const F = seed.views.find(v => v.id === 'system').faults;
    for (const k of ['outdoor', 'gateway'])
      assert.ok(Number.isFinite(F[k].stale_after_seconds) && F[k].stale_after_seconds > 0, k + ' threshold in config');
    assert.ok(F.boiler.roles.length && F.meters.kind && F.collector.label);
  }
  evalCode(`model=structuredClone(seed);rebuildStores();mode='demo';${LIVE0}`);
  assert.deepEqual(faults(), [], 'the simulation has no faults');
  assert.ok(!show('system').includes('nav-badge'), 'no badge without faults');
  evalCode(
    `model.signals.push({id:'boiler.fault_code',label:'Fault code',asset_id:'boiler',zone_id:null,data_type:'string',unit:'',source_id:'viessmann',binding:{},meta:{role:'fault_code'}});mock['boiler.fault_code']='F.4'`,
  );
  assert.deepEqual(faults(), [
    {id: 'fault:boiler.fault_code', device: 'boiler', status: 'fault', label: 'Boiler fault F.4', since: null},
  ]);
  html = show('system');
  assert.match(html, /class="nav-badge fault">1<\/span>/, 'System carries a fault count');
  assert.ok(html.includes('aria-label="System · 1 fault"'));
  assert.ok(html.includes('title="System · Boiler fault F.4"'));
  assert.ok(html.includes('>Faults<') && html.includes('Boiler fault F.4'), 'the fault is listed beside the schematic');
  assert.match(
    html,
    /class="diagram-node\s+fault\s*"[^>]*data-select="boiler"/,
    'the boiler is outlined on the schematic',
  );
  assert.ok(html.includes('class="map-fault fault"'));
  for (const p of ['home', 'history', 'settings'])
    assert.ok(show(p).includes('aria-label="System · 1 fault"'), 'badge on ' + p);
  evalCode(`page='system';systemTab='devices';selected='boiler';drawerTab='overview';render()`);
  assert.ok(
    overlay.innerHTML.includes('>Faults<') &&
      overlay.innerHTML.includes('Boiler fault F.4') &&
      !overlay.innerHTML.includes('Fault code'),
    'device detail opens on its fault',
  );
  evalCode(`systemTab='map';render()`);
  assert.equal(
    (root.innerHTML + overlay.innerHTML).split('F.4<').length - 1,
    1,
    'on the schematic the fault reads once, beside the drawing',
  );
  evalCode(`page='system';systemTab='devices';selected=null;render()`);
  assert.ok(root.innerHTML.includes('Fault <span class="filter-count">(1)</span>'));
  evalCode(`systemTab='map'`);
  for (const [v, want] of [
    [0, []],
    ['', []],
    [false, []],
    [null, []],
    [true, ['Boiler fault']],
    [17, ['Boiler fault 17']],
  ]) {
    evalCode(`mock['boiler.fault_code']=${JSON.stringify(v)}`);
    assert.deepEqual(
      faults().map(f => f.label),
      want,
      'fault code ' + JSON.stringify(v),
    );
  }
  evalCode(`mode='snapshot';actual['boiler.fault_code']='F.9'`);
  assert.deepEqual(
    faults().map(f => f.label),
    ['Boiler fault F.9'],
    'a recorded fault code counts',
  );
  // Live mode: a collector with fresh sources and readings has no faults
  const fresh = (o = {}) =>
    evalCode(
      `mode='local';localAvailable=true;model=structuredClone(seed);rebuildStores();live={backend:'timescaledb',collector:{connected:true},sources:[{id:'viessmann',last_ok:${iso(10)}},{id:'mqtt',last_contact:${iso(10)}}],values:{'weather.outdoor':{value:40,time:${iso(10)},quality:'good'},'rad.flow':{value:1.6,time:${iso(10)},quality:'good'},'uf.flow':{value:1.1,time:${iso(10)},quality:'good'}}};${o.then || ''}`,
    );
  const lim = k => seed.views.find(v => v.id === 'system').faults[k].stale_after_seconds;
  fresh();
  assert.deepEqual(faults(), [], 'live and fresh');
  fresh({then: `live.values['weather.outdoor'].time=${iso(lim('outdoor') + 60)}`});
  assert.deepEqual(
    faults().map(f => [f.label, f.device, f.status]),
    [['Outdoor sensor stale', 'weather', 'stale']],
    'outdoor older than its limit',
  );
  assert.ok(faults()[0].since);
  fresh({then: `live.values['weather.outdoor'].time=${iso(lim('outdoor') - 60)}`});
  assert.deepEqual(faults(), [], 'outdoor inside its limit');
  fresh({then: `live.values['weather.outdoor'].quality='stale'`});
  assert.deepEqual(
    faults().map(f => f.label),
    ['Outdoor sensor stale'],
    'server marked stale',
  );
  fresh({then: `delete live.values['weather.outdoor']`});
  assert.deepEqual(
    faults().map(f => f.label),
    ['Outdoor sensor stale'],
    'no outdoor reading',
  );
  fresh({
    then: `live.values['weather.outdoor'].time=${iso(lim('outdoor') + 60)};view('system').faults.outdoor.stale_after_seconds=${lim('outdoor') * 10}`,
  });
  assert.deepEqual(faults(), [], 'the limit comes from config');
  fresh({then: `localAvailable=false`});
  assert.deepEqual(
    faults().map(f => [f.label, f.device]),
    [['Collector offline', null]],
    'collector unreachable hides what depends on it',
  );
  fresh({then: `live.backend='hosted-sqlite';live.collector.connected=false`});
  assert.deepEqual(
    faults().map(f => f.label),
    ['Collector not authorized'],
    'hosted collector not authorized',
  );
  fresh({
    then: `live.sources[1].last_contact=${iso(lim('gateway') + 60)};delete live.values['rad.flow'];delete live.values['uf.flow']`,
  });
  assert.deepEqual(
    faults().map(f => [f.label, f.device]),
    [['Gateway offline', 'rs485']],
    'gateway silent past its limit hides the meters behind it',
  );
  fresh({then: `delete live.values['rad.flow']`});
  assert.deepEqual(
    faults().map(f => [f.label, f.device]),
    [['Cast iron meter · No reading', 'radmeter']],
    'a heat meter with no reading',
  );
  fresh({then: `live.values['uf.flow'].quality='stale'`});
  assert.deepEqual(
    faults().map(f => f.label),
    ['Underfloor meter · No reading'],
    'a stale meter reading',
  );
  fresh({
    then: `live.sources=[{id:'viessmann',last_ok:${iso(10)}}];live.values={'weather.outdoor':live.values['weather.outdoor']}`,
  });
  assert.deepEqual(faults(), [], 'a source that never reported is not deployed');
  fresh({then: `localAvailable=false`});
  evalCode(`mode='demo'`);
  assert.deepEqual(faults(), [], 'staleness and connections count only in Live mode');
  fresh({then: `localAvailable=false`});
  html = show('system');
  assert.ok(html.includes('class="fault-row" data-nav="settings"'), 'the collector fault links to Settings');
  assert.equal(evalCode(`ago(new Date(Date.now()-25*60000).toISOString())`), '25 min');
  evalCode(`mode='demo';model=structuredClone(seed);rebuildStores();${LIVE0}`);
  console.log(
    'PASS: systemFaults() for a boiler fault code, stale outdoor sensor, offline collector and gateway, meter with no reading; thresholds from config; rail badge, schematic outline and detail',
  );

  // 5. History: burner cycles over the configured window; Grafana panels only when Grafana is configured.
  html = show('history');
  for (const t of [
    '>History<',
    '>Burner cycles<',
    'Average burn · lifetime',
    'Gas today',
    '>5.0 <',
    '>m³<',
    'No cycles',
  ])
    assert.ok(html.includes(t), 'History shows ' + t);
  assert.ok(!html.includes('>36.3 <'), 'Simulation does not show a lifetime burn beside an empty cycle list');
  assert.ok(
    !html.includes('<iframe') && !html.includes('grafana-empty') && !html.includes('>Grafana<'),
    'no empty Grafana card',
  );
  evalCode(`profile('burner').short_seconds=300;render()`);
  assert.ok(root.innerHTML.includes('Under 5 min · 7 d'), 'the short-burn limit comes from the interval profile');
  evalCode(`model=structuredClone(seed);rebuildStores()`);
  evalCode('live={collector:{grafana_url:"https://grafana.example.com"}};render()');
  html = root.innerHTML;
  assert.ok(html.includes('/d-solo/niagara-telemetry/'));
  assert.ok(html.includes('panelId=1'));
  assert.equal((html.match(/<iframe/g) || []).length, seed.views.find(v => v.id === 'history').grafana_panels.length);
  assert.ok(!html.includes('<canvas'));
  evalCode(
    `mode='local';localAvailable=true;live={backend:'timescaledb',collector:{connected:true},sources:[],values:{}};liveCycles={summary:{hours:72,avg_minutes:21.5,short_cycles:3},cycles:[{start_time:'2026-12-21T10:00:00Z',duration_seconds:1290,completeness:'complete'}]};render()`,
  );
  html = root.innerHTML;
  for (const t of ['Average burn · 3 d', '>21.5 <', '>3<', '21.5 min', '>Complete<'])
    assert.ok(html.includes(t), 'live History shows ' + t);
  evalCode(`liveCycles.summary.hours=12;render()`);
  assert.ok(root.innerHTML.includes('Average burn · 12 h'), 'a window under a day reads in hours');
  evalCode(`mode='demo';liveCycles=null;${LIVE0}`);
  console.log('PASS: History with burner cycles, short-burn limit from config, Grafana panels only when configured');

  // 6. Settings: data sources, OAuth, Grafana setup and the model export.
  html = show('settings', "sourceSelection='viessmann'");
  assert.ok(html.includes('/api/oauth/start'));
  assert.ok(html.includes('/api/oauth/callback'));
  for (const t of ['>Data sources<', '>Grafana<', '>Model<', '>Appearance<'])
    assert.ok(html.includes(t), 'Settings lists ' + t);
  html = show('settings', "sourceSelection='appearance'");
  for (const t of ['>System<', '>Light<', '>Dark<']) assert.ok(html.includes(t), 'Appearance offers ' + t);
  evalCode(`navigate('settings/grafana')`);
  assert.equal(evalCode('sourceSelection'), 'grafana');
  html = root.innerHTML;
  assert.ok(html.includes('id="grafanaUrl"') && html.includes('data-action="grafana-save"'), 'Grafana is set up here');
  assert.ok(html.includes('>Not configured<'));
  assert.equal(evalCode(`saveGrafana('https://user:pw@grafana.example.com')`), false);
  assert.ok(toasts.at(-1).includes('Invalid Grafana URL'));
  assert.equal(evalCode(`saveGrafana('https://grafana.example.com')`), true);
  assert.equal(evalCode('grafanaBase()'), 'https://grafana.example.com');
  assert.ok(root.innerHTML.includes('>Configured<'));
  assert.ok(show('history').includes('<iframe'), 'History shows panels once configured');
  evalCode(`saveGrafana('')`);
  assert.equal(evalCode('grafanaBase()'), null);
  assert.ok(!show('history').includes('<iframe'));
  html = show('settings', "sourceSelection='model'");
  for (const t of [
    'data-action="export-model"',
    'Export JSON',
    '>Assets<',
    '>' + seed.assets.length + '<',
    '>Connections<',
    '>' + seed.connections.length + '<',
  ])
    assert.ok(html.includes(t), 'Model panel shows ' + t);
  // radiators with no rating are configuration still to enter: counted here, per room, and nowhere on Home or Plan
  {
    const n = evalCode('unsizedRadiators().length'),
      rooms = JSON.parse(evalCode('JSON.stringify([...new Set(unsizedRadiators().map(x=>x.zone.name))])'));
    assert.ok(n > 0, 'the seed has radiators without sizes');
    assert.ok(html.includes('<span>Radiators without size</span><b>' + n + '</b>'));
    for (const r of rooms) assert.ok(html.includes('>' + r + '</a>'), 'Settings lists ' + r);
    evalCode(
      `asset('emit_bed2').meta.plan.units.forEach(u=>u.rating={type:'cast_iron_column',count:3,height_in:26,sections:10})`,
    );
    assert.equal(
      evalCode('unsizedRadiators().length'),
      n - JSON.parse(evalCode(`JSON.stringify(asset('emit_bed2').meta.plan.units.length)`)),
      'sizing a room takes it off the list',
    );
    evalCode('model=structuredClone(seed);rebuildStores()');
  }
  evalCode(`page='settings';routeRest='model';routePage();render()`);
  assert.equal(evalCode('sourceSelection'), 'model');
  evalCode(
    `location.search='?oauth=failed';live={backend:'hosted-sqlite',collector:{connected:false},sources:[],values:{}};sourceSelection='viessmann';render();location.search=''`,
  );
  assert.ok(root.innerHTML.includes('OAuth exchange failed'));
  evalCode(LIVE0);
  console.log(
    'PASS: Settings with data sources, OAuth start and callback, Grafana URL saved and validated, model export',
  );

  // 7. No sentences on these pages: labels, values, units and icons only, in every data mode, with faults showing.
  evalCode(
    `model.signals.push({id:'boiler.fault_code',label:'Fault code',asset_id:'boiler',zone_id:null,data_type:'string',unit:'',source_id:'viessmann',binding:{},meta:{role:'fault_code'}});mock['boiler.fault_code']='F.4'`,
  );
  for (const m of ['demo', 'snapshot', 'local']) {
    evalCode(`mode=${JSON.stringify(m)};${LIVE0}`);
    for (const [p, setup] of [
      ['system', "systemTab='map'"],
      ['system', "systemTab='devices'"],
      ['system', "systemTab='events'"],
      ['history', ''],
      ...['viessmann', 'mqtt', 'home_assistant', 'thermostat', 'db', 'grafana', 'model', 'appearance', 'key'].map(
        id => ['settings', `sourceSelection='${id}'`],
      ),
    ]) {
      html = show(p, setup);
      noSentences(html, m + ' ' + p + ' ' + setup);
    }
    for (const sel of ['boiler', 'radman', 'weather', 'zone:living'])
      for (const tab of ['overview', 'ports', 'signals']) {
        evalCode(`page='system';systemTab='map';selected=${JSON.stringify(sel)};drawerTab='${tab}';render()`);
        noSentences(overlay.innerHTML, m + ' detail ' + sel + ' ' + tab);
      }
  }
  evalCode(`mode='local';localAvailable=false;page='system';systemTab='map';selected=null;render()`);
  noSentences(root.innerHTML, 'collector offline');
  evalCode(`mode='demo';model=structuredClone(seed);rebuildStores();${LIVE0};selected=null`);
  console.log('PASS: no sentences on System, History, Settings or device detail in any data mode');

  // 8. A new circuit, a re-bound metric and an added source panel render from configuration with no page-specific code.
  evalCode(
    'mode="demo";model=structuredClone(seed);defaultModel=structuredClone(seed);model.circuits.push({id:"basement",label:"Basement",asset_id:"basement-manifold",members:["basement-manifold"],color:"#667aaa",signals:{btu:"basement.btu"}});model.assets.push({id:"basement-manifold",name:"Basement manifold",kind:"manifold",meta:{}});model.signals.push({id:"basement.btu",label:"Heat",asset_id:"basement-manifold",unit:"BTU/h",data_type:"number",meta:{}},{id:"basement.temp",label:"Supply",asset_id:"basement-manifold",unit:"°F",data_type:"number",meta:{}});mock["basement.btu"]=2344;mock["basement.temp"]=94.2;page="system";systemTab="map";render()',
  );
  assert.ok(root.innerHTML.includes('>Basement<'));
  assert.ok(root.innerHTML.includes('>2,340<'), 'heat to the nearest 10 Btu/h');
  evalCode('view("system").summary[0].metrics[1].signal="basement.temp";render()');
  assert.ok(root.innerHTML.includes('>94°<'));
  evalCode(
    'model.source_panels.push({id:"test",label:"Test integration",icon:"sensor",status:"planned",fields:[{label:"Mapped zones",value_from:"zone_count"}]});sourceSelection="test";page="settings";render()',
  );
  assert.ok(root.innerHTML.includes('Test integration'));
  assert.ok(root.innerHTML.includes('Mapped zones'));
  evalCode(
    'model.ports.push({id:"basement-manifold.in",asset_id:"basement-manifold",direction:"in",medium:"water"});model.connections.push({id:"extra",from_port:"separator.secondary_supply_ci",to_port:"basement-manifold.in",kind:"supply"});page="system";systemTab="map";render()',
  );
  assert.ok(root.innerHTML.includes('Unpositioned equipment'));
  assert.ok(root.innerHTML.includes('data-edge="extra"'));
  evalCode(
    `model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();sourceSelection='viessmann';selected=null;${LIVE0}`,
  );
  console.log('PASS: new circuit, re-bound metric, added source panel and new map asset render from configuration');
}
