// Plan mode (dist/views/plan.js): the design-day page. Each number is checked against what it must satisfy: the held
// temperature against the room's heat balance, each strip dot against the supply that just covers its room, the doc's
// worked sunroom example, the status counts, the schedule, the route, every [design.view] tunable, every data mode,
// and the rule that the page holds no sentences and no percentages.
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {loadApp} from './ui-harness.mjs';
const {root,evalCode,simulate}=loadApp();simulate();
const J=s=>JSON.parse(evalCode('JSON.stringify('+s+')'));
const css=readFileSync('dist/views/plan.css','utf8');
// The worked example's living-room sizes (docs/design-reasoning.md): 3-column 26″ × 10 and × 8, 2-column 32″ × 12.
const SIZES=`asset('emit_living').meta.plan.units.forEach((u,i)=>u.rating=[{type:'cast_iron_column',count:3,height_in:26,sections:10},{type:'cast_iron_column',count:3,height_in:26,sections:8},{type:'cast_iron_column',count:2,height_in:32,sections:12}][i]);`;
const reset=(extra='')=>evalCode(`mode='demo';model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();houseData={...houseSnaps};houseFor=mode;houseLoading=false;houseError=null;houseChoice={...houseSnaps.envelope.data.base};
 houseSupply=null;renoMoves={};emitterDraft=null;placing=false;roomSel=null;selected=null;planTab='plan';planScenario='today';planStep={};page='plan';
 houseData.house=structuredClone(houseSnaps.house);${extra};render()`);
const page=()=>root.innerHTML.match(/<section class="plan-mode[\s\S]*<\/aside><\/section>/)?.[0]||'';
const main=()=>page().match(/<div class="plan-main">([\s\S]*)<aside class="plan-panel"/)?.[1]||'';
const panel=()=>page().match(/<aside class="plan-panel"[^>]*>([\s\S]*)<\/aside>/)?.[1]||'';
const visible=h=>{h=h.replace(/<style>[\s\S]*?<\/style>/g,'');const out=[...h.matchAll(/>([^<]+)</g)].map(m=>m[1]).concat([...h.matchAll(/\stitle="([^"]*)"/g)].map(m=>m[1]));
 return out.map(t=>t.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').trim()).filter(Boolean)};
const design=J('hEnv().design'),Tin=design.indoor_f,To=design.outdoor_f;

// ---- tunables: every [design.view] setting reaches the page from the house snapshot ----
reset();const V=J('planView()'),lib=J('lib().design');
for(const k of ['supply_step_f','strip_tick_f','held_steps','held_tolerance_f','short_strong_f'])assert.ok(V[k]>0,k);
assert.deepEqual(Object.keys(V.cover_with).sort(),['count','height_in','type']);assert.equal(lib.supply_range_f.length,2);
console.log('PASS: Plan tunables come from [design.view] in rooms_plan.toml through the house snapshot');

// ---- the held temperature: back-substituted into the heat balance, in both scenarios and across the supply range ----
reset(SIZES+`setMove('emit_living#r3','tv')`);
let checked=0;
for(const sc of ['today','renovation'])for(const s of [lib.supply_range_f[0],120,140,160,175,lib.supply_range_f[1]]){
 const rs=J(`(planScenario='${sc}',houseSupply={radiators:${s},radiant:${s}},planModel().rooms.filter(r=>r.held!=null).map(r=>({id:r.id,held:r.held,need:r.c.need,have:r.c.have,ua:r.c.ua,atHeld:planEmit(r.c,r.held),lo:planEmit(r.c,r.held-planView().held_tolerance_f)-r.c.ua*(r.held-planView().held_tolerance_f-${To}),hi:planEmit(r.c,r.held+planView().held_tolerance_f)-r.c.ua*(r.held+planView().held_tolerance_f-${To})})))`);
 for(const r of rs){checked++;
  assert.equal(r.held===Tin,r.have>=r.need,`${sc} ${s} ${r.id}: holds the indoor temperature exactly when its emitters cover the load there`);
  if(r.held<Tin){assert.ok(Math.abs(r.atHeld-r.ua*(r.held-To))<=1e-3*r.ua*(Tin-To),`${sc} ${s} ${r.id}: output at the held temperature equals UA × (held − outdoor)`);
   assert.ok(r.lo>=0&&r.hi<=0,`${sc} ${s} ${r.id}: the balance changes sign within the tolerance of the held temperature`)}
  else assert.ok(r.atHeld>=r.ua*(Tin-To),`${sc} ${s} ${r.id}: covered at the indoor temperature`)}}
assert.ok(checked>40,'held temperature checked for '+checked+' room-cases');
console.log(`PASS: held temperature back-substituted (${checked} room-cases); it is the indoor temperature exactly when the emitters cover the load`);

// ---- the strip: each dot sits where its room is just covered ----
reset(SIZES+`setMove('emit_living#r3','tv');planScenario='renovation'`);
const dots=J(`planModel().rooms.filter(r=>r.need!=null&&r.need!==Infinity).map(r=>({id:r.id,k:r.c.circuit,min:r.c.minSupply,need:r.c.need}))`);
assert.deepEqual(dots.map(d=>d.id).sort(),['bath1','bath2','laundry','living','primary_bath','primary_bed','tv','wic'],'a dot for every room with sizes');
for(const d of dots){const give=J(`(()=>{const c=planModel().rooms.find(r=>r.id==='${d.id}').c,T=hEnv().design.indoor_f,m=meanOf(${d.min},!!c.radiant);return c.radiant?radiantFlux(c.radiant.p,m,T)*c.area*c.radiant.p.coverage:c.rads.reduce((a,x)=>a+radiatorOutput(x.unit.rating,m,T),0)})()`);
 assert.ok(Math.abs(give-d.need)<=1e-3*d.need,d.id+': output at the dot\'s supply meets the load');
 const [lo,hi]=lib.supply_range_f,up=Math.min(hi,Math.ceil(d.min)),down=Math.floor(d.min)-1;
 assert.equal(J(`(houseSupply={radiators:160,radiant:120,'${d.k}':${up}},planModel().rooms.find(r=>r.id==='${d.id}').state)`),'holds',d.id+' holds just right of its dot');
 if(down>=lo)assert.equal(J(`(houseSupply={radiators:160,radiant:120,'${d.k}':${down}},planModel().rooms.find(r=>r.id==='${d.id}').state)`),'short',d.id+' is short just left of its dot')}
evalCode('houseSupply=null;render()');
for(const d of dots){const m=main().match(new RegExp('<button class="([^"]*plan-dot[^"]*)" style="left:([\\d.]+)%" data-plan-room="'+d.id+'"'));assert.ok(m,d.id+' dot drawn');
 assert.ok(Math.abs(+m[2]-J(`planX(${d.min})`))<0.01,d.id+' dot at its supply');assert.equal(m[1].includes('short'),d.min>J(`supplies()['${d.k}']`),d.id+': short exactly when right of the line')}
console.log('PASS: every strip dot sits at the supply where its room is just covered; dots right of the line are the short rooms');

// ---- the worked example: living-room radiator 3 moved to the TV room, after the renovation, at 160° ----
const ex=J(`(()=>{const M=planModel(),g=id=>M.rooms.find(r=>r.id===id);return {living:{shown:g('living').shown,need:g('living').need,load:g('living').c.need,have:g('living').c.have,state:g('living').state},tv:{shown:g('tv').shown,state:g('tv').state,load:g('tv').c.need,have:g('tv').c.have},entry:{state:g('entry').state,load:g('entry').c.need},sup:supplies().radiators}})()`);
assert.equal(ex.sup,160);assert.equal(ex.living.state,'short');assert.equal(ex.living.shown,65,'the living room holds about 65°');assert.equal(ex.living.need,166,'and needs 166° water');
assert.ok(Math.abs(ex.living.load-8550)<5&&Math.abs(ex.living.have-7823)<5,'8,550 Btu/h load against 7,823 Btu/h at 160°');
assert.equal(ex.tv.state,'holds');assert.equal(ex.tv.shown,68);assert.ok(Math.abs(ex.tv.load-2976)<5&&Math.abs(ex.tv.have-4631)<5);
assert.equal(ex.entry.state,'none','the entry has no heat');
let opts;evalCode(`roomSel='living';{const f=FloorPlan.svg;FloorPlan.svg=(p,o)=>{lastPlanOpts={p,o,tiles:Object.fromEntries(FloorPlan.rooms(p).map(r=>[r.id,o.tile(r)]))};return f(p,o)}};var lastPlanOpts;render()`);
opts=J(`{phase:lastPlanOpts.p,dashed:lastPlanOpts.o.dashed,sel:lastPlanOpts.o.selectedId,tiles:lastPlanOpts.tiles}`);
assert.equal(opts.phase,'renovated');assert.equal(opts.dashed,true,'the plan frame is dashed');assert.equal(opts.sel,'living');
assert.deepEqual([opts.tiles.living.fill,opts.tiles.living.value,opts.tiles.living.label],['below1','65°','Short'],'one cool tile: living room, 65°');
assert.deepEqual([opts.tiles.entry.fill,opts.tiles.entry.value,opts.tiles.entry.label,opts.tiles.entry.outline],['none','','No heat','cool'],'the entry reads No heat, outlined cool');
assert.deepEqual(Object.keys(opts.tiles).filter(id=>opts.tiles[id].outline),['entry'],'only No-heat tiles carry an outline');
assert.match(page(),/<clipPath id="fp-k-renovated-entry">.*?<path class="fp-ring fp-ring-cool" clip-path="url\(#fp-k-renovated-entry\)"/,'and FloorPlan outlines it in the cool colour');
for(const id of ['tv','laundry','primary_bed'])assert.deepEqual([opts.tiles[id].fill,opts.tiles[id].value],['none','68°'],id+' covered, neutral');
for(const id of ['dining','rear','left_bed','right_bed'])assert.deepEqual([opts.tiles[id].fill,opts.tiles[id].value,opts.tiles[id].label],['none','','No size'],id+' quiet');
const living=main().match(/<button class="([^"]*)" style="left:([\d.]+)%" data-plan-room="living"/),line=main().match(/data-plan-line="radiators"[^>]*style="left:([\d.]+)%"/);
assert.ok(living[1].includes('short')&&living[1].includes('setter'),'the living-room dot is short and sets the supply');assert.ok(+living[2]>+line[1],'just right of the 160° line');
assert.ok(main().includes('plan-dot-label short setter" style="left:'+living[2]+'%">Living room</span>'),'labelled with its name');
const lowest=k=>main().match(new RegExp('<div class="plan-circuit" data-circuit="'+k+'">[\\s\\S]*?<input[^>]*value="(\\d+)"[\\s\\S]*?<span>Lowest</span><div><b>([^<]*)</b>(?:<button class="plan-room-link" data-plan-room="([^"]*)">([^<]*)</button>)?')).slice(1);
assert.deepEqual(lowest('radiators'),['160','166°','living','Living room'],'scenario bar: Radiators 160° · Lowest 166° Living room');
assert.deepEqual(lowest('radiant'),['120','110°','bath1','First-floor bath'],'Floors 120° · Lowest 110° First-floor bath');
assert.equal((main().match(/data-action="plan-use"/g)||[]).length,1,'one Use for both circuits');
assert.ok(/<b class="short">65°<\/b>[\s\S]*<b>166°<\/b><small>water<\/small>/.test(panel()),'panel header: holds 65°, needs 166° water');
assert.ok(panel().includes('3-column 26″ × 10')&&panel().includes('Old rule'),'radiator rows with sizes and the old rule');
assert.ok(/To cover it[\s\S]*\+7 ft² EDR[\s\S]*≈ 3-column 26″ × 2/.test(panel()),'what covers the living room');
console.log('PASS: worked example: living room holds 65° and needs 166° water, TV room covered, entry No heat outlined cool, living-room dot just right of the 160° line; each circuit\'s lowest that works beside its supply');

// ---- moved radiators are dashed; the frame is dashed; No heat is outlined, not red ----
const movedRad=page().match(/<rect class="([^"]*)"[^>]*data-room="tv"/);assert.ok(movedRad&&movedRad[1].includes('moved'),'the moved radiator is marked on the plan');
{const fp=readFileSync('dist/views/home.css','utf8');assert.ok(/\.fp-rad\.fp-moved\{[^}]*stroke-dasharray/.test(fp),'FloorPlan draws moved radiators dashed');assert.ok(/\.fp-frame\{[^}]*stroke-dasharray/.test(fp),'FloorPlan draws the frame dashed');assert.ok(page().includes('class="fp-frame"'),'Plan asks for the dashed frame')}
assert.ok(/--plan-noheat:#2c6bb0/.test(css)&&/--plan-short:#2c6bb0/.test(css),'No heat and Short use the cool blue, never the fault red');
assert.ok(/What-if/.test(J(`(planTab='schedule',render(),document.querySelector('#app').innerHTML)`).match(/data-plan-room="tv"[\s\S]*?<\/tr>/)[0]),'the schedule tags the moved radiator What-if');
console.log('PASS: moved radiators and the frame are dashed, No heat is outlined in the cool colour, moves are labelled What-if');

// ---- status readout: counts, names on hover, click steps through them ----
evalCode(`planTab='plan';roomSel=null;render()`);
const stat=k=>main().match(new RegExp('<button class="plan-stat '+k+'[^"]*"[^>]*><span>[^<]*</span><b>([^<]*)</b>(?:<span class="plan-stat-names"[^>]*>(.*?)</span>)?'));
const names=k=>[...(stat(k)[2]||'').matchAll(/<i>([^<]*)<\/i>/g)].map(m=>m[1]);
assert.equal(stat('holds')[1],'7 / 13');assert.equal(stat('short')[1],'1');assert.equal(stat('none')[1],'1');assert.equal(stat('unrated')[1],'4','the doc\'s example: 7 / 13 · Short 1 · No heat 1 · No size 4');
assert.ok(main().includes('Rooms holding 68°'));assert.deepEqual(names('short'),['Living room']);assert.deepEqual(names('none'),['Entry']);assert.deepEqual(names('unrated'),['Dining room','Rear room','Left bedroom','Right bedroom']);
const steps=[];for(let i=0;i<5;i++){evalCode(`VIEWS.plan.actions['plan-step']('unrated')`);steps.push(evalCode('roomSel'))}
assert.deepEqual(steps,['dining','rear','left_bed','right_bed','dining'],'clicking No size steps through those rooms');
assert.ok(/<button class="plan-stat short[^>]*data-action="plan-step:short"/.test(main()));
console.log('PASS: status readout counts, names per count, click steps through the rooms');

// ---- radiator schedule ----
evalCode(`planTab='schedule';roomSel=null;render()`);
const rows=[...main().matchAll(/<tr class="clickable[^"]*"[^>]*data-plan-room="([^"]+)"><td>([^<]*)<\/td><td[^>]*>(.*?)<\/td><td[^>]*>(.*?)<\/td><td[^>]*>(.*?)<\/td><td[^>]*>(.*?)<\/td><td[^>]*>(.*?)<\/td><\/tr>/g)].map(m=>m.slice(1));
const expected=J(`planModel().rooms.filter(r=>r.state!=='unheated').reduce((a,r)=>a+(r.c.radiant?1:Math.max(1,r.c.rads.length)),0)`);
assert.equal(rows.length,expected,'one row per radiator or floor, and one for a room with none');
const lv=rows.filter(r=>r[0]==='living');assert.equal(lv.length,2);assert.equal(lv[0][1],'Living room');assert.equal(lv[1][1],'','room named once');
assert.equal(lv[0][3],'3-column 26″ × 10');assert.equal(lv[0][4],'37.5');assert.equal(lv[0][5],J(`planBtu(planModel().rooms.find(r=>r.id==='living').c.outs[0])`));assert.equal(lv[0][6],'<span class="short">65°</span>');
assert.ok(rows.find(r=>r[0]==='entry')[6].includes('No heat'));assert.ok(rows.find(r=>r[0]==='laundry')[2].includes('Warmboard'));
for(const h of ['Room','Radiator','Size','EDR, ft²','Output, Btu/h','Holds'])assert.ok(main().includes('<th>'+h+'</th>'),h);
console.log('PASS: radiator schedule rows: room, radiator, size, EDR, output at the chosen supply, room holds');

// ---- route: #plan/<today|renovation>/<room>, round trip; selection is shared with Home ----
reset(SIZES);evalCode(`VIEWS.plan.route('renovation/living');render()`);
assert.deepEqual(J('[planScenario,roomSel,routeRest]'),['renovation','living','renovation/living']);
evalCode(`planSelect('tv')`);assert.equal(evalCode('routeRest'),'renovation/tv');
evalCode(`VIEWS.plan.route('today');render()`);assert.deepEqual(J('[planScenario,roomSel,routeRest]'),['today',null,'today']);
evalCode(`VIEWS.plan.route('renovation/sunroom');render()`);assert.equal(evalCode('routeRest'),'renovation','a room the scenario lacks stays out of the address');assert.ok(panel().includes('<h2>House</h2>'));
evalCode(`roomSel='living';page='home';render();page='plan';VIEWS.plan.route('');render()`);assert.deepEqual(J('[roomSel,routeRest]'),['living','renovation/living'],'switching pages keeps the selection');
evalCode(`VIEWS.plan.keydown({key:'Escape',target:{closest(){return null},matches(){return false}},preventDefault(){}})`);assert.equal(evalCode('roomSel'),null,'Escape returns to the house');
console.log('PASS: route round trip #plan/renovation/living, shared selection, Escape');

// ---- supplies: steps, Use, the strip line's keys, drag snapping, ticks ----
reset(SIZES+`setMove('emit_living#r3','tv');planScenario='renovation'`);
evalCode(`VIEWS.plan.actions['plan-use']()`);assert.deepEqual(J('[supplies().radiators,supplies().radiant]'),[166,110],'Use sets each circuit to its lowest that works');
assert.equal(J(`planModel().counts.short.length`),0,'and then nothing is short');
evalCode(`lib().design.view.supply_step_f=5;houseSupply=null;VIEWS.plan.actions['plan-use']()`);assert.equal(evalCode('supplies().radiators'),170,'Use rounds up to the configured step');
evalCode(`VIEWS.plan.actions['plan-nudge']('radiators',null,{dataset:{dir:'-1'}})`);assert.equal(evalCode('supplies().radiators'),165);assert.equal(evalCode('planSnap(163)'),165);assert.equal(evalCode('planSnap(500)'),lib.supply_range_f[1]);
const key=k=>evalCode(`VIEWS.plan.keydown({key:'${k}',target:{closest(s){return s==='[data-plan-line]'?{dataset:{planLine:'radiators'}}:null},matches(){return false}},preventDefault(){}})`);
key('ArrowRight');assert.equal(evalCode('supplies().radiators'),170);key('Home');assert.equal(evalCode('supplies().radiators'),lib.supply_range_f[0]);key('End');assert.equal(evalCode('supplies().radiators'),lib.supply_range_f[1]);
evalCode(`lib().design.view.supply_step_f=1;houseSupply=null;render()`);
const ticks=()=>[...main().matchAll(/<div class="plan-strip-ticks">(.*?)<em>/g)][0][1].match(/<span[^>]*>(\d+)<\/span>/g).map(t=>+t.replace(/<[^>]+>/g,''));
assert.deepEqual(ticks(),[90,100,110,120,130,140,150,160,170,180,190],'ticks every strip_tick_f across the supply range');
evalCode(`lib().design.view.strip_tick_f=25;render()`);assert.deepEqual(ticks(),[100,125,150,175]);evalCode(`lib().design.view.strip_tick_f=10`);
assert.equal(visible(main()).join(' ').match(/°F/g).length,2,'°F appears once on the strip axis and once in the scenario bar');
console.log('PASS: supply steps, Use, keyboard on the strip line, snapping and ticks follow [design.view]');

// ---- the other tunables: bisection steps and tolerance, the stronger tint, the section size To cover it suggests ----
reset(SIZES+`setMove('emit_living#r3','tv');planScenario='renovation'`);
const heldWith=(steps,tol)=>J(`(lib().design.view.held_steps=${steps},lib().design.view.held_tolerance_f=${tol},planModel().rooms.find(r=>r.id==='living').held)`);
const exact=heldWith(200,1e-9),coarse=heldWith(1,1e-9),tolerant=heldWith(40,4);
assert.equal(coarse,To+(Tin-To)*3/4,'one bisection step leaves the upper quarter');assert.ok(Math.abs(tolerant-exact)<=2&&Math.abs(tolerant-exact)>1e-3,'a 4° tolerance stops early, within 2°');assert.ok(Math.abs(heldWith(40,0.01)-exact)<=0.005);
evalCode(`lib().design.view.held_steps=40;lib().design.view.held_tolerance_f=0.01`);
const fill=()=>J(`(render(),lastPlanOpts.tiles.living.fill)`);assert.equal(fill(),'below1');evalCode(`lib().design.view.short_strong_f=2`);assert.equal(fill(),'below2','2.9° short with a 2° threshold takes the stronger tint');evalCode(`lib().design.view.short_strong_f=3`);
evalCode(`roomSel='entry';render()`);assert.ok(/To cover it[\s\S]*\+9 ft² EDR[\s\S]*≈ 3-column 26″ × 3/.test(panel()),'975 Btu/h at 160° is 8.4 ft² EDR: three 3.75 ft² sections');
evalCode(`lib().design.view.cover_with={type:'cast_iron_column',count:'2',height_in:'32'};render()`);assert.ok(panel().includes('≈ 2-column 32″ × 3'));
console.log('PASS: held_steps, held_tolerance_f, short_strong_f and cover_with change what the page shows');

// ---- the panel: design load and its parts, assumptions, editing through the existing flow, moves ----
reset(SIZES+`setMove('emit_living#r3','tv');planScenario='renovation';roomSel='left_bed'`);
const parts=J(`(()=>{const c=planModel().rooms.find(r=>r.id==='left_bed').c,d=designDelta();return {need:c.need,parts:[c.load.walls*d,c.load.air*d,c.load.ceiling*d]}})()`);
assert.ok(Math.abs(parts.parts.reduce((a,b)=>a+b,0)-parts.need)<1e-6,'the parts add up to the design load');
for(const t of ['Walls and windows','Air leakage','Ceiling','0.35 ACH','R-30 ceiling','Modelled','data-action="plan-tab:envelope"','Edit sizes'])assert.ok(panel().includes(t),'room panel shows '+t);
evalCode(`startEmitterDraft('left_bed')`);assert.ok(panel().includes('data-unit="0" data-field="type"')&&panel().includes('Save sizes')&&panel().includes('Discard'),'sizes edit in the panel');
evalCode(`emitterDraft.units[0].rating={type:'cast_iron_column',count:3,height_in:26,sections:4};render()`);assert.equal(J(`planModel().rooms.find(r=>r.id==='left_bed').state`),'short','the draft feeds the check as it is typed');
await evalCode(`saveEmitterDraft()`);assert.equal(evalCode('emitterDraft'),null);assert.equal(evalCode(`asset('emit_bed2').meta.plan.units[0].rating.sections`),4,'Save sizes applies through the existing PATCH flow');
evalCode(`roomSel='entry';render()`);assert.ok(panel().includes('Move a radiator here')&&panel().includes('data-plan-move-here="entry"'));
VIEWS_change(`{dataset:{planMoveHere:'entry'},value:'emit_bed1#r1'}`);assert.equal(evalCode(`renoMoves['emit_bed1#r1']`),'entry','the spare front-bedroom radiator moves to the entry');assert.notEqual(J(`planModel().rooms.find(r=>r.id==='entry').state`),'none');
VIEWS_change(`{dataset:{planMoveHere:'living'},value:'emit_living#r3'}`);assert.equal(evalCode(`renoMoves['emit_living#r3']`),undefined,'moving a radiator back to its own room clears the move');
evalCode(`planScenario='today';roomSel='living';render()`);assert.ok(!panel().includes('Move a radiator here'),'moves only after the renovation');
evalCode(`setMove('emit_bed1#r1','');setMove('emit_living#r3','tv');roomSel=null;planScenario='renovation';render()`);assert.ok(panel().includes('<h2>House</h2>')&&panel().includes('data-move="emit_bed1#r1"')&&panel().includes('Reset moves'),'house panel after the renovation: spare radiators and Reset moves');
for(const t of ['Lowest','Set by','Rooms'])assert.ok(!panel().includes(t),'the house panel leaves '+t+' to the bar');
const barValues=[...main().matchAll(/<span>Lowest<\/span><div><b>([^<]*)<\/b>/g)].map(m=>m[1]);assert.equal(barValues.length,2);for(const v of barValues)assert.ok(!visible(panel()).some(t=>t.includes(v)),v+' appears once on screen');
evalCode(`planScenario='today';render()`);assert.deepEqual(visible(panel()),['House'],'nothing else in Today\'s house');
function VIEWS_change(target){evalCode(`VIEWS.plan.change({target:${target}})`)}
console.log('PASS: room panel load parts and assumptions, size editing and saving through the existing flow, What-if moves; the house panel holds only what the bar does not');

// ---- Envelope tab: the House page's 3D heat-loss and sun views and their what-if assumptions ----
evalCode(`planScenario='renovation';planTab='envelope';houseLayer='rooms';render()`);
assert.equal(evalCode('houseLayer'),'loss');assert.equal(evalCode('housePhase'),'renovated');for(const t of ['id="houseCanvas"','data-action="house-view:iso"','id="houseCompass"','data-house-unknown="basement_insulation"','Brick walls','Air changes','Model'])assert.ok(page().includes(t),'envelope shows '+t);
evalCode(`houseLayer='sun';render()`);assert.ok(panel().includes('Sun by facade')&&panel().includes('Into heated rooms'));
evalCode(`selected='el:basement_above';render()`);assert.ok(panel().includes('Basement wall · above grade')&&panel().includes('U-value'));assert.equal(evalCode('selected'),'el:basement_above');
evalCode(`planTab='plan';render()`);assert.equal(evalCode('selected'),null,'surface selection ends with the Envelope tab');
console.log('PASS: Envelope tab reuses the 3D loss and sun layers, what-if assumptions, sun by facade and the surface detail');

// ---- data modes: honest states; the design check never uses the simulated learner ----
for(const m of ['demo','snapshot','local']){reset(`mode='${m}';houseFor=mode;houseData={...houseSnaps,rooms:mode==='demo'?houseSnaps.rooms:null};planScenario='today';roomSel='living'`);
 assert.ok(page().includes('Rooms holding'),m);assert.deepEqual([...new Set(J(`planModel().rooms.map(r=>r.c.source)`))],['modelled'],m+': modelled loads only');assert.ok(panel().includes('Modelled'),m)}
reset(`houseData=null;houseFor=null;houseLoading=true`);assert.ok(root.innerHTML.includes('<span class="plan-state">Loading</span>'),'Loading');
reset(`houseData=null;houseFor=mode;houseError='HTTP 500'`);assert.ok(root.innerHTML.includes('<span class="plan-state">House model unavailable</span>'),'House model unavailable');
reset(`mode='local';houseData={house:null,envelope:null,solar:null,rooms:null};houseFor='local'`);assert.ok(root.innerHTML.includes('<span class="plan-state">No house snapshot</span>'),'No house snapshot');
reset(`mode='local';houseFor=mode;houseData={...houseSnaps,solar:null,rooms:null};planTab='envelope';houseLayer='sun'`);assert.ok(panel().includes('No solar snapshot'));
console.log('PASS: every data mode renders; loading, error and missing-snapshot states are labels; the simulated learner never sizes the house');

// ---- no sentences, no percentages, Btu/h only in the panel and the schedule ----
const sentence=t=>t.split(/·|\n/).some(seg=>(seg.match(/[A-Za-z]{2,}/g)||[]).length>=5||/[a-z]{2,}[.!?](\s|$)/.test(seg));
let states=0;
for(const sc of ['today','renovation'])for(const tab of ['plan','schedule','envelope'])for(const sel of [null,'living','entry','tv','laundry','primary_bed','sunroom'])for(const ed of [false,true]){
 reset(SIZES+`setMove('emit_living#r3','tv');planScenario='${sc}';planTab='${tab}';roomSel=${JSON.stringify(sel)}`);if(ed&&sel){evalCode(`startEmitterDraft(${JSON.stringify(sel)})`);evalCode('render()')}
 const texts=visible(page());states++;assert.ok(texts.length>40&&texts.includes('Planning'),`${sc}/${tab}/${sel}: page text found`);
 for(const t of texts){assert.ok(!t.includes('%'),`${sc}/${tab}/${sel}: no percentages: ${t}`);assert.ok(!sentence(t),`${sc}/${tab}/${sel}: no sentences: ${t}`)}
 if(tab!=='schedule')assert.ok(!visible(main()).some(t=>t.includes('Btu/h')),`${sc}/${tab}: Btu/h only in the panel and the schedule`)}
assert.ok(sentence('Enter the size of each radiator below.')&&sentence('Radiators whose valve is proven open')&&!sentence('Living room · radiator 1 · no size yet'),'the sentence test itself');
reset(`selected='el:window:left3';planTab='envelope';render()`);assert.ok(visible(page()).includes('Sun · January'));for(const t of visible(page())){assert.ok(!t.includes('%'),t);assert.ok(!sentence(t),t)}
console.log(`PASS: no sentences and no percentages in ${states+1} Plan states; Btu/h stays in the side panel and the schedule`);
