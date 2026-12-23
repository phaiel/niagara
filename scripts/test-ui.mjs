import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';import {loadApp} from './ui-harness.mjs';
// Shell, System, History and Settings, plus the legacy House and Rooms pages until they retire. Views in dist/views
// have their own tests (test-ui-views.mjs and one file per view).
const {ctx,root,overlay,toasts,evalCode,seed}=loadApp();
const LIVE0='live={backend:"hosted-sqlite",collector:{connected:false,polls:0,samples:0},sources:[],values:{}};localAvailable=true';
// Visible copy: text nodes plus the attributes a reader sees (tooltips, accessible names, placeholders).
const texts=html=>[...html.matchAll(/>([^<]+)</g)].map(m=>m[1]).concat([...html.matchAll(/\b(?:title|aria-label|placeholder)="([^"]*)"/g)].map(m=>m[1])).map(t=>t.replace(/&#39;/g,"'").replace(/&[a-z]+;/g,' ').trim()).filter(Boolean);
function noSentences(html,where){for(const t of texts(html)){assert.ok(!/\.$/.test(t),where+' ends a sentence: '+t);assert.ok(!/[a-z]\. +[A-Z]/.test(t),where+' has a sentence break: '+t)}
 for(const old of ['Not connected','Grafana · stored observations','Layer visibility','Selection focus','not as-built verified','leave blank','Check the redirect URI','Validated','Observed burner intervals','Lifetime average','Burns under','Open in Grafana','Hydronics overview','System map','House model ·'])assert.ok(!html.includes(old),where+' still says '+old)}
const railOf=html=>[...html.matchAll(/data-nav="([a-z]+)"[^>]*>(?:(?!<\/button>).)*?<span class="nav-text">([^<]+)<\/span>/g)].filter(m=>!m[0].includes('app-tab')).map(m=>[m[1],m[2]]);
// Home and Plan read the house snapshot; the tests hand it over as loaded so no fetch starts.
const show=(p,extra='')=>{evalCode(`page=${JSON.stringify(p)};routeRest='';selected=null;houseFor=mode;routePage();${extra};render()`);return root.innerHTML};

{
// 1. The rail: five labelled destinations in every data mode; Home is the default and the app tab goes there; House and
//    Rooms render by hash but stay off the rail.
assert.equal(loadApp().evalCode('page'),'home','Home is the default route');
evalCode(`${LIVE0};houseData={...houseSnaps};houseFor='demo';housePhase='current';houseChoice={...houseSnaps.envelope.data.base}`);
for(const m of ['demo','snapshot','local']){evalCode(`mode=${JSON.stringify(m)};houseFor=mode`);
 for(const p of ['home','system','history','plan','settings']){const html=show(p);assert.ok(html.includes('class="content page-'+p),m+' '+p);
  assert.deepEqual(railOf(html),[['home','Home'],['system','System'],['history','History'],['plan','Plan'],['settings','Settings']],m+' '+p+' rail');
  assert.ok(html.includes('data-nav="'+p+'" title="'),p+' is on the rail');assert.match(html,new RegExp('class="nav active" data-nav="'+p+'"'),p+' is the active rail item');
  assert.ok(html.includes('class="app-tab" data-nav="home"'));assert.ok(html.includes('id="modeSelect"'),'the data-mode select stays in the header');
  for(const gone of ['overview','topology','equipment','rooms','house','analytics','events','integrations'])assert.ok(!html.includes('data-nav="'+gone+'"'),m+' '+p+' rail has no '+gone)}
 for(const p of ['house','rooms'])assert.ok(show(p).includes('class="content page-'+p),m+' '+p+' still renders by hash')}
console.log('PASS: rail of five labelled destinations in every data mode, Home by default, House and Rooms off the rail');

// 2. Old hashes redirect to where their content went, with the matching System sub-view; unknown pages go Home.
evalCode('mode="demo"');
for(const [from,to,tab] of [['overview','home'],['topology','system','map'],['equipment','system','devices'],['events','system','events'],['analytics','history'],['integrations','settings'],['nonsense','home']]){
 const html=show(from);assert.equal(evalCode('page'),to,from);if(tab)assert.equal(evalCode('systemTab'),tab,from);assert.ok(html.includes('class="content page-'+to),from+' renders '+to)}
evalCode(`navigate('equipment')`);assert.equal(evalCode('page+"/"+systemTab'),'system/devices');
evalCode(`navigate('system/events')`);assert.equal(evalCode('page+"/"+systemTab'),'system/events');
assert.equal(JSON.parse(evalCode('JSON.stringify(REDIRECTS)')).rooms,'home','Rooms redirects Home once its page retires');
// selection rides in the address: #system/<tab>/<device>; showDevice() opens a device on the schematic
evalCode(`page='system';routeRest='devices/boiler';selected=null;routePage();render()`);assert.equal(evalCode('systemTab'),'devices');assert.ok(overlay.innerHTML.includes('Vitodens 100-W'));assert.equal(evalCode('systemRest()'),'devices/boiler');
evalCode(`showDevice('valve_living')`);assert.equal(evalCode('page+"/"+systemTab+"/"+selected'),'system/map/valve_living');assert.ok(overlay.innerHTML.includes('Living room valve'));
// without the Home view script (as in the composition test) the landing page falls back to System
evalCode(`{const h=VIEWS.home;delete VIEWS.home;page='overview';selected=null;render();VIEWS.home=h}`);assert.equal(evalCode('page'),'system');
console.log('PASS: old hashes redirect (overview, topology, equipment, events, analytics, integrations), System routes carry tab and selection');

// 3. System: the schematic with the boiler card and circuits table beside it, each number once; Devices and Events as
//    sub-views; selecting a device opens its side detail.
let html=show('system',"systemTab='map'");
for(const t of ['id="hydronicSvg"','>Schematic<','>Devices<','>Events<','Vitodens 100-W','>Firing<','Operating hours','>471 h<','Burner starts','>778<','>Outside<','>46°<','>12.6 %<','>Circuits<','>Cast iron<','>10,730<','>4,400<','>13.0°<','>2 / 6<','>1 / 2<','Btu/h','>110°<','>99°<','>1.65 gpm<','Water °F','Add connection'])assert.ok(html.includes(t),'System shows '+t);
assert.match(html,/role="tab" aria-selected="true" data-action="system-tab:map"/);
for(const t of ['71.2','72.7','98.8','109.1','10,725','BTU/h','°F</text>'])assert.ok(!html.includes(t),'System does not show '+t);
{const nums=texts(html.slice(html.indexOf('class="content'))).filter(t=>/^[-−+]?\d/.test(t)),dup=nums.filter((t,i)=>nums.indexOf(t)!==i);assert.deepEqual(dup,[],'no number appears twice on the System page')}
evalCode('show.control=true;show.measurement=true;render()');html=root.innerHTML;assert.equal((html.match(/class="map-edge-hit"/g)||[]).length,seed.connections.length,'all current model connections have a rendered route');assert.ok(!html.includes('unmapped endpoints'));
evalCode('const edge=model.connections.find(e=>e.id==="boiler.supply>separator.primary_supply");edge.to_port="radpump.in";render()');assert.ok(root.innerHTML.includes('boiler.supply → radpump.in'));
evalCode('model=structuredClone(seed);rebuildStores();show.control=false;show.measurement=false');
// in Recorded mode only the Viessmann poll exists: the boiler supply annotation falls back to the common supply
evalCode(`mode='snapshot';render()`);assert.ok(root.innerHTML.includes('>109°<'),'recorded common supply on the boiler outlet');evalCode(`mode='demo'`);
html=show('system',"systemTab='devices'");for(const t of ['Search devices','>Reading<','Vitodens 100-W','1-38 of 38 devices'])assert.ok(html.includes(t),'Devices shows '+t);assert.ok(!html.includes('<canvas'));
evalCode('query="vitodens";typeFilter="all";stateFilter="all"');assert.equal(evalCode('equipmentList().length'),1);evalCode('query=""');
evalCode('systemTab="devices";selected="boiler";drawerTab="ports";render()');assert.ok(overlay.innerHTML.includes('Edit connection'));assert.ok(overlay.innerHTML.includes('Ports'));
evalCode('drawerTab="signals";renderDrawer()');assert.ok(overlay.innerHTML.includes('Burner'));
evalCode('drawerTab="overview";renderDrawer()');assert.ok(overlay.innerHTML.includes('Recent events'),'device detail lists its recent events');assert.ok(overlay.innerHTML.includes('12.6 %'),'Devices: the detail lists every reading');
evalCode('systemTab="map";render()');assert.ok(overlay.innerHTML.includes('Heating gas year')&&!overlay.innerHTML.includes('12.6 %')&&!overlay.innerHTML.includes('109.7'),'Schematic: the detail leaves out readings already on the page');
html=show('system',"systemTab='events'");for(const t of ['>Device<','>Living room<','>Thermostat heat call<','1-4 of 4 events','data-zone="living"'])assert.ok(html.includes(t),'Events shows '+t);
evalCode('page="rooms";selected="zone:living";drawerTab="overview";render()');assert.ok(overlay.innerHTML.includes('End switch'));
console.log('PASS: System schematic with boiler card and circuits table (each number once), every map edge, edited endpoint, Devices and Events sub-views, device and room detail');

// 4. systemFaults(): faults that belong to no room, in each condition, with thresholds from config, and the rail badge.
const faults=()=>JSON.parse(evalCode('JSON.stringify(systemFaults())'));
const iso=s=>`new Date(Date.now()-${s}*1000).toISOString()`;
assert.equal(readFileSync('dist/system.json','utf8'),readFileSync('local/config/system.json','utf8'),'both system.json copies are identical');
{const F=seed.views.find(v=>v.id==='system').faults;for(const k of ['outdoor','gateway'])assert.ok(Number.isFinite(F[k].stale_after_seconds)&&F[k].stale_after_seconds>0,k+' threshold in config');assert.ok(F.boiler.roles.length&&F.meters.kind&&F.collector.label)}
evalCode(`model=structuredClone(seed);rebuildStores();mode='demo';${LIVE0}`);assert.deepEqual(faults(),[],'the simulation has no faults');
assert.ok(!show('system').includes('rail-badge'),'no badge without faults');
evalCode(`model.signals.push({id:'boiler.fault_code',label:'Fault code',asset_id:'boiler',zone_id:null,data_type:'string',unit:'',source_id:'viessmann',binding:{},meta:{role:'fault_code'}});mock['boiler.fault_code']='F.4'`);
assert.deepEqual(faults(),[{id:'fault:boiler.fault_code',device:'boiler',label:'Boiler fault F.4',since:null}]);
html=show('system');assert.match(html,/class="rail-badge"><svg[^>]*>.*?<\/svg>1<\/span>/,'System carries a fault count');assert.ok(html.includes('aria-label="System · 1 fault"'));assert.ok(html.includes('title="System · Boiler fault F.4"'));
assert.ok(html.includes('>Faults<')&&html.includes('Boiler fault F.4'),'the fault is listed beside the schematic');assert.match(html,/class="diagram-node\s+fault\s*"[^>]*data-select="boiler"/,'the boiler is outlined on the schematic');assert.ok(html.includes('class="map-fault"'));
for(const p of ['home','history','settings'])assert.ok(show(p).includes('aria-label="System · 1 fault"'),'badge on '+p);
evalCode(`page='system';systemTab='devices';selected='boiler';drawerTab='overview';render()`);assert.ok(overlay.innerHTML.includes('>Faults<')&&overlay.innerHTML.includes('Boiler fault F.4')&&!overlay.innerHTML.includes('Fault code'),'device detail opens on its fault');
evalCode(`systemTab='map';render()`);assert.equal((root.innerHTML+overlay.innerHTML).split('F.4<').length-1,1,'on the schematic the fault reads once, beside the drawing');
evalCode(`page='system';systemTab='devices';selected=null;render()`);assert.ok(root.innerHTML.includes('Fault <span class="filter-count">(1)</span>'));evalCode(`systemTab='map'`);
for(const [v,want] of [[0,[]],['',[]],[false,[]],[null,[]],[true,['Boiler fault']],[17,['Boiler fault 17']]]){evalCode(`mock['boiler.fault_code']=${JSON.stringify(v)}`);assert.deepEqual(faults().map(f=>f.label),want,'fault code '+JSON.stringify(v))}
evalCode(`mode='snapshot';actual['boiler.fault_code']='F.9'`);assert.deepEqual(faults().map(f=>f.label),['Boiler fault F.9'],'a recorded fault code counts');
// Live mode: a collector with fresh sources and readings has no faults
const fresh=(o={})=>evalCode(`mode='local';localAvailable=true;model=structuredClone(seed);rebuildStores();live={backend:'timescaledb',collector:{connected:true},sources:[{id:'viessmann',last_ok:${iso(10)}},{id:'mqtt',last_contact:${iso(10)}}],values:{'weather.outdoor':{value:40,time:${iso(10)},quality:'good'},'rad.flow':{value:1.6,time:${iso(10)},quality:'good'},'uf.flow':{value:1.1,time:${iso(10)},quality:'good'}}};${o.then||''}`);
const lim=k=>seed.views.find(v=>v.id==='system').faults[k].stale_after_seconds;
fresh();assert.deepEqual(faults(),[],'live and fresh');
fresh({then:`live.values['weather.outdoor'].time=${iso(lim('outdoor')+60)}`});assert.deepEqual(faults().map(f=>[f.label,f.device]),[['Outdoor sensor stale','weather']],'outdoor older than its limit');assert.ok(faults()[0].since);
fresh({then:`live.values['weather.outdoor'].time=${iso(lim('outdoor')-60)}`});assert.deepEqual(faults(),[],'outdoor inside its limit');
fresh({then:`live.values['weather.outdoor'].quality='stale'`});assert.deepEqual(faults().map(f=>f.label),['Outdoor sensor stale'],'server marked stale');
fresh({then:`delete live.values['weather.outdoor']`});assert.deepEqual(faults().map(f=>f.label),['Outdoor sensor stale'],'no outdoor reading');
fresh({then:`live.values['weather.outdoor'].time=${iso(lim('outdoor')+60)};view('system').faults.outdoor.stale_after_seconds=${lim('outdoor')*10}`});assert.deepEqual(faults(),[],'the limit comes from config');
fresh({then:`localAvailable=false`});assert.deepEqual(faults().map(f=>[f.label,f.device]),[['Collector offline',null]],'collector unreachable hides what depends on it');
fresh({then:`live.backend='hosted-sqlite';live.collector.connected=false`});assert.deepEqual(faults().map(f=>f.label),['Collector not authorized'],'hosted collector not authorized');
fresh({then:`live.sources[1].last_contact=${iso(lim('gateway')+60)};delete live.values['rad.flow'];delete live.values['uf.flow']`});assert.deepEqual(faults().map(f=>[f.label,f.device]),[['Gateway offline','rs485']],'gateway silent past its limit hides the meters behind it');
fresh({then:`delete live.values['rad.flow']`});assert.deepEqual(faults().map(f=>[f.label,f.device]),[['Cast iron meter · No reading','radmeter']],'a heat meter with no reading');
fresh({then:`live.values['uf.flow'].quality='stale'`});assert.deepEqual(faults().map(f=>f.label),['Underfloor meter · No reading'],'a stale meter reading');
fresh({then:`live.sources=[{id:'viessmann',last_ok:${iso(10)}}];live.values={'weather.outdoor':live.values['weather.outdoor']}`});assert.deepEqual(faults(),[],'a source that never reported is not deployed');
fresh({then:`localAvailable=false`});evalCode(`mode='demo'`);assert.deepEqual(faults(),[],'staleness and connections count only in Live mode');
fresh({then:`localAvailable=false`});html=show('system');assert.ok(html.includes('data-nav="settings">'+'<span class="fault-text">')||html.includes('class="fault-row" data-nav="settings"'),'the collector fault links to Settings');
assert.equal(evalCode(`ago(new Date(Date.now()-25*60000).toISOString())`),'25 min');
evalCode(`mode='demo';model=structuredClone(seed);rebuildStores();${LIVE0}`);
console.log('PASS: systemFaults() for a boiler fault code, stale outdoor sensor, offline collector and gateway, meter with no reading; thresholds from config; rail badge, schematic outline and detail');

// 5. History: burner cycles over the configured window; Grafana panels only when Grafana is configured.
html=show('history');for(const t of ['>History<','>Burner cycles<','Average burn · lifetime','>36.3 <','Under 10 min · 7 d','Gas today','5.0 m³','No cycles'])assert.ok(html.includes(t),'History shows '+t);
assert.ok(!html.includes('<iframe')&&!html.includes('grafana-empty')&&!html.includes('>Grafana<'),'no empty Grafana card');
evalCode(`profile('burner').short_seconds=300;render()`);assert.ok(root.innerHTML.includes('Under 5 min · 7 d'),'the short-burn limit comes from the interval profile');evalCode(`model=structuredClone(seed);rebuildStores()`);
evalCode('live={collector:{grafana_url:"https://grafana.example.com"}};render()');html=root.innerHTML;assert.ok(html.includes('/d-solo/niagara-telemetry/'));assert.ok(html.includes('panelId=1'));assert.equal((html.match(/<iframe/g)||[]).length,seed.views.find(v=>v.id==='history').grafana_panels.length);assert.ok(!html.includes('<canvas'));
evalCode(`mode='local';localAvailable=true;live={backend:'timescaledb',collector:{connected:true},sources:[],values:{}};liveCycles={summary:{hours:72,avg_minutes:21.5,short_cycles:3},cycles:[{start_time:'2026-12-21T10:00:00Z',duration_seconds:1290,completeness:'complete'}]};render()`);
html=root.innerHTML;for(const t of ['Average burn · 3 d','>21.5 <','>3<','21.5 min','>Complete<'])assert.ok(html.includes(t),'live History shows '+t);
evalCode(`liveCycles.summary.hours=12;render()`);assert.ok(root.innerHTML.includes('Average burn · 12 h'),'a window under a day reads in hours');
evalCode(`mode='demo';liveCycles=null;${LIVE0}`);
console.log('PASS: History with burner cycles, short-burn limit from config, Grafana panels only when configured');

// 6. Settings: data sources, OAuth, Grafana setup and the model export.
html=show('settings',"sourceSelection='viessmann'");assert.ok(html.includes('/api/oauth/start'));assert.ok(html.includes('/api/oauth/callback'));for(const t of ['>Data sources<','>Grafana<','>Model<'])assert.ok(html.includes(t),'Settings lists '+t);
evalCode(`navigate('settings/grafana')`);assert.equal(evalCode('sourceSelection'),'grafana');html=root.innerHTML;assert.ok(html.includes('id="grafanaUrl"')&&html.includes('data-action="grafana-save"'),'Grafana is set up here');assert.ok(html.includes('>Not configured<'));
assert.equal(evalCode(`saveGrafana('https://user:pw@grafana.example.com')`),false);assert.ok(toasts.at(-1).includes('Invalid Grafana URL'));
assert.equal(evalCode(`saveGrafana('https://grafana.example.com')`),true);assert.equal(evalCode('grafanaBase()'),'https://grafana.example.com');assert.ok(root.innerHTML.includes('>Configured<'));assert.ok(show('history').includes('<iframe'),'History shows panels once configured');
evalCode(`saveGrafana('')`);assert.equal(evalCode('grafanaBase()'),null);assert.ok(!show('history').includes('<iframe'));
html=show('settings',"sourceSelection='model'");for(const t of ['data-action="export-model"','Export JSON','>Assets<','>'+seed.assets.length+'<','>Connections<','>'+seed.connections.length+'<'])assert.ok(html.includes(t),'Model panel shows '+t);
evalCode(`page='settings';routeRest='model';routePage();render()`);assert.equal(evalCode('sourceSelection'),'model');
evalCode(`location.search='?oauth=failed';live={backend:'hosted-sqlite',collector:{connected:false},sources:[],values:{}};sourceSelection='viessmann';render();location.search=''`);assert.ok(root.innerHTML.includes('OAuth exchange failed'));
evalCode(LIVE0);
console.log('PASS: Settings with data sources, OAuth start and callback, Grafana URL saved and validated, model export');

// 7. No sentences on these pages: labels, values, units and icons only, in every data mode, with faults showing.
evalCode(`model.signals.push({id:'boiler.fault_code',label:'Fault code',asset_id:'boiler',zone_id:null,data_type:'string',unit:'',source_id:'viessmann',binding:{},meta:{role:'fault_code'}});mock['boiler.fault_code']='F.4'`);
for(const m of ['demo','snapshot','local']){evalCode(`mode=${JSON.stringify(m)};${LIVE0}`);
 for(const [p,setup] of [['system',"systemTab='map'"],['system',"systemTab='devices'"],['system',"systemTab='events'"],['history',''],...['viessmann','mqtt','home_assistant','thermostat','db','grafana','model'].map(id=>['settings',`sourceSelection='${id}'`])]){html=show(p,setup);noSentences(html,m+' '+p+' '+setup)}
 for(const sel of ['boiler','radman','weather','zone:living'])for(const tab of ['overview','ports','signals']){evalCode(`page='system';systemTab='map';selected=${JSON.stringify(sel)};drawerTab='${tab}';render()`);noSentences(overlay.innerHTML,m+' detail '+sel+' '+tab)}}
evalCode(`mode='local';localAvailable=false;page='system';systemTab='map';selected=null;render()`);noSentences(root.innerHTML,'collector offline');
evalCode(`mode='demo';model=structuredClone(seed);rebuildStores();${LIVE0};selected=null`);
console.log('PASS: no sentences on System, History, Settings or device detail in any data mode');

// 8. A new circuit, a re-bound metric and an added source panel render from configuration with no page-specific code.
evalCode('mode="demo";model=structuredClone(seed);defaultModel=structuredClone(seed);model.circuits.push({id:"basement",label:"Basement",asset_id:"basement-manifold",members:["basement-manifold"],color:"#667aaa",signals:{btu:"basement.btu"}});model.assets.push({id:"basement-manifold",name:"Basement manifold",kind:"manifold",meta:{}});model.signals.push({id:"basement.btu",label:"Heat",asset_id:"basement-manifold",unit:"BTU/h",data_type:"number",meta:{}},{id:"basement.temp",label:"Supply",asset_id:"basement-manifold",unit:"°F",data_type:"number",meta:{}});mock["basement.btu"]=2344;mock["basement.temp"]=94.2;page="system";systemTab="map";render()');
assert.ok(root.innerHTML.includes('>Basement<'));assert.ok(root.innerHTML.includes('>2,340<'),'heat to the nearest 10 Btu/h');
evalCode('view("system").summary[0].metrics[1].signal="basement.temp";render()');assert.ok(root.innerHTML.includes('94.2 °F'));
evalCode('model.source_panels.push({id:"test",label:"Test integration",icon:"sensor",status:"planned",fields:[{label:"Mapped zones",value_from:"zone_count"}]});sourceSelection="test";page="settings";render()');assert.ok(root.innerHTML.includes('Test integration'));assert.ok(root.innerHTML.includes('Mapped zones'));
evalCode('model.ports.push({id:"basement-manifold.in",asset_id:"basement-manifold",direction:"in",medium:"water"});model.connections.push({id:"extra",from_port:"separator.secondary_supply_ci",to_port:"basement-manifold.in",kind:"supply"});page="system";systemTab="map";render()');assert.ok(root.innerHTML.includes('UNPOSITIONED EQUIPMENT'));assert.ok(root.innerHTML.includes('data-edge="extra"'));
evalCode(`model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();sourceSelection='viessmann';selected=null;${LIVE0}`);
console.log('PASS: new circuit, re-bound metric, added source panel and new map asset render from configuration');
}

// House page: built from analytics snapshots alone, in every data mode; what-if options move the totals;
// element and room inspectors; simulated rooms only in Simulation mode; an honest state with no snapshot.
const snap=k=>JSON.parse(readFileSync('dist/analytics/'+k+'.json','utf8'));
ctx.houseSnaps={house:snap('house'),envelope:snap('envelope'),solar:snap('solar'),rooms:snap('rooms.simulation')};
for(const m of ['demo','snapshot','local']){evalCode(`mode=${JSON.stringify(m)};houseData={...houseSnaps,rooms:mode==='demo'?houseSnaps.rooms:null};houseFor=mode;housePhase='current';houseChoice={...houseSnaps.envelope.data.base};houseLayer='loss';page='house';selected=null;render()`);
 const html=root.innerHTML;assert.ok(html.includes('class="content page-house'),m);assert.ok(!html.includes('data-nav="house"'),m+' House is off the rail');assert.ok(!html.includes('House model ·'),m+' model provenance left the shell');assert.ok(html.includes('>936<'),m+' total');assert.ok(html.includes('Basement walls'));assert.ok(html.includes('Sun by facade'));assert.equal(html.includes('Simulated house'),m==='demo',m+' rooms source');if(m==='local')assert.ok(html.includes('Rooms haven’t been learned yet'))}
evalCode(`houseChoice={...houseChoice,basement_insulation:'spray_foam_2in'};render()`);assert.ok(root.innerHTML.includes('>695<'));assert.ok(root.innerHTML.includes('against today as assumed'));
evalCode(`housePhase='renovated';houseLayer='sun';render()`);assert.ok(root.innerHTML.includes('>692<'));assert.ok(root.innerHTML.includes('January sun through the glass'));
evalCode(`selected='el:basement_above';renderDrawer()`);assert.ok(overlay.innerHTML.includes('Basement wall · above grade'));assert.ok(overlay.innerHTML.includes('Basement insulation: 2″ closed-cell foam'));
evalCode(`selected='el:window:left3';renderDrawer()`);assert.ok(overlay.innerHTML.includes('Sun · January'));
evalCode(`mode='demo';houseData.rooms=houseSnaps.rooms;selected='room:living';renderDrawer()`);assert.ok(overlay.innerHTML.includes('True (simulation)'));
evalCode(`mode='local';houseData={house:null,envelope:null,solar:null,rooms:null};houseFor='local';selected=null;render()`);assert.ok(root.innerHTML.includes('No house snapshot yet'));
console.log('PASS: house page from snapshots in every mode, what-if totals, element and room inspectors, honest empty state');

// Rooms, emitters and the design-day check. Rooms come from the drawings through the house snapshot, radiators from
// the model, and every per-room number is a pure function of those and the live values, so each is checked against
// what it must add up to.
evalCode(`mode='demo';model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();houseData={...houseSnaps};houseFor=mode;housePhase='current';houseChoice={...houseSnaps.envelope.data.base};houseLayer='rooms';houseView='plan';page='house';selected=null;emitterDraft=null;placing=false;houseSupply=null;renoMoves={};render()`);
let html=root.innerHTML;for(const t of ['<svg class="house-plan','Heat call now','Right now','First floor','Second floor','Laundry','First-floor bath','Front bedroom','Sunroom','Heat in, from the manifold meter','Cast iron','Underfloor'])assert.ok(html.includes(t),'rooms plan shows '+t);
assert.ok(html.includes('3 <small>of 8</small>'),'three rooms calling in the simulation');
for(const id of ['living','dining','laundry','bath1','rear','front_bed','left_bed','right_bed','bath2','sunroom'])assert.ok(html.includes('data-select="room:'+id+'"'),'plan draws '+id);
// the meter's heat goes to the rooms with proven valves and adds back up to the meter; closed valves get none
const sp=JSON.parse(evalCode(`JSON.stringify(Object.fromEntries(Object.entries(heatSplit()).map(([k,v])=>[k,v.btuh])))`)),meter=c=>evalCode(`val(model.circuits.find(c=>c.id===${JSON.stringify(c)}).signals.btu)`);
assert.ok(Math.abs(sp.bed1+sp.other_ci-meter('radiators'))<1e-6,'radiator meter split adds up');assert.ok(Math.abs(sp.bath-meter('radiant'))<1e-6,'floor meter split adds up');
for(const z of ['living','dining','bed2','bed3','warmboard'])assert.equal(sp[z],0,z+' has a closed valve');
// heat loss now and at design, and the water temperature that meets design, back-substituted through the emitter law
const d=JSON.parse(evalCode(`{const x=roomDemand(roomById('living'));JSON.stringify({ua:x.ua,loss:x.lossNow,T:x.now.T,To:x.outdoor,design:x.design,w:x.waterAtDesign,K:x.k.K,n:x.k.n,indoor:hEnv().design.indoor_f,dT:designDelta()})}`));
assert.ok(Math.abs(d.loss-d.ua*(d.T-d.To))<1e-6);assert.ok(Math.abs(d.design-d.ua*d.dT)<1e-6);assert.ok(Math.abs(d.K*(d.w-d.indoor)**d.n-d.design)<1e-6*d.design,'water at design meets the design load');
// the walls a room takes: a room over the whole footprint on each floor (plus the dormers' faces) gets nearly all the
// above-grade walls, windows and doors that lose heat from the house; no strip counts for two rooms; windows go to the
// rooms behind them
const whole=evalCode(`[1,2].map(f=>roomEnvelope({floor:f,rects_ft:[[0,8.833,28.75,50.5],[0,22,28.75,40]]}).ua).reduce((a,b)=>a+b,0)`),groups=evalCode(`{const b=houseCase('current',houseChoice).b;hEnv().phases.current.elements.filter(e=>/^(masonry|wood|window|door):/.test(e.key)&&!e.key.includes('basement')).reduce((a,e)=>a+pickValue(e).ua*(e.boundary==='outdoors'?1:e.boundary==='house_sunroom'?b:0),0)}`);
assert.ok(whole<=groups+1e-6&&whole>=0.95*groups,`whole-floor rooms take ${whole.toFixed(0)} of ${groups.toFixed(0)} Btu/h·°F`);
for(const phase of ['current','renovated'])assert.equal(evalCode(`{const ph=hHouse().phases['${phase}'];ph.wall_strips.filter(([f,side,plane,u])=>phaseRooms('${phase}').filter(r=>r.level===f&&r.rects_ft.some(x=>rectTouches(side,plane,u+0.5,x))).length>1).length}`),0,phase+': no wall strip counted twice');
const owner=JSON.parse(evalCode(`JSON.stringify(Object.fromEntries(phaseRooms('current').flatMap(r=>(roomEnvelope({floor:r.level,rects_ft:r.rects_ft},'current')?.parts||[]).filter(p=>p.key.startsWith('window:')).map(p=>[p.key.slice(7),r.id]))))`));
assert.deepEqual([owner.left3,owner['Porch rear window'],owner.left4,owner['Back center'],owner['Front gable triple window'],owner['Left dormer triple'],owner['Right dormer 2']],['dining','living','laundry','bath1','front_bed','left_bed','right_bed']);
// a room's load adds air leakage by volume and, upstairs, the ceiling, with each phase's assumptions
const ld=JSON.parse(evalCode(`{const L=lib().loads,r=roomById('left_bed','current'),x=roomLoad(r,'current');JSON.stringify({x,ach:L.current.air_changes_per_hour,cu:L.current.ceiling_u,h:L.ceiling_height_ft['2'],c:L.air_btu_per_ft3_f})}`));
assert.ok(Math.abs(ld.x.air-ld.c*ld.ach*ld.x.area*ld.h)<1e-9);assert.ok(Math.abs(ld.x.ceiling-ld.cu*ld.x.area)<1e-9);assert.ok(Math.abs(ld.x.ua-ld.x.walls-ld.x.air-ld.x.ceiling)<1e-9);
assert.equal(evalCode(`roomLoad(roomById('living','current'),'current').ceiling`),0,'no ceiling loss under a heated floor');
// emitter ratings: EDR from the section table at 150 Btu/h per ft² and 170 °F; panels at ΔT50; baseboard per foot at 180 °F;
// paint and covers; the power law against the old straight-line rule
const R=JSON.parse(evalCode(`{const E=lib().emitters,P=E.rating_points,col={type:'cast_iron_column',count:3,height_in:26,sections:10};JSON.stringify({col:radiatorRef(col),out120:radiatorOutput(col,120,68),old120:oldRuleOutput(col,120,68),out170:radiatorOutput(col,170,70),old170:oldRuleOutput(col,170,70),
 panel:radiatorRef({type:'panel',watts_dt50:1000}),base:radiatorRef({type:'baseboard',btuh_per_ft:600,length_ft:5}),painted:radiatorRef({...col,paint:'metallic',cover:'enclosed'}),none:radiatorRef({type:'cast_iron_column',count:3,height_in:99,sections:10}),E,P})}`));
assert.equal(R.col.edr,37.5);assert.equal(R.col.q,37.5*150);assert.equal(R.col.dt,100);assert.ok(Math.abs(R.out170-R.col.q)<1e-9,'rated at 170 °F in a 70 °F room');assert.ok(Math.abs(R.old170-R.col.q)<1e-9,'old rule agrees at the rating point');
assert.ok(Math.abs(R.out120-R.col.q*(52/100)**1.3)<1e-9);assert.ok(R.out120>1.15*R.old120,'the straight line understates output at low water temperatures');
assert.ok(Math.abs(R.panel.q-1000*R.P.watts_to_btuh)<1e-9);assert.equal(R.panel.dt,R.P.dt50_mean_water_f-R.P.dt50_room_f);assert.equal(R.base.q,3000);assert.equal(R.base.n,1.4);
assert.ok(Math.abs(R.painted.q-R.col.q*R.E.derate.paint.metallic*R.E.derate.cover.enclosed)<1e-9);assert.equal(R.none,null,'a height the table lacks has no rating');
// radiant floors: a straight line through room temperature, capped at the floor-surface limit, and its inverse
const F=JSON.parse(evalCode(`{const p=radiantProduct({product:'warmboard'}),E=lib().emitters;JSON.stringify({p,s:E.surface_r,f100:radiantFlux(p,100,68),f200:radiantFlux(p,200,68),back:radiantMeanFor(p,radiantFlux(p,100,68),68),over:radiantMeanFor(p,99,68)})}`));
assert.ok(Math.abs(F.f100-32/(F.p.panel_r+F.p.cover_r+F.s))<1e-9);assert.ok(Math.abs(F.f200-(F.p.max_floor_f-68)/F.s)<1e-9);assert.ok(Math.abs(F.back-100)<1e-9);assert.equal(F.over,null);
// the design check: after the renovation the TV room and entry have no heat, the planned Warmboard rooms are covered,
// radiator rooms need sizes; the front bedroom's radiator is spare; nothing simulated feeds the check
let ck=JSON.parse(evalCode(`JSON.stringify(Object.fromEntries(phaseChecks('renovated').checks.map(c=>[c.room.id,c.status])))`));
assert.equal(ck.tv,'none');assert.equal(ck.entry,'none');for(const r of ['primary_bed','wic','primary_bath','bath2','laundry'])assert.equal(ck[r],'ok',r);assert.equal(ck.living,'unrated');
assert.deepEqual(JSON.parse(evalCode(`JSON.stringify(radiatorsByRoom('renovated').spare.map(x=>x.key))`)),['emit_bed1#r1']);
assert.equal(evalCode(`roomCheck(roomById('living','current'),'current').source`),'modelled','the simulated learner never sizes the real house');
// sizes entered for the living room's radiators: their outputs add up, and the lowest supply found really meets the load
evalCode(`asset('emit_living').meta.plan.units.forEach((u,i)=>u.rating={type:'cast_iron_column',count:3,height_in:26,sections:[10,8,10][i]})`);
const lv=JSON.parse(evalCode(`{const c=roomCheck(roomById('living','current'),'current'),Tin=hEnv().design.indoor_f,give=s=>c.rads.reduce((a,x)=>a+radiatorOutput(x.unit.rating,meanOf(s,false),Tin),0);JSON.stringify({c:{status:c.status,need:c.need,have:c.have,min:c.minSupply},sum:give(supplies().radiators),atMin:give(c.minSupply)})}`));
assert.ok(Math.abs(lv.c.have-lv.sum)<1e-6);assert.ok(Math.abs(lv.atMin-lv.c.need)<1e-3*lv.c.need,'output at the lowest supply equals the load');
// moving a radiator into the TV room covers it and takes it from the living room; putting it back restores both
evalCode(`housePhase='renovated';setMove('emit_living#r3','tv')`);ck=JSON.parse(evalCode(`JSON.stringify(Object.fromEntries(phaseChecks('renovated').checks.map(c=>[c.room.id,[c.status,c.rads.length]])))`));
assert.notEqual(ck.tv[0],'none');assert.equal(ck.tv[1],1);assert.equal(ck.living[1],2);evalCode(`setMove('emit_living#r3','')`);assert.equal(evalCode(`roomCheck(roomById('tv','renovated'),'renovated').status`),'none');
// the emitters layer, plan and cards, in both phases
evalCode(`houseLayer='emitters';housePhase='current';render()`);html=root.innerHTML;for(const t of ['Design day at','Radiators supply','Floors supply','Lowest that heats every room','Radiators</h3>','Old rule','3-column 26″ × 10'])assert.ok(html.includes(t),'emitters layer shows '+t);
evalCode(`housePhase='renovated';render()`);html=root.innerHTML;for(const t of ['data-select="room:tv"','data-select="room:primary_bed"','No heat','Spare after the renovation'])assert.ok(html.includes(t),'renovation plan shows '+t);
evalCode(`selected='room:tv';renderDrawer()`);for(const t of ['No heat','ft² EDR','Where the heat goes','Air leakage','No emitter planned'])assert.ok(overlay.innerHTML.includes(t),'TV room inspector shows '+t);
// entering sizes in the inspector, placing a radiator on the plan, saving: outside Live mode the change stays in the page
evalCode(`housePhase='current';selected='room:dining';startEmitterDraft('dining')`);assert.ok(overlay.innerHTML.includes('Add radiator'));
evalCode(`emitterDraft.units[0].rating={type:'cast_iron_tube',count:5,height_in:26,sections:12};placing=true;placeUnitAt({level:1,x:27.5,d:30})`);
assert.deepEqual(JSON.parse(evalCode(`JSON.stringify(emitterDraft.units.map(u=>[u.wall,u.x_ft,u.d_ft]))`)),[['left',1.35,33.08],['right',27.5,30]]);
assert.equal(evalCode(`placing=1;placeUnitAt({level:2,x:5,d:30})`),false,'a radiator goes in the room being edited');
await evalCode(`placing=false;saveEmitterDraft()`);assert.equal(evalCode('emitterDraft'),null);assert.equal(evalCode(`asset('emit_dining').meta.plan.units.length`),2);assert.equal(evalCode(`asset('emit_dining').meta.plan.units[0].rating.sections`),12);assert.ok(toasts.at(-1).includes('simulation only'));
// recorded and live modes without thermostats say so instead of showing zeros
evalCode(`houseLayer='rooms';mode='snapshot';render()`);assert.ok(root.innerHTML.includes('The recorded poll has boiler values only'));
evalCode(`mode='local';live={values:{}};render()`);assert.ok(root.innerHTML.includes('No thermostat readings yet'));assert.ok(!root.innerHTML.includes('3 <small>of 8</small>'));
console.log('PASS: rooms from the drawings, live heat call, meter split, ratings and the old rule, radiant floors, design check, renovation moves, radiator inputs');
