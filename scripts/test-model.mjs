// The room and emitter model behind Home and Plan, checked as functions rather than through any page: every per-room
// number is a pure function of the house snapshot, the radiators in the model and the live values, so each is checked
// against what it must add up to.
import assert from 'node:assert/strict';import {loadApp} from './ui-harness.mjs';
const {evalCode,toasts,simulate}=loadApp();simulate();
evalCode(`model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();housePhase='current';emitterDraft=null;placing=false;houseSupply=null;renoMoves={}`);

// envelope totals from the snapshot, and the what-if assumptions moving them
const total=(ph,extra='')=>evalCode(`Math.round(houseCase('${ph}',{...houseChoice${extra}}).total)`);
assert.equal(total('current'),936);assert.equal(total('current',",basement_insulation:'spray_foam_2in'"),695);assert.equal(total('renovated',",basement_insulation:'spray_foam_2in'"),692);
console.log('PASS: envelope totals from the snapshot, and what-if assumptions move them');

// the meter's heat goes to the rooms with proven valves and adds back up to the meter; closed valves get none
const sp=JSON.parse(evalCode(`JSON.stringify(Object.fromEntries(Object.entries(heatSplit()).map(([k,v])=>[k,v.btuh])))`)),meter=c=>evalCode(`val(model.circuits.find(c=>c.id===${JSON.stringify(c)}).signals.btu)`);
assert.ok(Math.abs(sp.bed1+sp.other_ci-meter('radiators'))<1e-6,'radiator meter split adds up');assert.ok(Math.abs(sp.bath-meter('radiant'))<1e-6,'floor meter split adds up');
for(const z of ['living','dining','bed2','bed3','warmboard'])assert.equal(sp[z],0,z+' has a closed valve');
// heat loss now and at design, and the water temperature that meets design, back-substituted through the emitter law
const d=JSON.parse(evalCode(`{const x=roomDemand(roomById('living'));JSON.stringify({ua:x.ua,loss:x.lossNow,T:x.now.T,To:x.outdoor,design:x.design,w:x.waterAtDesign,K:x.k.K,n:x.k.n,indoor:hEnv().design.indoor_f,dT:designDelta()})}`));
assert.ok(Math.abs(d.loss-d.ua*(d.T-d.To))<1e-6);assert.ok(Math.abs(d.design-d.ua*d.dT)<1e-6);assert.ok(Math.abs(d.K*(d.w-d.indoor)**d.n-d.design)<1e-6*d.design,'water at design meets the design load');
console.log('PASS: meter split adds up to each meter, heat loss and water at design back-substitute');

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
console.log('PASS: rooms take each wall strip once, windows go to the rooms behind them, loads add air and ceiling');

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
console.log('PASS: radiator ratings at their rating points, the power law against the old rule, radiant output and its inverse');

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
console.log('PASS: design check after the renovation, spare radiators, the lowest supply meets the load, moves cover the TV room');

// entering sizes, placing a radiator on the plan, saving: outside Live mode the change stays in the page
evalCode(`page='plan';housePhase='current';roomSel='dining';startEmitterDraft('dining')`);assert.ok(evalCode('emitterDraft!==null'));
evalCode(`emitterDraft.units[0].rating={type:'cast_iron_tube',count:5,height_in:26,sections:12};placing=true;placeUnitAt({level:1,x:27.5,d:30})`);
assert.deepEqual(JSON.parse(evalCode(`JSON.stringify(emitterDraft.units.map(u=>[u.wall,u.x_ft,u.d_ft]))`)),[['left',1.35,33.08],['right',27.5,30]]);
assert.equal(evalCode(`placing=1;placeUnitAt({level:2,x:5,d:30})`),false,'a radiator goes in the room being edited');
await evalCode(`placing=false;saveEmitterDraft()`);assert.equal(evalCode('emitterDraft'),null);assert.equal(evalCode(`asset('emit_dining').meta.plan.units.length`),2);assert.equal(evalCode(`asset('emit_dining').meta.plan.units[0].rating.sections`),12);assert.ok(/simulation/.test(toasts.at(-1)),'outside Live mode the save stays in the page');
console.log('PASS: radiator sizes, placement on the plan and saving outside Live mode');
