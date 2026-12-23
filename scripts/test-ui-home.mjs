// Home (Now mode) and the shared FloorPlan: tile states, offsets, the status readout, selection and its address, the
// side panel for the house and for a room, the list view, honest states per data mode, the rules on text (no '%', no
// sentences, nothing under 11 px) and every Home threshold read from the `home` view in system.json.
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {loadApp} from './ui-harness.mjs';
const {ctx,root,evalCode,simulate,seed}=loadApp();simulate();
const J=s=>JSON.parse(evalCode('JSON.stringify('+s+')'));
const MINUS='\u2212';

// ---- config: one `home` view, identical in both system.json files, every key a number, every key read ----
const home=seed.views.find(v=>v.id==='home');assert.ok(home,'home view in dist/system.json');
assert.equal(readFileSync('dist/system.json','utf8'),readFileSync('local/config/system.json','utf8'),'the two system.json files stay byte-identical');
const KEYS=J('Home.KEYS');assert.deepEqual(KEYS.filter(k=>!(k in home)),[],'every Home threshold is in config');for(const k of KEYS)assert.equal(typeof home[k],'number',k);
assert.deepEqual(J('Home.cfg()'),home,'Home reads its thresholds from view("home")');
const reset=()=>evalCode(`mode='demo';model=structuredClone(seed);rebuildStores();roomSel=null;Home.setFigure('plan');Home.setSort('off',1);systemFaults=()=>[];live=null;liveEvents=[]`);
const sig=(zone,role)=>evalCode(`zoneSignal(zone(${JSON.stringify(zone)}),${JSON.stringify(role)})`);
const setZone=(z,v)=>{for(const [role,x] of Object.entries(v)){const id=sig(z,role);evalCode(x===undefined?`delete mock[${JSON.stringify(id)}]`:`mock[${JSON.stringify(id)}]=${JSON.stringify(x)}`)}};
const tileOf=room=>J(`(()=>{const c=Home.cfg(),s=Home.status(roomById(${JSON.stringify(room)},installedPhase()),c),t=Home.tile(s,c);return {...t,outline:t.fault,kind:s.kind,fault:s.fault,off:s.off,inRange:s.inRange,since:s.callSince}})()`);
const setCfg=(k,v)=>evalCode(`view('home')[${JSON.stringify(k)}]=${JSON.stringify(v)}`);
const html=()=>{evalCode(`page='home';render()`);return root.innerHTML};
const homeHtml=()=>{const h=html(),i=h.indexOf('<section class="home');return h.slice(i,h.lastIndexOf('</section>')+10)};
reset();

// ---- tile states, one per row of the doc's table ----
setZone('living',{temperature:68.5,setpoint:69,call:false,end_switch:false});let t=tileOf('living');
assert.deepEqual([t.kind,t.fill,t.value,t.label,t.mark,t.fault,t.outline,t.glyph],['ok','none','68.5°','Set 69°',null,null,false,null],'in range: no fill, no mark, Set 69°');
setZone('living',{temperature:68.6,call:true,end_switch:true});t=tileOf('living');
assert.deepEqual([t.fill,t.label,t.glyph,t.mark],['none','Heating to 69°','heat',null],'heating in range: heat glyph, no fill');
let svg=evalCode(`FloorPlan.svg(installedPhase(),{tile:r=>Home.tile(Home.statuses(Home.cfg()).find(s=>s.id===r.id),Home.cfg()),radiators:r=>Home.statuses(Home.cfg()).find(s=>s.id===r.id)?.valve===true?'hot':'cold'})`);
assert.match(svg,/class="fp-rad fp-hot[^"]*"[^>]*data-room="living"/,'the heating room’s radiators are drawn warm');assert.doesNotMatch(svg,/fp-rad fp-hot[^"]*"[^>]*data-room="dining"/,'radiators of rooms with closed valves stay cold');
assert.match(svg,/fp-room fp-f-none[^"]*" d="[^"]*" data-room="living"/,'heating never fills the room');
setZone('living',{temperature:67.5,call:false,end_switch:false});t=tileOf('living');
assert.deepEqual([t.kind,t.fill,t.mark,t.label,t.inRange],['below','below1',MINUS+'1.5°','Set 69°',false],'below: cool tint, step one, offset printed');
setZone('living',{temperature:66.9});t=tileOf('living');assert.deepEqual([t.fill,t.mark],['below2',MINUS+'2.1°'],'below by the second-step offset: darker tint');
setZone('living',{temperature:67,call:true,end_switch:true});t=tileOf('living');assert.deepEqual([t.fill,t.label,t.glyph],['below2','Heating to 69°','heat'],'below and heating: Heating to 69°');
setZone('living',{temperature:70.6,call:false,end_switch:false});t=tileOf('living');assert.deepEqual([t.kind,t.fill,t.mark,t.label],['above','above1','+1.6°','Set 69°'],'above: warm tint');
setZone('living',{temperature:71});t=tileOf('living');assert.deepEqual([t.fill,t.mark],['above2','+2.0°'],'the second step starts at the configured offset');
// call not answered: calling longer than the proving time with the end switch open
setZone('living',{temperature:69.3,call:true,end_switch:false});t=tileOf('living');assert.ok(t.since!=null,'the call has a start time');
const calling=J(`(Date.now()-${t.since})/1000`);assert.ok(calling>60,'the simulated call has run for a while');
setCfg('valve_proving_s',calling+60);t=tileOf('living');assert.deepEqual([t.fault,t.label],[null,'Calling for 69°'],'within the proving time: no fault yet');
setCfg('valve_proving_s',calling-60);t=tileOf('living');assert.deepEqual([t.fault,t.outline,t.label,t.inRange],['valve',true,'Valve not open',false],'past the proving time: fault');
svg=evalCode(`FloorPlan.svg(installedPhase(),{tile:r=>Home.tile(Home.statuses(Home.cfg()).find(s=>s.id===r.id),Home.cfg())})`);
assert.match(svg,/fp-ring fp-ring-fault/,'a fault gets a red outline');assert.match(svg,/fp-label[^"]*fp-faulted/,'and a red label');assert.match(svg,/fp-ico fp-ico-fault/,'and the fault icon');
reset();
// no reading in this mode: grey hatch, no fault
setZone('living',{temperature:undefined});t=tileOf('living');assert.deepEqual([t.kind,t.fill,t.label,t.fault,t.outline,t.value],['none','hatch','No reading',null,false,'–'],'no reading: hatch, no fault');
// stale in Live mode: hatch, fault, the reading's age; the limit comes from config
reset();const now=Date.now(),at=m=>new Date(now-m*6e4).toISOString(),ids=['temperature','setpoint','call','end_switch'].map(r=>sig('living',r));
evalCode(`mode='local';live={backend:'hosted-sqlite',collector:{connected:true},sources:[],values:${JSON.stringify(Object.fromEntries(ids.map((id,i)=>[id,{value:[68.2,69,false,false][i],time:at(i?1:25),quality:'good'}])))}}`);
t=tileOf('living');assert.deepEqual([t.kind,t.fill,t.fault,t.outline,t.label,t.value],['stale','hatch','stale',true,'No reading · 25 min','–'],'a reading older than the stale limit is a fault');
setCfg('stale_s',3600);t=tileOf('living');assert.deepEqual([t.kind,t.value,t.label],['ok','68.2°','Set 69°'],'the stale limit comes from config');
// unheated: architecture only, name only
reset();for(const r of ['sunroom','bath2']){t=tileOf(r);assert.deepEqual([t.kind,t.fill,t.value,t.label],['unheated','blank','',''],r)}

// ---- offsets: signed, one decimal, half away from zero, from the values as displayed ----
assert.equal(J(`Home.signed(-1.25)`),MINUS+'1.3°');assert.equal(J(`Home.signed(1.25)`),'+1.3°');assert.equal(J(`Home.signed(0)`),'0.0°');assert.equal(J(`Home.signed(Home.r1(-0.04))`),'0.0°','no negative zero');
assert.equal(J(`Home.deg1(68.45)`),'68.5°');assert.equal(J(`Home.deg0(68.5)`),'69°');
setZone('living',{temperature:68.46,setpoint:69.4});t=tileOf('living');assert.equal(t.off,-0.5,'68.5° against 69° reads −0.5°');assert.equal(t.kind,'ok');
setZone('living',{temperature:67.96,setpoint:69});t=tileOf('living');assert.equal(t.off,-1,'68.0° against 69°');assert.equal(t.kind,'ok','the band edge is in range');
setZone('living',{temperature:67.94});t=tileOf('living');assert.equal(t.off,-1.1);assert.equal(t.kind,'below');
setCfg('comfort_band_f',2);t=tileOf('living');assert.equal(t.kind,'ok','the comfort band comes from config');
setCfg('comfort_band_f',home.comfort_band_f);setCfg('tint_step2_f',1);t=tileOf('living');assert.equal(t.fill,'below2','the second-step offset comes from config');reset();

// ---- status readout ----
setZone('living',{temperature:66.9});setZone('dining',{temperature:71.4});setZone('bed3',{call:true,end_switch:false});setCfg('valve_proving_s',0);
const sm=J(`(()=>{const s=Home.summary(Home.statuses(Home.cfg()));return {n:s.n,m:s.m,off:s.off.map(x=>x.id)}})()`);
assert.equal(sm.m,8,'eight heated rooms with a zone');assert.equal(sm.n,5,'five of them in range');assert.deepEqual(sm.off,['right_bed','living','dining'],'off-target rooms, faults first, then the largest offset');
let h=homeHtml();assert.match(h,/Rooms in range<\/span><span class="hs-v">5 \/ 8</);for(const n of ['Right bedroom','Living room','Dining room'])assert.match(h,new RegExp('hs-pop[^]*'+n),'hovering the rooms field names '+n);
assert.match(h,/Heat source<\/span><span class="hs-v">Firing 109°/,'heat source: firing and its water temperature');assert.match(h,/Outside<\/span><span class="hs-v">46°/);assert.match(h,/Data<\/span><span class="hs-v">Now/);
evalCode(`mock[signalFor('boiler','burner_state')]=false`);assert.match(homeHtml(),/Heat source<\/span><span class="hs-v">Standby/);
evalCode(`systemFaults=()=>[{id:'f1',device:'boiler',label:'F4'}]`);h=homeHtml();assert.match(h,/Heat source<\/span><span class="hs-v"><span class="home-fault">.*F4/,'a boiler fault replaces the state, with its icon');assert.match(h,/hs-pop[^]*Vitodens 100-W · F4/,'hovering shows the fault code');
// stepping through the off-target rooms, then back to the house through the heat source field
evalCode(`globalThis.__fake=s=>({closest:q=>q==='.home'?{}:q==='[data-home]'?{dataset:{home:s}}:null})`);
for(const want of ['right_bed','living','dining','right_bed']){evalCode(`VIEWS.home.click({target:__fake('step')})`);assert.equal(evalCode('roomSel'),want,'the rooms field steps to '+want)}
evalCode(`VIEWS.home.click({target:__fake('house')})`);assert.equal(evalCode('roomSel'),null,'the heat source field selects the house');reset();

// ---- Data field per mode ----
evalCode(`mode='snapshot'`);h=homeHtml();assert.match(h,/Data<\/span><span class="hs-v">Recorded/);assert.match(h,/Rooms in range<\/span><span class="hs-v">– \/ 8/,'no thermostats in the recorded poll');assert.ok(!h.includes('home-fault'),'missing data in Recorded mode is not a fault');assert.ok(h.includes('No reading'));
evalCode(`mode='local';live={backend:'hosted-sqlite',collector:{connected:false},sources:[],values:{}}`);h=homeHtml();assert.match(h,/Data<\/span><span class="hs-v">No readings/);assert.match(h,/Heat source<\/span><span class="hs-v">–/);
evalCode(`live.values[signalFor('boiler','burner_state')]={value:true,time:new Date(Date.now()-12e3).toISOString(),quality:'good'}`);assert.match(homeHtml(),/Data<\/span><span class="hs-v">12 s/);
evalCode(`live.values[signalFor('boiler','burner_state')].time=new Date(Date.now()-25*6e4).toISOString()`);assert.match(homeHtml(),/Data<\/span><span class="hs-v"><span class="home-fault">.*Stale · 25 min/,'stale data reads as stale');reset();

// ---- selection and its address ----
evalCode(`page='home';VIEWS.home.route('living');render()`);assert.equal(evalCode('roomSel'),'living');assert.equal(evalCode('routeRest'),'living','the selection is written back as #home/living');
h=homeHtml();assert.match(h,/<h2>Living room<\/h2><span>First floor<\/span>/);assert.match(h,/fp-ring fp-ring-select[^>]*d="[^"]*"/,'accent outline on the selected room');
evalCode(`VIEWS.home.click({target:{closest:q=>q==='.home'?{}:q==='[data-room]'?{dataset:{room:'dining'}}:null}})`);assert.equal(evalCode('roomSel'),'dining','a click on a room selects it');assert.equal(evalCode('routeRest'),'dining');
evalCode(`VIEWS.home.click({target:{closest:q=>q==='.home'?{}:q==='[data-room]'?{dataset:{room:'sunroom'}}:q==='.home-figure'?{}:null}})`);assert.equal(evalCode('roomSel'),null,'an unheated room is empty space: back to the house');
evalCode(`Home.select('left_bed')`);evalCode(`VIEWS.home.click({target:{closest:q=>q==='.home'||q==='.home-figure'?{}:null}})`);assert.equal(evalCode('roomSel'),null,'a click on empty space returns to the house');assert.equal(evalCode('routeRest'),'');
evalCode(`Home.select('left_bed')`);assert.equal(evalCode(`VIEWS.home.keydown({key:'Escape'})`),true);assert.equal(evalCode('roomSel'),null,'Escape returns to the house');
evalCode(`VIEWS.home.route('primary_bed');render()`);assert.equal(evalCode('roomSel'),'primary_bed','a room that only exists in Plan stays selected for Plan');assert.equal(evalCode('routeRest'),'','but Home shows the house');assert.match(homeHtml(),/<h2>House<\/h2>/);
evalCode(`VIEWS.home.route('%E0%A4%A')`);assert.equal(evalCode('roomSel'),null,'a malformed address selects the house');reset();

// ---- side panel: the house ----
h=homeHtml();for(const s of ['<h2>House</h2>','<h3>Heat source</h3>','<span><a href="#system/map/boiler">Boiler</a></span><b>Firing</b>','<span>Radiators</span><b>109° → 96°</b>','<span>Floors</span><b>92° → 84°</b>','<h3>Recent</h3>'])assert.ok(h.includes(s),'house panel shows '+s);assert.ok(!h.includes('<h3>Outside</h3>'),'outside is in the status readout only');assert.equal((h.match(/>46°</g)||[]).length,1,'the outside temperature appears once');
let rows=[...h.matchAll(/class="hp-event"><time>([^<]+)<\/time><span>([^<]+)<\/span><b>([^<]+)<\/b>/g)];assert.equal(rows.length,home.recent_events,'the configured number of recent events');
for(const r of rows)assert.ok(['Call on','Call off','Valve open','Valve closed','Firing','Standby'].includes(r[3]),r[3]);
assert.match(h,/<button type="button" data-room="[a-z_0-9]+" class="hp-event">/,'a row selects its room');
assert.ok([...h.matchAll(/<a href="#system\/map\/boiler" class="hp-event">/g)].length+[...h.matchAll(/<button type="button" data-room=/g)].length===home.recent_events,'boiler rows open the boiler on System');
evalCode(`view('system').summary[0].metrics.find(m=>m.signal===signalFor('boiler','burner_state')).on='Burning'`);assert.match(homeHtml(),/Heat source<\/span><span class="hs-v">Burning 109°/,'the boiler’s state words come from config');reset();
evalCode(`systemFaults=()=>[{id:'f1',device:'boiler',label:'F4',since:null}]`);assert.match(homeHtml(),/Boiler<\/a><\/span><b><span class="(?:home-fault|fault-text)">.*F4/,'a boiler fault shows in the house panel');reset();
setCfg('recent_events',3);rows=[...homeHtml().matchAll(/class="hp-event">/g)];assert.equal(rows.length,3,'the number of recent events comes from config');reset();
// ---- side panel: a room ----
setZone('living',{temperature:67.6,setpoint:69,call:true,end_switch:true});evalCode(`Home.select('living')`);h=homeHtml();
for(const s of ['<h2>Living room</h2>','hp-big">67.6°','Set 69°',MINUS+'1.4°','<span>Call</span><b>On since ','<span>Valve</span><b>Open, proven</b>','<span>Trend</span><b>','<h3>Last 24 h</h3>','class="home-chart"','<h3>Equipment</h3>','<span>Thermostat</span><b>Now</b>','<span>Valve</span><b><a href="#system/map/','<span>Radiator 1</span><b><a href="#plan/living">No size</a>','<span>Radiator 3</span>','<summary><h3>Heat</h3></summary>','Btu/h','href="#system/map/valve_living"','href="#plan/living"'])assert.ok(h.includes(s),'room panel shows '+s);
assert.match(h,/In now<\/span><b>[\d,]+0 Btu\/h<small>Meter · (by emitter|even split)<\/small>/,'heat in, to the nearest 10, with its basis');assert.match(h,/Loss now<\/span><b>[\d,]+0 Btu\/h<small>(Learning · 22 nights|Modelled)<\/small>/,'heat loss with its basis');
assert.match(h,/class="calls"><rect /,'call hours shaded');assert.match(h,/class="band"/,'setpoint band');assert.match(h,/class="out"/,'outdoor strip');assert.equal((h.match(/class="home-chart"[^>]*>/g)||[]).length,1,'one chart, no second axis');
setCfg('chart_h',12);assert.ok(homeHtml().includes('<h3>Last 12 h</h3>'),'the chart window comes from config');reset();
evalCode(`Home.select('laundry')`);h=homeHtml();assert.match(h,/<span>Floor<\/span><b>Warmboard · \d+ ft²<\/b>/,'a radiant floor shows its size');reset();
// trend and time to setpoint
const lin=(rate,mins)=>`{t:Array.from({length:${mins/5+1}},(_,i)=>Date.now()-(${mins}-i*5)*6e4),temp:Array.from({length:${mins/5+1}},(_,i)=>67+${rate}*i*5/60)}`;
assert.ok(Math.abs(J(`Home.trend(${lin(0.6,120)},Home.cfg())`)-0.6)<1e-9,'least-squares trend in °/h');
assert.equal(J(`Home.trend(${lin(0.6,20)},Home.cfg())`),null,'too short a window gives no trend');setCfg('trend_min',10);assert.ok(J(`Home.trend(${lin(0.6,20)},Home.cfg())`)!=null,'the trend window comes from config');reset();
const eta=(T,sp,tr)=>J(`(()=>{const e=Home.eta({T:${T},sp:${sp}},${tr},Home.cfg());return e==null?null:Math.round((e-Date.now())/6e4)})()`);
assert.equal(eta(67,69,1),120);assert.equal(eta(67,69,-1),null,'heading away: no estimate');assert.equal(eta(67,69,home.eta_min_rate_f_per_h/2),null,'too slow to estimate');
assert.equal(eta(67,69,2/home.eta_max_h),home.eta_max_h*60,'at the horizon');assert.equal(eta(67,69,2/(home.eta_max_h+1)),null,'beyond the horizon');assert.equal(eta(69,69,1),null,'already there');
setCfg('eta_max_h',20);assert.ok(eta(67,69,0.21)!=null,'the horizon comes from config');setCfg('eta_min_rate_f_per_h',0.5);assert.equal(eta(67,69,0.3),null,'the minimum rate comes from config');reset();

// ---- hover card ----
let card=J(`Home.cardHtml(Home.statuses(Home.cfg()).find(s=>s.id==='front_bed'),Home.cfg())`);
for(const s of ['Front bedroom','68.2°','Set 69°','<span>Call</span><b>On</b>','<span>Valve</span><b>Open</b>','class="home-spark"','<span>6 h</span>'])assert.ok(card.includes(s),'hover card shows '+s);
setCfg('sparkline_h',3);assert.ok(J(`Home.cardHtml(Home.statuses(Home.cfg()).find(s=>s.id==='front_bed'),Home.cfg())`).includes('<span>3 h</span>'),'the sparkline window comes from config');reset();

// ---- list view: sortable rows, same selection ----
setZone('living',{temperature:66.9});setZone('dining',{temperature:71.4});evalCode(`Home.setFigure('list')`);h=homeHtml();
assert.match(h,/<table class="home-table">/);const order=()=>[...homeHtml().matchAll(/<tr data-room="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(order().slice(0,2),['living','front_bed'],'sorted by offset, coldest first');assert.equal(order().at(-1),'dining','warmest last');assert.equal(order().length,8,'heated rooms only');
evalCode(`VIEWS.home.click({target:__fake('sort:off')})`);assert.equal(order()[0],'dining','a second click reverses the sort');
evalCode(`VIEWS.home.click({target:__fake('sort:name')})`);const names=J(`Home.sorted(Home.statuses(Home.cfg())).map(s=>roomName(s.r))`);assert.deepEqual(names,[...names].sort((a,b)=>a.toLowerCase()<b.toLowerCase()?-1:1),'sorted by name');
setZone('warmboard',{temperature:undefined});evalCode(`Home.setSort('T',1)`);assert.equal(order().at(-1),'laundry','rooms without a value sort last');evalCode(`Home.setSort('T',-1)`);assert.equal(order().at(-1),'laundry','in both directions');
evalCode(`VIEWS.home.click({target:{closest:q=>q==='.home'?{}:q==='[data-room]'?{dataset:{room:'bath1'}}:null}})`);assert.equal(evalCode('roomSel'),'bath1','a row selects its room');assert.match(homeHtml(),/<tr data-room="bath1" tabindex="0" class="selected/);
for(const h of ['Room','Temp. °F','Set','Offset','Call','Valve','Since'])assert.ok(homeHtml().includes('>'+h),'list column '+h);reset();

// ---- honest states: no house snapshot, no readings in Live mode, Recorded ----
const saved=evalCode(`JSON.stringify(houseFor)`);evalCode(`globalThis.__house=houseData;houseData=null;houseFor=mode;houseLoading=false`);h=homeHtml();assert.ok(h.includes('<div class="home-state">No house model</div>'),'no snapshot: a short label');
evalCode(`Home.setFigure('list')`);assert.equal([...homeHtml().matchAll(/<tr data-room=/g)].length,8,'the list still works from the zones');evalCode(`houseData=__house;houseFor=${saved}`);reset();
evalCode(`mode='local';live={backend:'hosted-sqlite',collector:{connected:false},sources:[],values:{}};Home.select('living')`);h=homeHtml();
assert.ok(h.includes('hp-big none">No reading'),'no readings: a label, not a number');assert.ok(/Loading|No history/.test(h),'no simulated history in Live mode');assert.equal(J(`Home.simSeries(zone('living'),24)`),null,'simulation never runs outside Simulation mode');
evalCode(`mode='snapshot'`);assert.equal(J(`Home.simSeries(zone('living'),24)`),null);assert.ok(homeHtml().includes('No history'),'Recorded mode has no history');reset();
assert.equal(J(`(()=>{const v=model.views.find(v=>v.id==='home');model.views=model.views.filter(x=>x!==v);const h=VIEWS.home.render();model.views.push(v);return h})()`),'<section class="home"><div class="home-state">No home config</div></section>');

// ---- text on screen: no percentages, no sentences, in every mode and figure ----
const visible=h=>h.replace(/<(title|style)[^]*?<\/\1>/g,'').split(/<[^>]+>/).map(s=>s.replace(/&[a-z#0-9]+;/g,' ').trim()).filter(Boolean);
const check=(label)=>{const h=homeHtml();assert.ok(!h.includes('%'),label+': no percent');for(const s of visible(h)){const words=s.match(/[A-Za-z]+/g)||[];assert.ok(words.length<=4&&!/[a-z]{2}[.!?]$/.test(s),label+': not a label: "'+s+'"')}};
setZone('living',{temperature:66.9});setZone('bed3',{call:true,end_switch:false});setCfg('valve_proving_s',0);
for(const m of ['demo','snapshot','local']){evalCode(`mode='${m}';live=${m==='local'?"{backend:'hosted-sqlite',collector:{connected:true},sources:[],values:{}}":'null'}`);for(const f of ['plan','list'])for(const sel of [null,'living','right_bed']){evalCode(`Home.setFigure('${f}');roomSel=${JSON.stringify(sel)}`);check(m+' '+f+' '+sel)}}
evalCode(`mode='demo'`);for(const id of ['living','right_bed','laundry']){const c=J(`Home.cardHtml(Home.statuses(Home.cfg()).find(s=>s.id==='${id}'),Home.cfg())`);assert.ok(!c.includes('%'),'card: no percent');for(const x of visible(c))assert.ok((x.match(/[A-Za-z]+/g)||[]).length<=4,'card: not a label: '+x)}reset();

// ---- FloorPlan: the contract, text sizes and compact tiles ----
const css=readFileSync('dist/views/home.css','utf8');
const sizes=[...css.matchAll(/font-size:\s*([^;}]+)/g)].map(m=>m[1].trim());assert.ok(sizes.length>10);
for(const s of sizes){const px=+(s.match(/calc\(var\(--(?:fp|hc)-u(?:,1)?\)\s*\*\s*([\d.]+)px\)/)?.[1]??s.match(/^([\d.]+)px$/)?.[1]);assert.ok(px>=11,'font size '+s+' is at least 11 px')}
const TPX=J('FloorPlan.TEXT_PX');for(const k of ['name','value','mark','label'])assert.ok(TPX[k]>=11,'FloorPlan fits '+k+' text at 11 px or more');
svg=evalCode(`FloorPlan.svg('current',{tile:r=>Home.tile(Home.statuses(Home.cfg()).find(s=>s.id===r.id),Home.cfg()),selectedId:'living'})`);
assert.ok(!/font-size\s*[:=]/.test(svg),'no text size is fixed in plan units');assert.match(svg,/^<svg class="fp" viewBox="[^"]+" style="--fp-u:/);
const roomsCur=J(`FloorPlan.rooms('current').map(r=>r.id)`);for(const id of roomsCur)assert.ok(svg.includes(`data-room="${id}" tabindex="0" role="button"`),'room shape '+id+' carries data-room');
assert.ok([...svg.matchAll(/<rect class="fp-rad[^>]*>/g)].every(m=>/data-room="/.test(m[0])),'every radiator carries data-room');
const labelOf=id=>svg.match(new RegExp('<g class="fp-label[^"]*"[^>]*>(?:(?!</g>).)*?'+J(`roomName(roomById(${JSON.stringify(id)},'current'))`).replace(/[-]/g,'\\-')))?.[0]||'';
assert.ok(!labelOf('living').includes('fp-compact'),'a large room shows all three lines');assert.ok(labelOf('bath1').includes('fp-compact'),'a small room shows its temperature only');
assert.equal((svg.match(/fp-ring-select/g)||[]).length,1,'one selection outline');
assert.ok(evalCode(`FloorPlan.svg('current',{tile:()=>({fill:'nonsense',value:'1',label:''})})`).includes('fp-f-none'),'an unknown fill falls back to none');
for(const f of ['none','below1','below2','above1','above2','hatch','blank'])assert.ok(J('FloorPlan.FILLS').includes(f));
const vb=s=>s.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);const side=vb(svg),stack=vb(evalCode(`FloorPlan.svg('current',{stack:true})`));assert.ok(stack[2]<side[2]&&stack[3]>side[3],'stacked floors: narrower and taller');
assert.ok(evalCode(`FloorPlan.svg('renovated',{dashed:true})`).includes('fp-frame'),'Plan mode draws its frame dashed');
assert.ok(svg.includes('>Street</text>'),'street at the bottom');
const cool=evalCode(`FloorPlan.svg('renovated',{tile:r=>r.id==='entry'?{fill:'none',value:'',label:'No heat',outline:'cool'}:{fill:'none',value:'',label:''}})`);assert.equal((cool.match(/fp-ring fp-ring-cool/g)||[]).length,1,'outline: cool draws one cool outline');assert.ok(!cool.includes('fp-ring-fault'));
assert.ok(cool.includes('>No heat</text>'),'a label shows without a value');assert.ok(evalCode(`FloorPlan.svg('current',{placing:true})`).includes('fp-placing'));
// point(): plan feet from screen coordinates, for side-by-side and stacked floors (the screen transform is the identity here)
const pt=(x,y,stack)=>J(`FloorPlan.point({clientX:${x},clientY:${y},target:{closest:()=>({createSVGPoint:()=>({x:0,y:0,matrixTransform(){return {x:this.x,y:this.y}}}),getScreenCTM:()=>({inverse:()=>null}),classList:{contains:c=>c==='fp-stack'&&${!!stack}}})}})`);
assert.deepEqual(pt(10,52-20),{level:1,x:10,d:20});const w=J('PLAN.width+PLAN.gap');assert.deepEqual(pt(w+5,52-30),{level:2,x:5,d:30});
const H=J('PLAN.top-PLAN.bottom');assert.deepEqual(pt(5,52-12,true),{level:1,x:5,d:12});const p2=pt(7,H+2+2.6+52-15,true);assert.equal(p2.level,2);assert.ok(Math.abs(p2.d-15)<1e-9&&p2.x===7);
assert.equal(J(`FloorPlan.point({target:{closest:()=>null}})`),null,'off the plan: null');
h=homeHtml();assert.equal((h.match(/°F/g)||[]).length,1,'°F once on the plan figure');evalCode(`Home.setFigure('list')`);assert.equal((homeHtml().match(/°F/g)||[]).length,1,'°F once on the list');evalCode(`Home.select('living')`);assert.equal((homeHtml().match(/°F/g)||[]).length,2,'and once more on the room chart');reset();
console.log('PASS: Home tile states, offsets, status readout, selection and route, house and room panels, list sort, honest states, labels only, config-driven thresholds, FloorPlan text never under 11 px');
