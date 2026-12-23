// Analytics (dist/views/analytics.js): what the models and the learner say about the selected house. The 3D model
// coloured by heat loss or sun, heat loss by element group with the what-if assumptions, sun by facade, the rooms the
// learner has measured, a selected surface's numbers, and the model and weather dates. Checked in every data mode and
// for both houses, against the envelope and solar snapshots, with the page's own change and click handlers.
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {loadApp} from './ui-harness.mjs';
const {root,evalCode,simulate}=loadApp();simulate();
const J=s=>JSON.parse(evalCode('JSON.stringify('+s+')'));
// The harness's document drops event listeners; register app.js's own change and click handlers again to drive them.
{const app=readFileSync('dist/app.js','utf8');evalCode(`var appListeners={};document.addEventListener=(t,f)=>{appListeners[t]=f}`);
 for(const t of ['change','click'])evalCode(app.match(new RegExp("^document\\.addEventListener\\('"+t+"'.*$",'m'))[0])}
const change=(dataset,value,id='')=>evalCode(`appListeners.change({target:{id:${JSON.stringify(id)},dataset:${JSON.stringify(dataset)},value:${JSON.stringify(value)}}})`);
const click=action=>evalCode(`appListeners.click({target:{closest:()=>({dataset:{action:${JSON.stringify(action)}},tagName:'BUTTON'})}})`);
const reset=(extra='')=>evalCode(`mode='demo';model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();houseData={...houseSnaps};houseFor=mode;houseLoading=false;houseError=null;houseChoice={...houseSnaps.envelope.data.base};
 houseLayer='rooms';houseGroup=null;selected=null;roomSel=null;houseId='niagara';page='analytics';${extra};render()`);
const page=()=>root.innerHTML.match(/<section class="plan-mode[\s\S]*?<\/section>(?=<\/div><\/main>)/)?.[0]||'';
const panel=()=>page().match(/<aside class="plan-panel"[^>]*>([\s\S]*)<\/aside>/)?.[1]||'';
const visible=h=>{const out=[...h.matchAll(/>([^<]+)</g)].map(m=>m[1]).concat([...h.matchAll(/\stitle="([^"]*)"/g)].map(m=>m[1]));
 return out.map(t=>t.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').trim()).filter(Boolean)};
const total=()=>panel().match(/<h3>Heat loss<\/h3><div class="plan-load"><b>([^<]*)<\/b><small>Btu\/h·°F<\/small>/)?.[1];
const row=label=>panel().match(new RegExp('<span>'+label+'</span><b>([^<]*)'))?.[1]?.trim();
const fmt0=v=>J(`fmt(${v},0)`);

// ---- the page: the 3D model and its controls, the rail and the route ----
reset();
assert.ok(J(`pageKnown('analytics')`)&&J(`nav.some(n=>n[0]==='analytics')`),'#analytics is a page on the rail');
for(const t of ['id="houseCanvas"','data-action="an-layer:loss" class="active"','data-action="an-layer:sun"','data-action="house-view:iso"','id="houseCompass"'])assert.ok(page().includes(t),'page shows '+t);
assert.equal(evalCode('houseLayer'),'loss','opens on heat loss');
console.log('PASS: Analytics renders the 3D model with Heat loss and Sun layers and the camera views');

// ---- heat loss: the current house's total, its groups, and a what-if select ----
assert.equal(total(),'936','current house: 936 Btu/h·°F');
const base=J(`houseCase('current')`);assert.ok(Math.abs(Object.values(base.groups).reduce((a,b)=>a+b,0)-base.total)<1e-6,'the groups add up to the total');
const groups=[...panel().matchAll(/<button class="plan-group[^"]*" data-action="house-group:([^"]+)"[^>]*><span>([^<]*)<\/span><i[^>]*><\/i><b>([^<]*)<\/b>/g)].map(m=>m.slice(1));
assert.deepEqual(groups.map(g=>g[0]),Object.keys(base.groups).filter(g=>base.groups[g]>0.05),'one row per element group');
for(const [g,label,v] of groups){assert.equal(v,fmt0(base.groups[g]),g);assert.equal(label,J(`hEnv().groups[${JSON.stringify(g)}]`))}
assert.equal(row('At design'),J(`planBtu(${base.total}*designDelta())`),'At design: UA × (indoor − outdoor)');
assert.equal(row('Air changes'),'0.60 ACH');assert.equal(row('Ceiling'),'R-10');
assert.ok(/<select data-house-unknown="basement_insulation">[\s\S]*?<option value="spray_foam_2in" >2″ closed-cell foam · 695<\/option>/.test(panel()),'each option shows the total it gives');
change({houseUnknown:'basement_insulation'},'spray_foam_2in');assert.equal(J('houseChoice.basement_insulation'),'spray_foam_2in');assert.equal(total(),'695','2″ closed-cell foam under the basement: 695');
assert.ok(panel().includes('<option value="spray_foam_2in" selected>'),'and the select shows it');
click('house-group:brick_walls');assert.equal(evalCode('houseGroup'),'brick_walls');assert.ok(panel().includes('<button class="plan-group active" data-action="house-group:brick_walls" aria-pressed="true">'));
click('house-reset');assert.equal(total(),'936','Reset returns to the assumed case');assert.equal(evalCode('houseGroup'),null);
console.log('PASS: heat loss: 936 Btu/h·°F for the current house, its groups add up, spray foam gives 695, Reset returns');

// ---- the renovation house, chosen in the topbar's house selector ----
assert.ok(root.innerHTML.includes('<select id="houseSelect" aria-label="House"><option value="niagara" selected>'),'the house selector');
change({},'niagara-renovation','houseSelect');assert.deepEqual(J('[houseId,curHouse().phase,housePhase]'),['niagara-renovation','renovated','renovated']);assert.equal(evalCode('page'),'analytics','a planned house keeps Analytics');
assert.equal(total(),fmt0(J(`houseCase('renovated').total`)));assert.equal(row('Air changes'),'0.35 ACH');assert.equal(row('Ceiling'),'R-30');
change({houseUnknown:'basement_insulation'},'spray_foam_2in');assert.equal(total(),'692','renovation house with spray foam: 692');
click('house-reset');assert.equal(evalCode('housePhase'),'renovated','Reset keeps the selected house');assert.equal(total(),fmt0(J(`houseCase('renovated',hEnv().base).total`)));
change({},'niagara','houseSelect');assert.equal(total(),'936');
console.log('PASS: the renovation house: its own total, air changes and ceiling; with spray foam 692');

// ---- the sun layer: sun by facade, and the 3D colours follow the layer ----
reset();
const wall='masonry:left',win=J(`Object.entries(solarWindows('current')).find(([k,w])=>w.glass_ft2>0&&w.kwh.with_neighbours>0)[0]`);
assert.notEqual(J(`surfaceColor('${wall}')`),J('HOUSE_NEUTRAL.wall'),'heat loss colours the walls');
click('an-layer:sun');assert.equal(evalCode('houseLayer'),'sun');assert.ok(page().includes('data-action="an-layer:sun" class="active"'));
assert.equal(J(`surfaceColor('${wall}')`),J('HOUSE_NEUTRAL.wall'),'sun leaves the walls neutral');assert.notEqual(J(`surfaceColor('window:'+${JSON.stringify(win)})`),J('HOUSE_NEUTRAL.wall'),'and colours the windows');
assert.ok(panel().indexOf('Sun by facade')<panel().indexOf('<h3>Heat loss</h3>'),'sun by facade leads the panel');
const sun=J(`(()=>{const ph=hSolar().phases.current,w=Object.values(ph.windows).filter(x=>x.boundary==='outdoors'||x.boundary==='basement');return {sides:Object.entries(hHouse().facades).map(([k,f])=>[f.label,fmt(w.filter(x=>x.side===k).reduce((a,x)=>a+x.kwh.with_neighbours,0),0)]),into:fmt(ph.into_house_kwh.with_neighbours,0)}})()`);
const rows=[...panel().matchAll(/<div class="sun-row"><span>([^<]*) <small>[^<]*<\/small><\/span>[\s\S]*?<\/div><b>([^<]*)<\/b><\/div>/g)].map(m=>[m[1],m[2]]);
assert.deepEqual(rows,sun.sides,'one row per facade: January kWh through its windows, with the neighbours');assert.equal(row('Into heated rooms'),sun.into);
reset(`houseLayer='sun';houseData={...houseSnaps,solar:null}`);assert.ok(panel().includes('<h3>Sun by facade</h3><div class="plan-empty">No solar snapshot</div>'),'no solar snapshot: a label');
console.log('PASS: the sun layer shows sun by facade from the solar snapshot; the 3D colours follow the layer');

// ---- learned rooms: the simulated house in Simulation, Not learned yet in Live with no rooms snapshot ----
reset();
const learned=J(`houseSnaps.rooms.data.rooms.map(r=>[r.name,fmt(r.ua.mean,0)])`);
assert.ok(panel().includes('<h3>Learned rooms <small>Btu/h·°F</small> <small class="plan-whatif">Simulated house</small></h3>'),'Simulation: labelled Simulated house');
assert.deepEqual([...panel().matchAll(/<div class="an-room"><span>([^<]*)<\/span><b>([^<]*)<\/b>/g)].map(m=>[m[1],m[2]]),learned,'every learned room and its UA');
reset(`mode='local';houseFor=mode;houseData={...houseSnaps,rooms:null}`);assert.ok(panel().includes('<h3>Learned rooms</h3><div class="plan-empty">Not learned yet</div>'),'Live with no rooms snapshot: Not learned yet');
reset(`mode='local';houseFor=mode;houseData={...houseSnaps,rooms:{...houseSnaps.rooms,source:'live'}}`);assert.ok(panel().includes('an-room')&&!panel().includes('Simulated house'),'a live rooms snapshot carries no Simulated label');
reset(`mode='snapshot';houseFor=mode;houseData={...houseSnaps,rooms:null}`);assert.ok(panel().includes('<div class="plan-empty">None in this mode</div>'));
console.log('PASS: learned rooms list in Simulation labelled Simulated house; Live with no rooms snapshot shows Not learned yet');

// ---- a surface: its area, U, UA, heat at design and the assumptions it depends on; a window's sun ----
reset(`selected='el:basement_above'`);
const el=J(`(()=>{const e=houseElements('basement_above','current')[0];return {v:pickValue(e),depends:e.depends}})()`);
assert.ok(panel().includes('<h2>Basement wall · above grade</h2>'));
assert.equal(row('Area'),fmt0(el.v.area_ft2)+' ft²');assert.equal(row('U-value'),J(`fmt(${el.v.u},3)`));assert.equal(row('UA'),J(`fmt(${el.v.ua},1)`),'the surface\'s UA');assert.equal(row('At design'),J(`planBtu(${el.v.ua}*designDelta())`));
for(const k of el.depends)assert.equal(row(J(`HOUSE_UNKNOWNS[${JSON.stringify(k)}][0]`)),J(`unknownLabel(${JSON.stringify(k)},houseChoice[${JSON.stringify(k)}])`),'and the assumption '+k);
change({houseUnknown:'basement_insulation'},'spray_foam_2in');assert.equal(row('UA'),J(`fmt(pickValue(houseElements('basement_above','current')[0]).ua,1)`));assert.notEqual(row('UA'),J(`fmt(${el.v.ua},1)`),'the what-if changes the surface\'s UA');
assert.equal(evalCode(`VIEWS.analytics.keydown({key:'Escape'})`),true);assert.equal(evalCode('selected'),null,'Escape returns to the house');
reset(`selected='el:window:'+${JSON.stringify(win)}`);const w=J(`solarWindows('current')[${JSON.stringify(win)}]`);
assert.ok(panel().includes('<h3>Sun · January <small>kWh</small></h3>'));assert.equal(row('With neighbours'),J(`fmt(${w.kwh.with_neighbours},1)`));assert.ok(row('UA'),'a window has a UA too');
click('an-el-close');assert.equal(evalCode('selected'),null);
console.log('PASS: a selected surface shows its area, U, UA and heat at design, follows the what-if, and a window shows its January sun');

// ---- model and weather dates ----
reset();
assert.equal(row('Model'),J(`new Date(houseSnaps.envelope.computed_at).toLocaleDateString()`));assert.equal(row('Weather'),J(`new Date(hSolar().period.start).toLocaleString('en-US',{month:'short',year:'numeric',timeZone:'UTC'})`));
console.log('PASS: the model and weather dates');

// ---- every data mode, both houses; loading, error and missing snapshot are labels ----
for(const m of ['demo','snapshot','local'])for(const h of ['niagara','niagara-renovation'])for(const layer of ['loss','sun']){
 reset(`mode='${m}';houseFor=mode;houseData={...houseSnaps,rooms:mode==='demo'?houseSnaps.rooms:null};houseId='${h}';houseLayer='${layer}'`);
 assert.ok(root.innerHTML.includes('class="content page-analytics"')&&page().includes('id="houseCanvas"'),`${m} ${h} ${layer}`);assert.equal(total(),fmt0(J(`houseCase(curHouse().phase).total`)),`${m} ${h}: the total for the house`)}
reset(`houseData=null;houseFor=null;houseLoading=true`);assert.ok(page().includes('<span class="plan-loading">Loading</span>'),'Loading');
reset(`houseData=null;houseFor=mode;houseError='HTTP 500'`);assert.ok(page().includes('<span class="plan-loading">House model unavailable</span>'),'House model unavailable');
reset(`mode='local';houseData={house:null,envelope:null,solar:null,rooms:null};houseFor='local'`);assert.ok(page().includes('<span class="plan-loading">House model unavailable</span>'),'No house snapshot');
console.log('PASS: Analytics renders in every data mode for both houses; loading, error and missing-snapshot states are labels');

// ---- no sentences, no percentages ----
const sentence=t=>t.split(/·|\n/).some(seg=>(seg.match(/[A-Za-z]{2,}/g)||[]).length>=5||/[a-z]{2,}[.!?](\s|$)/.test(seg));
let states=0;
for(const m of ['demo','local'])for(const h of ['niagara','niagara-renovation'])for(const layer of ['loss','sun'])for(const sel of [null,'el:basement_above','el:masonry:left','el:window:'+win,'el:basement_floor']){
 reset(`mode='${m}';houseFor=mode;houseData={...houseSnaps,rooms:mode==='demo'?houseSnaps.rooms:null};houseId='${h}';houseLayer='${layer}';selected=${JSON.stringify(sel)}`);states++;
 const texts=visible(page());assert.ok(texts.length>8,`${m}/${h}/${layer}/${sel}: page text found`);
 for(const t of texts){assert.ok(!t.includes('%'),`${m}/${h}/${layer}/${sel}: no percentages: ${t}`);assert.ok(!sentence(t),`${m}/${h}/${layer}/${sel}: no sentences: ${t}`)}}
assert.ok(sentence('Enter the size of each radiator below.')&&!sentence('Basement wall · above grade'),'the sentence test itself');
console.log(`PASS: no sentences and no percentages in ${states} Analytics states`);
