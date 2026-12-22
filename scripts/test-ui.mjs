import {readFileSync} from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const content=readFileSync('dist/app.js','utf8').replace(/init\(\)\.catch\(e=>\{.*$/s,'');
const root={innerHTML:''},overlay={innerHTML:''},klass={add(){},remove(){}};
const toasts=[];const document={activeElement:null,querySelector(s){return s==='#app'?root:s==='#overlay'?overlay:s==='.app'?{classList:klass}:null},querySelectorAll(){return[]},addEventListener(){},getElementById(){return null},createElement(){return {remove(){},set innerHTML(v){toasts.push(v)}}},body:{append(){}}};
const ctx=vm.createContext({document,window:{addEventListener(){}},location:{hash:'',origin:'https://example.com',search:''},localStorage:{getItem(){return null},setItem(){}},URL,URLSearchParams,structuredClone,requestAnimationFrame(){},setTimeout(){},console});
vm.runInContext(content,ctx);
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

// Rooms layer: live heat call per room, radiators, per-room heat loss and demand. The per-room numbers are pure
// functions of the model, the live values and the snapshots, so they are checked against what they must add up to.
evalCode(`mode='demo';model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();houseData={...houseSnaps};houseFor=mode;housePhase='current';houseChoice={...houseSnaps.envelope.data.base};houseLayer='rooms';houseFloor=1;page='house';selected=null;roomDraft=null;render()`);
let html=root.innerHTML;for(const t of ['Right now','Heat call now','Design day','First floor','Second floor','Cast iron','Underfloor','Dining room','Mortar-bed bathroom','Heat in, from the manifold meter'])assert.ok(html.includes(t),'rooms layer shows '+t);
assert.ok(html.includes('3 <small>of 8</small>'),'three rooms calling in the simulation');
// the meter's heat goes to the rooms with proven valves and adds back up to the meter; closed valves get none
const split=evalCode(`JSON.stringify(Object.fromEntries(Object.entries(heatSplit()).map(([k,v])=>[k,v.btuh])))`);const sp=JSON.parse(split),meter=c=>evalCode(`val(model.circuits.find(c=>c.id===${JSON.stringify(c)}).signals.btu)`);
assert.ok(Math.abs(sp.bed1+sp.other_ci-meter('radiators'))<1e-6,'radiator meter split adds up');assert.ok(Math.abs(sp.bath-meter('radiant'))<1e-6,'floor meter split adds up');
for(const z of ['living','dining','bed2','bed3','warmboard'])assert.equal(sp[z],0,z+' has a closed valve');
// heat loss now, at design, and the water temperature that meets design, back-substituted through the emitter law
const d=JSON.parse(evalCode(`const x=roomDemand(zone('living'));JSON.stringify({ua:x.ua,loss:x.lossNow,T:x.now.T,To:x.outdoor,design:x.design,w:x.waterAtDesign,K:x.k.K,n:x.k.n,indoor:hEnv().design.indoor_f,dT:designDelta()})`));
assert.ok(Math.abs(d.loss-d.ua*(d.T-d.To))<1e-6);assert.ok(Math.abs(d.design-d.ua*d.dT)<1e-6);assert.ok(Math.abs(d.K*(d.w-d.indoor)**d.n-d.design)<1e-6*d.design,'water at design meets the design load');
// the walls a room takes: a room over the whole footprint on each floor (plus the dormers' faces) gets nearly all the
// above-grade walls, windows and doors that lose heat from the house (the rest are corner returns); no strip of wall is taken by two of the configured rooms; windows go to the
// rooms behind them
const whole=evalCode(`[1,2].map(f=>roomEnvelope({floor:f,rects_ft:[[0,8.833,28.75,50.5],[0,22,28.75,40]]}).ua).reduce((a,b)=>a+b,0)`),groups=evalCode(`const b=houseCase('current',houseChoice).b;hEnv().phases.current.elements.filter(e=>/^(masonry|wood|window|door):/.test(e.key)&&!e.key.includes('basement')).reduce((a,e)=>a+pickValue(e).ua*(e.boundary==='outdoors'?1:e.boundary==='house_sunroom'?b:0),0)`);
assert.ok(whole<=groups+1e-6&&whole>=0.95*groups,`whole-floor rooms take ${whole.toFixed(0)} of ${groups.toFixed(0)} Btu/h·°F`);
assert.equal(evalCode(`const ph=hHouse().phases.current;ph.wall_strips.filter(([f,side,plane,u])=>model.zones.filter(z=>{const p=roomPlan(z);return p&&p.floor===f&&p.rects_ft.some(r=>rectTouches(side,plane,u+0.5,r))}).length>1).length`),0,'no wall strip counted twice');
const owner=JSON.parse(evalCode(`JSON.stringify(Object.fromEntries(model.zones.flatMap(z=>(roomEnvelope(roomPlan(z))?.parts||[]).filter(p=>p.key.startsWith('window:')).map(p=>[p.key.slice(7),z.id]))))`));
assert.deepEqual([owner.left3,owner['Porch rear window'],owner['Front gable triple window'],owner['Left dormer triple'],owner['Right dormer 2']],['dining','living','bed1','bed2','bed3']);
// What if moves the modelled rooms with the envelope: single-pane windows raise every room that has glass
evalCode(`zone('living')&&(houseData={...houseSnaps,rooms:null})`);const before=evalCode(`roomDemand(zone('living')).ua`);evalCode(`houseChoice={...houseChoice,windows:'single'}`);assert.ok(evalCode(`roomDemand(zone('living')).ua`)>before);assert.equal(evalCode(`roomDemand(zone('living')).source`),'modelled');
evalCode(`houseChoice={...houseSnaps.envelope.data.base};houseData={...houseSnaps};render()`);
// inspector, layout editing and saving: outside Live mode the layout applies to this session only
evalCode(`selected='room:dining';renderDrawer()`);for(const t of ['Walls and windows it touches','On the plan','Edit layout','Water needed at design','Learner'])assert.ok(overlay.innerHTML.includes(t),'room inspector shows '+t);
evalCode(`startRoomDraft('dining');roomDraft.plan.rects_ft=[[0,22,15,36]];placeRadiator({x:0.4,d:30});placeRadiator({x:7,d:35.8});renderDrawer()`);assert.ok(overlay.innerHTML.includes('Save layout'));assert.ok(overlay.innerHTML.includes('Editing, not saved yet'));
assert.deepEqual(JSON.parse(evalCode(`JSON.stringify(roomDraft.units.slice(-2).map(u=>[u.wall,u.x_ft,u.d_ft]))`)),[['left',0.5,30],['back',7,35.5]]);
await evalCode(`saveRoomLayout()`);assert.equal(evalCode('roomDraft'),null);
assert.deepEqual(JSON.parse(evalCode(`JSON.stringify(model.rooms.find(r=>r.id==='room_dining').meta.plan)`)),{floor:1,rects_ft:[[0,22,15,36]],provisional:false,basis:'Drawn on the House page'});
assert.equal(evalCode(`asset('emit_dining').meta.plan.units.length`),3);assert.ok(toasts.at(-1).includes('simulation only'));
// recorded and live modes without thermostats say so instead of showing zeros
evalCode(`mode='snapshot';render()`);assert.ok(root.innerHTML.includes('The recorded poll has boiler values only'));
evalCode(`mode='local';live={values:{}};render()`);assert.ok(root.innerHTML.includes('No thermostat readings yet'));assert.ok(!root.innerHTML.includes('3 <small>of 8</small>'));
console.log('PASS: rooms layer: live heat call, meter split adds up, heat loss and design water temperature, walls assigned once, layout editing');
