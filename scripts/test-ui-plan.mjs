// Plan (dist/views/plan.js): the design-day page. One heading, the floor plan with the temperature each room holds on
// the design day, and a panel for the selected room or the house. The house comes from the topbar's house selector
// (houseId, curHouse()); the renovation is its own house. Each number is checked against what it must satisfy: the held
// temperature against the room's heat balance in both houses, the doc's worked example, the route, every [design.view]
// tunable, every data mode, the controls the page no longer has, and the rule that the page holds no sentences and no
// percentages.
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {loadApp} from './ui-harness.mjs';
const {root,evalCode,simulate}=loadApp();simulate();
const J=s=>JSON.parse(evalCode('JSON.stringify('+s+')'));
const css=readFileSync('dist/views/plan.css','utf8'),src=readFileSync('dist/views/plan.js','utf8');
const HOUSES={niagara:'current','niagara-renovation':'renovated'};
// The worked example's living-room sizes (docs/design-reasoning.md): 3-column 26″ × 10 and × 8, 2-column 32″ × 12.
const SIZES=`asset('emit_living').meta.plan.units.forEach((u,i)=>u.rating=[{type:'cast_iron_column',count:3,height_in:26,sections:10},{type:'cast_iron_column',count:3,height_in:26,sections:8},{type:'cast_iron_column',count:2,height_in:32,sections:12}][i]);`;
const MOVE=`setMove('emit_living#r3','tv');`,RENO=`houseId='niagara-renovation';`;
const reset=(extra='')=>evalCode(`mode='demo';model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();houseData={...houseSnaps};houseFor=mode;houseLoading=false;houseError=null;houseChoice={...houseSnaps.envelope.data.base};
 houseData.house=structuredClone(houseSnaps.house);houseSupply=null;renoMoves={};emitterDraft=null;placing=false;roomSel=null;selected=null;houseId='niagara';page='plan';${extra};render()`);
// FloorPlan.svg records what Plan asks of it, so each tile can be read back as data.
evalCode(`var lastPlanOpts;{const f=FloorPlan.svg;FloorPlan.svg=(p,o)=>{lastPlanOpts={p,o,tiles:Object.fromEntries(FloorPlan.rooms(p).map(r=>[r.id,o.tile(r)]))};return f(p,o)}}`);
const page=()=>root.innerHTML.match(/<section class="plan-mode[\s\S]*?<\/section>(?=<\/div><\/main>)/)?.[0]||'';
const main=()=>page().match(/<div class="plan-main">([\s\S]*?)<aside class="plan-panel"/)?.[1]||'';
const panel=()=>page().match(/<aside class="plan-panel"[^>]*>([\s\S]*)<\/aside>/)?.[1]||'';
const visible=h=>{h=h.replace(/<style>[\s\S]*?<\/style>/g,'');const out=[...h.matchAll(/>([^<]+)</g)].map(m=>m[1]).concat([...h.matchAll(/\stitle="([^"]*)"/g)].map(m=>m[1]));
 return out.map(t=>t.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').trim()).filter(Boolean)};
// Each room's label on the plan as FloorPlan drew it: name (a long one wraps onto two tspans), value, mark, label line.
const drawn=()=>Object.fromEntries([...main().matchAll(/<g class="fp-label[^"]*"[^>]*>([\s\S]*?)<\/g>/g)].map(m=>{const g=m[1],t=c=>g.match(new RegExp('<text class="'+c+'(?: fp-anchor)?"[^>]*>([\\s\\S]*?)</text>'))?.[1];
 const value=t('fp-value'),nm=t('fp-name'),lines=[...nm.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(x=>x[1]),name=lines.length?lines.reduce((a,b)=>a.endsWith('-')?a+b:a+' '+b):nm;
 return [name,{value:value?.replace(/<tspan[\s\S]*$/,'')??null,mark:value?.match(/<tspan class="fp-mark"[^>]*>([^<]*)/)?.[1]??null,sub:t('fp-sub')??null}]}));
const design=J('hEnv().design'),Tin=design.indoor_f,To=design.outdoor_f;

// ---- tunables: every [design.view] setting reaches the page from the house snapshot, and nothing else is there ----
reset();const V=J('planView()'),lib=J('lib().design');
assert.deepEqual(Object.keys(V).sort(),['cover_with','held_steps','held_tolerance_f','short_strong_f'],'[design.view] holds only what Plan reads');
for(const k of ['held_steps','held_tolerance_f','short_strong_f'])assert.ok(V[k]>0,k);
for(const k of Object.keys(V))assert.ok(new RegExp('\\b'+k+'\\b').test(src),'plan.js reads '+k);
assert.deepEqual(Object.keys(V.cover_with).sort(),['count','height_in','type']);assert.equal(lib.supply_range_f.length,2);
assert.deepEqual(J('supplies()'),lib.default_supply_f,'the supplies Plan uses start at [design] default_supply_f');
console.log('PASS: Plan tunables come from [design.view] and [design] in rooms_plan.toml through the house snapshot; the strip and supply settings are gone');

// ---- the held temperature: back-substituted into the heat balance, in both houses and across the supply range ----
reset(SIZES+MOVE);
let checked=0;
for(const [h,phase] of Object.entries(HOUSES))for(const s of [lib.supply_range_f[0],120,140,160,175,lib.supply_range_f[1]]){
 const M=J(`(houseId='${h}',houseSupply={radiators:${s},radiant:${s}},(()=>{const M=planModel(),V=planView();return {phase:M.phase,rooms:M.rooms.filter(r=>r.held!=null).map(r=>({id:r.id,held:r.held,need:r.c.need,have:r.c.have,ua:r.c.ua,mean:r.c.mean,water:meanOf(${s},!!r.c.radiant),atHeld:planEmit(r.c,r.held),lo:planEmit(r.c,r.held-V.held_tolerance_f)-r.c.ua*(r.held-V.held_tolerance_f-${To}),hi:planEmit(r.c,r.held+V.held_tolerance_f)-r.c.ua*(r.held+V.held_tolerance_f-${To})}))}})())`);
 assert.equal(M.phase,phase,h+': Plan checks the selected house');
 for(const r of M.rooms){checked++;const at=`${h} ${s} ${r.id}`;
  assert.equal(r.mean,r.water,at+': mean water from the supply set in supplies()');
  assert.equal(r.held===Tin,r.have>=r.need,at+': holds the indoor temperature exactly when its emitters cover the load there');
  if(r.held<Tin){assert.ok(Math.abs(r.atHeld-r.ua*(r.held-To))<=1e-3*r.ua*(Tin-To),at+': output at the held temperature equals UA × (held − outdoor)');
   assert.ok(r.lo>=0&&r.hi<=0,at+': the balance changes sign within the tolerance of the held temperature')}
  else assert.ok(r.atHeld>=r.ua*(Tin-To),at+': covered at the indoor temperature')}}
assert.ok(checked>40,'held temperature checked for '+checked+' room-cases');
console.log(`PASS: held temperature back-substituted (${checked} room-cases, both houses); it is the indoor temperature exactly when the emitters cover the load`);

// ---- the worked example: living-room radiator 3 moved to the TV room, the renovation house, 160° radiators ----
reset(SIZES+MOVE+RENO);
assert.equal(evalCode('curHouse().phase'),'renovated');
const ex=J(`(()=>{const M=planModel(),g=id=>M.rooms.find(r=>r.id===id);return {living:{shown:g('living').shown,need:g('living').need,load:g('living').c.need,have:g('living').c.have,state:g('living').state},tv:{shown:g('tv').shown,state:g('tv').state,load:g('tv').c.need,have:g('tv').c.have},entry:{state:g('entry').state,load:g('entry').c.need},sup:supplies().radiators}})()`);
assert.equal(ex.sup,160);assert.equal(ex.sup,lib.default_supply_f.radiators,'160° is the configured default');
assert.equal(ex.living.state,'short');assert.equal(ex.living.shown,65,'the living room holds 65°');assert.equal(ex.living.need,166,'and needs 166° water');
assert.ok(Math.abs(ex.living.load-8550)<5&&Math.abs(ex.living.have-7823)<5,'8,550 Btu/h load against 7,823 Btu/h at 160°');
assert.equal(ex.tv.state,'holds');assert.equal(ex.tv.shown,68,'the TV room holds 68°');assert.ok(Math.abs(ex.tv.load-2976)<5&&Math.abs(ex.tv.have-4631)<5);
assert.equal(ex.entry.state,'none','the entry has no heat');
assert.ok(main().includes('<h1>Coldest day <small>'+To+'° outside</small></h1>'),'one heading: Coldest day 0° outside');
evalCode(`roomSel='living';render()`);
const opts=J(`{phase:lastPlanOpts.p,dashed:lastPlanOpts.o.dashed,sel:lastPlanOpts.o.selectedId,tiles:lastPlanOpts.tiles}`);
assert.equal(opts.phase,'renovated');assert.equal(opts.dashed,true,'the plan frame is dashed');assert.equal(opts.sel,'living');
// One tile as Plan asked FloorPlan for it in the last render: [fill, value, mark, label, outline].
const tl=id=>{const t=J(`lastPlanOpts.tiles[${JSON.stringify(id)}]`);return [t.fill,t.value,t.mark??null,t.label,t.outline??null]};
assert.deepEqual(tl('living'),['below1','65°','−3°','',null],'living room: 65° and −3°, cool tint, no label');
assert.deepEqual(tl('entry'),['none','',null,'No heat','cool'],'the entry reads No heat, outlined cool');
assert.deepEqual(Object.keys(opts.tiles).filter(id=>opts.tiles[id].outline),['entry'],'only No-heat tiles carry an outline');
assert.match(page(),/<clipPath id="fp-k-renovated-entry">.*?<path class="fp-ring fp-ring-cool" clip-path="url\(#fp-k-renovated-entry\)"/,'and FloorPlan outlines it in the cool colour');
for(const id of ['tv','laundry','primary_bed'])assert.deepEqual(tl(id),['none','68°',null,'',null],id+' covered, neutral');
for(const id of ['dining','rear','left_bed','right_bed'])assert.deepEqual(tl(id),['none','',null,'',null],id+': no sizes, so the name only');
const D=drawn();
assert.deepEqual(D['Living room'],{value:'65°',mark:'−3°',sub:null},'drawn: 65° −3°, no Short');assert.deepEqual(D['Entry'],{value:null,mark:null,sub:'No heat'});assert.deepEqual(D['TV room'],{value:'68°',mark:null,sub:null});
for(const n of ['Dining room','Rear room','Left bedroom','Right bedroom'])assert.deepEqual(D[n],{value:null,mark:null,sub:null},n+' drawn with its name only');
assert.equal(J(`planCard(planModel().rooms.find(r=>r.id==='dining'))`),'<b>Dining room</b>','hover card of a room with no sizes: its name');
assert.equal(J(`planCard(planModel().rooms.find(r=>r.id==='living'))`),'<b>Living room</b><span>Holds <em class="short">65°</em></span><span>Needs 166° water</span>');
assert.ok(/<span>Holds<\/span><b class="short">65°<\/b>[\s\S]*<span>Needs<\/span><b>166°<\/b><small>water<\/small>/.test(panel()),'panel: holds 65°, needs 166° water');
assert.ok(panel().includes('<span>3-column 26″ × 10</span>')&&panel().includes('<span>3-column 26″ × 8</span>')&&panel().includes('Old rule'),'radiator rows with sizes and the old rule');
assert.ok(!panel().includes('2-column 32″ × 12'),'radiator 3 has left the living room');
assert.ok(/To cover it[\s\S]*\+7 ft² EDR[\s\S]*≈ 3-column 26″ × 2/.test(panel()),'what covers the living room');
evalCode(`lib().design.default_supply_f.radiators=170;houseSupply=null;render()`);assert.equal(evalCode('supplies().radiators'),170);assert.deepEqual(tl('living'),['none','68°',null,'',null],'a 170° default from config covers the living room');
console.log('PASS: worked example: renovation house at 160°, living room holds 65° (−3°), TV room 68°, entry No heat outlined cool, rooms without sizes show their name only');

// ---- moved radiators are dashed; the frame is dashed; No heat is outlined in the cool colour, not red ----
reset(SIZES+MOVE+RENO);
const rads=room=>(page().match(/<rect class="fp-rad[^"]*"[^>]*>/g)||[]).filter(r=>r.includes('data-room="'+room+'"'));
assert.equal(rads('tv').length,1);assert.ok(rads('tv')[0].includes('fp-moved'),'the moved radiator is marked on the plan');assert.equal(rads('living').length,2);
{const fp=readFileSync('dist/views/home.css','utf8');assert.ok(/\.fp-rad\.fp-moved\s*\{[^}]*stroke-dasharray/.test(fp),'FloorPlan draws moved radiators dashed');assert.ok(/\.fp-frame\s*\{[^}]*stroke-dasharray/.test(fp),'FloorPlan draws the frame dashed');assert.ok(page().includes('class="fp-frame"'),'Plan asks for the dashed frame')}
assert.ok(/--plan-noheat: var\(--cool-strong\)/.test(css)&&/--plan-short: var\(--cool-strong\)/.test(css),'No heat and short rooms use the cool blue, never the fault red');
evalCode(`roomSel='tv';render()`);assert.ok(panel().includes('<small class="plan-whatif">Living room · What-if</small>')&&panel().includes('data-action="plan-unmove" data-key="emit_living#r3"'),'the TV room panel tags the moved radiator What-if');
evalCode(`VIEWS.plan.actions['plan-unmove'](null,null,{dataset:{key:'emit_living#r3'}})`);assert.deepEqual(J('renoMoves'),{},'Return clears the move');
evalCode(`setMove('emit_living#r3','tv');houseId='niagara';roomSel=null;render()`);assert.ok(!page().includes('fp-moved'),'moves belong to the renovation house only');assert.equal(rads('living').length,3);assert.ok(!rads('tv').length);
console.log('PASS: moved radiators and the frame are dashed, No heat is outlined in the cool colour, moves are labelled What-if and stay in the renovation house');

// ---- route: #plan/<room id>, round trip; selection is shared with Home; a planned house opens on Plan ----
reset(SIZES+RENO);
evalCode(`VIEWS.plan.route('living');render()`);assert.deepEqual(J('[roomSel,routeRest]'),['living','living']);assert.ok(panel().includes('<h2>Living room</h2>'));
evalCode(`planSelect('tv')`);assert.deepEqual(J('[roomSel,routeRest]'),['tv','tv']);
evalCode(`planSelect(null)`);assert.deepEqual(J('[roomSel,routeRest]'),[null,'']);
evalCode(`VIEWS.plan.route('sunroom');render()`);assert.equal(evalCode('routeRest'),'','a room the house lacks stays out of the address');assert.ok(panel().includes('<h2>House</h2>'));
evalCode(`houseId='niagara';render()`);assert.equal(evalCode('routeRest'),'sunroom','today\'s house has a sunroom');assert.ok(panel().includes('<h2>Sunroom</h2>'));
evalCode(`roomSel='living';page='home';render();page='plan';VIEWS.plan.route('');render()`);assert.deepEqual(J('[roomSel,routeRest]'),['living','living'],'switching pages keeps the selection');
evalCode(`VIEWS.plan.keydown({key:'Escape',target:{closest(){return null},matches(){return false}},preventDefault(){}})`);assert.deepEqual(J('[roomSel,routeRest]'),[null,''],'Escape returns to the house');
evalCode(`houseId='niagara-renovation';page='home';routeRest='';render()`);assert.equal(evalCode('page'),'plan','a planned house has no Home: it opens on Plan');
assert.deepEqual([...root.innerHTML.match(/<aside class="sidebar">[\s\S]*?<\/aside>/)[0].matchAll(/data-nav="([^"]+)"/g)].map(m=>m[1]),['plan','analytics','settings'],'its pages: Plan, Analytics, Settings');
console.log('PASS: route round trip #plan/living, shared selection with Home, Escape; a planned house opens on Plan');

// ---- the other tunables: bisection steps and tolerance, the stronger tint, the section size To cover it suggests ----
reset(SIZES+MOVE+RENO);
const heldWith=(steps,tol)=>J(`(lib().design.view.held_steps=${steps},lib().design.view.held_tolerance_f=${tol},planModel().rooms.find(r=>r.id==='living').held)`);
const exact=heldWith(200,1e-9),coarse=heldWith(1,1e-9),tolerant=heldWith(40,4);
assert.equal(coarse,To+(Tin-To)*3/4,'one bisection step leaves the upper quarter');assert.ok(Math.abs(tolerant-exact)<=2&&Math.abs(tolerant-exact)>1e-3,'a 4° tolerance stops early, within 2°');assert.ok(Math.abs(heldWith(40,0.01)-exact)<=0.005);
evalCode(`lib().design.view.held_steps=1;render()`);assert.equal(drawn()['Living room'].value,Math.round(coarse)+'°','held_steps changes the number on the plan');
evalCode(`lib().design.view.held_steps=40;lib().design.view.held_tolerance_f=0.01`);
const fill=()=>J(`(render(),lastPlanOpts.tiles.living.fill)`);assert.equal(fill(),'below1');evalCode(`lib().design.view.short_strong_f=2`);assert.equal(fill(),'below2','2.9° short with a 2° threshold takes the stronger tint');evalCode(`lib().design.view.short_strong_f=3`);
evalCode(`roomSel='entry';render()`);assert.ok(/To cover it[\s\S]*\+9 ft² EDR[\s\S]*≈ 3-column 26″ × 3/.test(panel()),'975 Btu/h at 160° is 8.4 ft² EDR: three 3.75 ft² sections');
evalCode(`lib().design.view.cover_with={type:'cast_iron_column',count:'2',height_in:'32'};render()`);assert.ok(panel().includes('≈ 2-column 32″ × 3'));
console.log('PASS: held_steps, held_tolerance_f, short_strong_f and cover_with change what the page shows');

// ---- the panel: design load and its parts, assumptions, editing through the existing flow, moves ----
reset(SIZES+MOVE+RENO+`roomSel='left_bed'`);
assert.ok(/<span>Holds<\/span><b class="unrated">–<\/b><\/div><div><span>Needs<\/span><b>–<\/b><\/div>/.test(panel()),'a room with no sizes: Holds – and Needs –');
const sizeRows=[...panel().matchAll(/<div class="plan-emit"><div class="plan-emit-head">[\s\S]*?<\/div><div class="row "><span>([^<]*)<\/span><b>([^<]*)<\/b><\/div><\/div>/g)].map(m=>[m[1],m[2]]);
assert.equal(sizeRows.length,J(`asset('emit_bed2').meta.plan.units.length`));for(const r of sizeRows)assert.deepEqual(r,['–','–'],'radiator with no size: – and –');
const parts=J(`(()=>{const c=planModel().rooms.find(r=>r.id==='left_bed').c,d=designDelta();return {need:c.need,parts:[c.load.walls*d,c.load.air*d,c.load.ceiling*d]}})()`);
assert.ok(Math.abs(parts.parts.reduce((a,b)=>a+b,0)-parts.need)<1e-6,'the parts add up to the design load');
for(const t of ['Walls and windows','Air leakage','Ceiling','Modelled','Edit sizes','<a class="plan-chip" href="#analytics">0.35 ACH</a>','<a class="plan-chip" href="#analytics">R-30 ceiling</a>'])assert.ok(panel().includes(t),'room panel shows '+t);
evalCode(`startEmitterDraft('left_bed')`);assert.ok(panel().includes('data-unit="0" data-field="type"')&&panel().includes('Save sizes')&&panel().includes('Discard'),'sizes edit in the panel');
evalCode(`emitterDraft.units[0].rating={type:'cast_iron_column',count:3,height_in:26,sections:4};render()`);assert.equal(J(`planModel().rooms.find(r=>r.id==='left_bed').state`),'short','the draft feeds the check as it is typed');
await evalCode(`saveEmitterDraft()`);assert.equal(evalCode('emitterDraft'),null);assert.equal(evalCode(`asset('emit_bed2').meta.plan.units[0].rating.sections`),4,'Save sizes applies through the existing PATCH flow');
assert.ok(/<span>Holds<\/span><b class="short">\d+°<\/b>/.test(panel())&&panel().includes('<span>3-column 26″ × 4</span>'),'once sized, the room shows what it holds and its size');
evalCode(`roomSel='entry';render()`);assert.ok(panel().includes('Move a radiator here')&&panel().includes('data-plan-move-here="entry"'));
VIEWS_change(`{dataset:{planMoveHere:'entry'},value:'emit_bed1#r1'}`);assert.equal(evalCode(`renoMoves['emit_bed1#r1']`),'entry','the spare front-bedroom radiator moves to the entry');assert.notEqual(J(`planModel().rooms.find(r=>r.id==='entry').state`),'none');
VIEWS_change(`{dataset:{planMoveHere:'living'},value:'emit_living#r3'}`);assert.equal(evalCode(`renoMoves['emit_living#r3']`),undefined,'moving a radiator back to its own room clears the move');
evalCode(`houseId='niagara';roomSel='living';render()`);assert.ok(!panel().includes('Move a radiator here'),'moves only in the renovation house');
evalCode(`setMove('emit_bed1#r1','');setMove('emit_living#r3','tv');roomSel=null;houseId='niagara-renovation';render()`);assert.ok(panel().includes('<h2>House</h2>')&&panel().includes('data-move="emit_bed1#r1"')&&panel().includes('Reset moves'),'renovation house panel: spare radiators and Reset moves');
evalCode(`houseId='niagara';render()`);{const heated=J('planModel().heated.map(r=>({name:roomName(r.room),need:r.c.need}))').filter(r=>r.need>0).sort((a,b)=>b.need-a.need),btu=v=>evalCode(`planBtu(${v})`);
 assert.deepEqual(visible(panel()),['House','Rooms',btu(heated.reduce((s,r)=>s+r.need,0)),'Btu/h',...heated.flatMap(r=>[r.name,btu(r.need)])],"today's house panel: the rooms' design load, largest first, and nothing else")}
function VIEWS_change(target){evalCode(`VIEWS.plan.change({target:${target}})`)}
console.log('PASS: room panel: – for rooms with no sizes, load parts, assumptions linking to #analytics, size editing and saving through the existing flow, What-if moves in the renovation house');

// ---- data modes: honest states; the design check never uses the simulated learner ----
for(const m of ['demo','snapshot','local'])for(const [h,phase] of Object.entries(HOUSES)){reset(`mode='${m}';houseFor=mode;houseData={...houseSnaps,rooms:mode==='demo'?houseSnaps.rooms:null};houseId='${h}';roomSel='living'`);
 assert.ok(main().includes('Coldest day'),m+' '+h);assert.equal(J('lastPlanOpts.p'),phase);assert.deepEqual([...new Set(J(`planModel().rooms.map(r=>r.c.source)`))],['modelled'],m+' '+h+': modelled loads only');assert.ok(panel().includes('Modelled'),m+' '+h)}
reset(`houseData=null;houseFor=null;houseLoading=true`);assert.ok(root.innerHTML.includes('<span class="plan-loading">Loading</span>'),'Loading');
reset(`houseData=null;houseFor=mode;houseError='HTTP 500'`);assert.ok(root.innerHTML.includes('<span class="plan-loading">House model unavailable</span>'),'House model unavailable');
reset(`mode='local';houseData={house:null,envelope:null,solar:null,rooms:null};houseFor='local'`);assert.ok(root.innerHTML.includes('<span class="plan-loading">House model unavailable</span>'),'No house snapshot');
console.log('PASS: every data mode renders for both houses; loading, error and missing-snapshot states are labels; the simulated learner never sizes the house');

// ---- what the page no longer has: strip, supply controls, Lowest, Use, status row, scenario control, schedule, Envelope tab ----
assert.deepEqual(J(`Object.keys(VIEWS.plan.actions).sort()`),['plan-close','plan-unmove'],'Plan\'s only actions: close the panel, return a moved radiator');
assert.deepEqual(J(`['planScenario','planTab','planStep','planDragEnd','planFocusLine','planX','planSnap','planUseValue','planTicks','planStatus','planStrip','planSchedule','planEnvStage','planEnvPanel','planSurfacePanel','planDragStart','planLanes'].filter(n=>eval('typeof '+n)!=='undefined')`),[],'the scenario, tab, strip, status, schedule, Use and Envelope code is gone');
assert.equal(evalCode(`VIEWS.plan.keydown({key:'ArrowRight',target:{closest(s){return s==='[data-plan-line]'?{dataset:{planLine:'radiators'}}:null},matches(){return false}},preventDefault(){}})`),false,'no keyboard handling for a strip line');
for(const sel of ['.plan-strip','.plan-stat','.plan-status','.plan-dot','.plan-circuit','.plan-supply','.plan-lowest','.plan-nudge','.plan-use','.plan-schedule','.plan-env','.plan-line'])assert.ok(!css.includes(sel),'plan.css has no '+sel);
const GONE=['plan-strip','data-plan-line','plan-dot','plan-stat','plan-status','plan-use','plan-nudge','plan-lowest','plan-supply','data-supply','plan-circuit','plan-scenario','plan-tab','plan-schedule','plan-badge','plan-env','house-phase','<table','data-house-unknown','houseCanvas'];
const GONE_TEXT=['No size','Short','Lowest','Use','Rooms holding','Planning','Today','After renovation','Schedule','Radiator schedule','Envelope','Supply'];
let swept=0;
for(const h of Object.keys(HOUSES))for(const sel of [null,'living','entry','tv','dining','left_bed','sunroom']){reset(SIZES+MOVE+`houseId='${h}';roomSel=${JSON.stringify(sel)}`);swept++;
 for(const k of GONE)assert.ok(!page().includes(k),`${h}/${sel}: no ${k}`);const texts=visible(page()).concat(visible(J(`planModel().rooms.map(planCard).join('')`)));
 for(const t of GONE_TEXT)assert.ok(!texts.includes(t)&&!(t.includes(' ')&&texts.some(x=>x.includes(t))),`${h}/${sel}: no "${t}" on the page`);
 assert.ok(!texts.some(t=>/No size/.test(t)),`${h}/${sel}: no "No size" anywhere`);
 assert.deepEqual(J(`Object.values(lastPlanOpts.tiles).map(t=>t.label).filter(Boolean)`).filter(l=>l!=='No heat'),[],`${h}/${sel}: No heat is the only label on the plan`)}
console.log(`PASS: in ${swept} states, no strip, supply control, Lowest, Use, status row, scenario control, schedule, Envelope tab, "No size" or "Short" label`);

// ---- no sentences, no percentages, Btu/h only in the panel ----
const sentence=t=>t.split(/·|\n/).some(seg=>(seg.match(/[A-Za-z]{2,}/g)||[]).length>=5||/[a-z]{2,}[.!?](\s|$)/.test(seg));
let states=0;
for(const h of Object.keys(HOUSES))for(const sel of [null,'living','entry','tv','laundry','primary_bed','left_bed','sunroom','front_bed'])for(const ed of [false,true]){
 reset(SIZES+MOVE+`houseId='${h}';roomSel=${JSON.stringify(sel)}`);if(ed&&sel){evalCode(`startEmitterDraft(${JSON.stringify(sel)})`);evalCode('render()')}
 const texts=visible(page()).concat(visible(J(`planModel().rooms.map(planCard).join('')`)),J(`planModel().rooms.map(planTitle)`));states++;assert.ok(texts.length>20&&texts.includes('Coldest day'),`${h}/${sel}: page text found`);
 for(const t of texts){assert.ok(!t.includes('%'),`${h}/${sel}: no percentages: ${t}`);assert.ok(!sentence(t),`${h}/${sel}: no sentences: ${t}`)}
 assert.ok(!visible(main()).some(t=>t.includes('Btu/h')),`${h}/${sel}: Btu/h only in the panel`)}
assert.ok(sentence('Enter the size of each radiator below.')&&sentence('Radiators whose valve is proven open')&&!sentence('Living room · radiator 1 · no size yet'),'the sentence test itself');
console.log(`PASS: no sentences and no percentages in ${states} Plan states, hover cards and room titles included; Btu/h stays in the side panel`);

// ---- the waiting states carry no "Planning" badge either ----
for(const extra of [`houseData=null;houseFor=null;houseLoading=true`,`houseData=null;houseFor=mode;houseError='HTTP 500'`,`mode='local';houseData={house:null,envelope:null,solar:null,rooms:null};houseFor='local'`]){
 reset(extra);const texts=visible(root.innerHTML.match(/<div class="content page-plan">([\s\S]*?)<\/main>/)[1]);assert.ok(texts.length>0);
 for(const t of texts){assert.ok(!/Planning/.test(t),'waiting state: no "Planning": '+extra);assert.ok(!sentence(t)&&!t.includes('%'),t)}}
console.log('PASS: loading, error and missing-snapshot states: a label only, no "Planning" badge');
