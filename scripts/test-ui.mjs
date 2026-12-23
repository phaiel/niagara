import {readFileSync} from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const content=readFileSync('dist/app.js','utf8').replace(/init\(\)\.catch\(e=>\{.*$/s,'');
const root={innerHTML:''},overlay={innerHTML:''},klass={add(){},remove(){}};
const toasts=[];const document={activeElement:null,querySelector(s){return s==='#app'?root:s==='#overlay'?overlay:s==='.app'?{classList:klass}:null},querySelectorAll(){return[]},addEventListener(){},getElementById(){return null},createElement(){return {remove(){},set innerHTML(v){toasts.push(v)}}},body:{append(){}}};
const ctx=vm.createContext({document,window:{addEventListener(){}},location:{hash:'',origin:'https://example.com',search:''},localStorage:{getItem(){return null},setItem(){},removeItem(){}},URL,URLSearchParams,structuredClone,requestAnimationFrame(){},setTimeout(){},console});
vm.runInContext(content,ctx);for(const f of [...readFileSync('dist/index.html','utf8').matchAll(/<script src="\.\/(views\/[^"]+\.js)"/g)].map(m=>'dist/'+m[1]))vm.runInContext(readFileSync(f,'utf8'),ctx,{filename:f});
ctx.seed=JSON.parse(readFileSync('dist/system.json','utf8'));
vm.runInContext('model=structuredClone(seed); defaultModel=structuredClone(seed)',ctx);
function evalCode(s){return vm.runInContext(s,ctx)}
for(const m of ['demo','snapshot','local']){evalCode('mode='+JSON.stringify(m)+'; live={backend:"hosted-sqlite",collector:{connected:false,polls:0,samples:0},sources:[],values:{}};localAvailable=true');for(const p of ['overview','topology','equipment','rooms','analytics','events','integrations','settings']){evalCode('page='+JSON.stringify(p)+'; selected=null; render()');assert.ok(root.innerHTML.length>1500,`${m} ${p}`);assert.ok(!root.innerHTML.includes('data-nav="settings"'));assert.ok(!root.innerHTML.includes('System model'));}}
evalCode('mode="demo";page="topology";show.control=true;show.measurement=true;render()');let graph=root.innerHTML;assert.equal((graph.match(/class="map-edge-hit"/g)||[]).length,ctx.seed.connections.length,'all current model connections have a rendered route');assert.ok(!graph.includes('unmapped endpoints'));
evalCode('const edge=model.connections.find(e=>e.id==="boiler.supply>separator.primary_supply");edge.to_port="radpump.in";render()');assert.ok(root.innerHTML.includes('boiler.supply → radpump.in'));
evalCode('page="equipment";selected="boiler";drawerTab="ports";render()');assert.ok(overlay.innerHTML.includes('Edit connection'));assert.ok(overlay.innerHTML.includes('Ports'));
evalCode('drawerTab="signals";renderDrawer()');assert.ok(overlay.innerHTML.includes('Burner'));
evalCode('selected=null;query="vitodens";typeFilter="all";stateFilter="all"');assert.equal(evalCode('equipmentList().length'),1);
evalCode('page="rooms";selected="zone:living";drawerTab="overview";render()');assert.ok(overlay.innerHTML.includes('End switch'));
evalCode('page="integrations";selected=null;sourceSelection="viessmann";render()');assert.ok(root.innerHTML.includes('/api/oauth/start'));assert.ok(root.innerHTML.includes('/api/oauth/callback'));
console.log('PASS: all views in all data modes, every map edge, edited endpoint, inventory filters, device/room inspectors, OAuth action');
// Prove a newly configured circuit and a renamed signal render with no page-specific code.
evalCode('mode="demo";model=structuredClone(seed);defaultModel=structuredClone(seed);model.circuits.push({id:"basement",label:"Basement",asset_id:"basement-manifold",members:["basement-manifold"],color:"#667aaa",signals:{supply:"basement.temp"}});model.assets.push({id:"basement-manifold",name:"Basement manifold",kind:"manifold",meta:{}});model.signals.push({id:"basement.temp",label:"Supply",asset_id:"basement-manifold",unit:"°F",data_type:"number",meta:{}});mock["basement.temp"]=94.2;page="overview";render()');
assert.ok(root.innerHTML.includes('Basement'));assert.ok(root.innerHTML.includes('94.2 °F'));
evalCode('model.views.find(v=>v.id==="overview").summary[0].metrics[1].signal="basement.temp";render()');assert.ok(root.innerHTML.includes('94.2 °F'));
evalCode('model.source_panels.push({id:"test",label:"Test integration",icon:"sensor",status:"planned",fields:[{label:"Mapped zones",value_from:"zone_count"}]});sourceSelection="test";page="integrations";render()');assert.ok(root.innerHTML.includes('Test integration'));assert.ok(root.innerHTML.includes('Mapped zones'));
evalCode('model.ports.push({id:"basement-manifold.in",asset_id:"basement-manifold",direction:"in",medium:"water"});model.connections.push({id:"extra",from_port:"separator.secondary_supply_ci",to_port:"basement-manifold.in",kind:"supply"});page="topology";render()');assert.ok(root.innerHTML.includes('UNPOSITIONED EQUIPMENT'));assert.ok(root.innerHTML.includes('data-edge="extra"'));
console.log('PASS: new circuit, re-bound metric, added source panel and new map asset render from configuration');

evalCode('live={collector:{grafana_url:"https://grafana.example.com"}};page="overview";render()');assert.ok(root.innerHTML.includes("/d-solo/niagara-telemetry/"));assert.ok(root.innerHTML.includes("panelId=1"));assert.ok(!root.innerHTML.includes("<canvas"));
evalCode('live=null;render()');assert.ok(root.innerHTML.includes("Not connected"));assert.ok(!root.innerHTML.includes("<iframe"));
console.log("PASS: native Grafana panel URL and honest disconnected state");

// House page: built from analytics snapshots alone, in every data mode; what-if options move the totals;
// element and room inspectors; simulated rooms only in Simulation mode; an honest state with no snapshot.
const snap=k=>JSON.parse(readFileSync('dist/analytics/'+k+'.json','utf8'));
ctx.houseSnaps={house:snap('house'),envelope:snap('envelope'),solar:snap('solar'),rooms:snap('rooms.simulation')};
for(const m of ['demo','snapshot','local']){evalCode(`mode=${JSON.stringify(m)};houseData={...houseSnaps,rooms:mode==='demo'?houseSnaps.rooms:null};houseFor=mode;housePhase='current';houseChoice={...houseSnaps.envelope.data.base};houseLayer='loss';page='house';selected=null;render()`);
 const html=root.innerHTML;assert.ok(html.includes('data-nav="house"'),m);assert.ok(html.includes('>936<'),m+' total');assert.ok(html.includes('Basement walls'));assert.ok(html.includes('Sun by facade'));assert.equal(html.includes('Simulated house'),m==='demo',m+' rooms source');if(m==='local')assert.ok(html.includes('Rooms haven’t been learned yet'))}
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
