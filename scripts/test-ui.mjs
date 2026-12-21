import {readFileSync} from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const content=readFileSync('dist/app.js','utf8').replace(/init\(\)\.catch\(e=>\{.*$/s,'');
const root={innerHTML:''},overlay={innerHTML:''},klass={add(){},remove(){}};
const document={activeElement:null,querySelector(s){return s==='#app'?root:s==='#overlay'?overlay:s==='.app'?{classList:klass}:null},querySelectorAll(){return[]},addEventListener(){},getElementById(){return null}};
const ctx=vm.createContext({document,window:{addEventListener(){}},location:{hash:'',origin:'https://example.com',search:''},localStorage:{getItem(){return null},setItem(){}},URL,URLSearchParams,structuredClone,requestAnimationFrame(){},console});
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
