// The room and emitter model behind Home and Plan, checked as functions rather than through any page: every per-room
// number is a pure function of the house snapshot, the radiators in the model and the live values, so each is checked
// against what it must add up to.
import assert from 'node:assert/strict';
import {loadApp} from './ui-harness.mjs';
const {evalCode, toasts, simulate} = loadApp();
simulate();
evalCode(
  `model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();housePhase='current';emitterDraft=null;placing=false;houseSupply=null;renoMoves={}`,
);

// envelope totals from the snapshot, and the what-if assumptions moving them
const total = (ph, extra = '') => evalCode(`Math.round(houseCase('${ph}',{...houseChoice${extra}}).total)`);
for (const ph of ['current', 'renovated'])
  assert.equal(
    total(ph),
    evalCode(`Math.round(hEnv().phases['${ph}'].total*hEnv().calibration.factor)`),
    ph + ': the page adds up to the analytics, scaled to the boiler',
  );
assert.equal(total('current'), 527);
assert.equal(
  total('current'),
  evalCode('Math.round(hEnv().calibration.ua)'),
  'the installed house loses what its boiler shows',
);
assert.ok(total('current', ",basement_insulation:'spray_foam_2in'") < total('current') - 20);
assert.ok(total('current', ",vented_attic_insulation:'r38'") < total('current') - 40, 'insulating the vented attic');
assert.equal(
  total('renovated', ",vented_attic_insulation:'r38'"),
  total('renovated'),
  'the planned ceilings are insulated already',
);
console.log('PASS: envelope totals from the snapshot, and what-if assumptions move them');

// the meter's heat goes to the rooms with proven valves and adds back up to the meter; closed valves get none
const sp = JSON.parse(
    evalCode(`JSON.stringify(Object.fromEntries(Object.entries(heatSplit()).map(([k,v])=>[k,v.btuh])))`),
  ),
  meter = c => evalCode(`val(model.circuits.find(c=>c.id===${JSON.stringify(c)}).signals.btu)`);
assert.ok(Math.abs(sp.bed1 + sp.other_ci - meter('radiators')) < 1e-6, 'radiator meter split adds up');
assert.ok(Math.abs(sp.bath + sp.warmboard - meter('radiant')) < 1e-6, 'floor meter split adds up');
for (const z of ['living', 'bed2', 'bed3']) assert.equal(sp[z], 0, z + ' has a closed valve');
// heat loss now and at design, and the water temperature that meets design, back-substituted through the emitter law
const d = JSON.parse(
  evalCode(
    `{const x=roomDemand(roomById('living'));JSON.stringify({ua:x.ua,loss:x.lossNow,T:x.now.T,To:x.outdoor,design:x.design,w:x.waterAtDesign,K:x.k.K,n:x.k.n,indoor:hEnv().design.indoor_f,dT:designDelta()})}`,
  ),
);
assert.ok(Math.abs(d.loss - d.ua * (d.T - d.To)) < 1e-6);
assert.ok(Math.abs(d.design - d.ua * d.dT) < 1e-6);
assert.ok(
  Math.abs(d.K * (d.w - d.indoor) ** d.n - d.design) < 1e-6 * d.design,
  'water at design meets the design load',
);
console.log('PASS: meter split adds up to each meter, heat loss and water at design back-substitute');

// windows go to the rooms behind them; test-heatflow checks that the rooms take the whole envelope
const owner = JSON.parse(
  evalCode(
    `JSON.stringify(Object.fromEntries(phaseRooms('current').flatMap(r=>(roomEnvelope(r,'current')?.parts||[]).filter(p=>p.key.startsWith('window:')).map(p=>[p.key.slice(7),r.id]))))`,
  ),
);
assert.deepEqual(
  [
    owner.left3,
    owner['Porch rear window'],
    owner.left4,
    owner['Back center'],
    owner['Front gable triple window'],
    owner['Left dormer triple'],
    owner['Right dormer 2'],
  ],
  ['living', 'living', 'laundry', 'bath1', 'front_bed', 'left_bed', 'right_bed'],
);
// a room's load adds its share of the air by volume and the ceiling under the attic; test-heatflow adds the rooms up
const ld = JSON.parse(
  evalCode(
    `{const r=roomById('left_bed','current'),x=roomLoad(r,'current'),v=k=>pickValue(houseElements(k,'current')[0]);JSON.stringify({x,ach:hEnv().phases.current.air.ach,factor:hEnv().calibration.factor,cu:coverUA('ceilings: Foam-insulated roof',1,'current'),leak:v('air_leakage'),h:lib().loads.ceiling_height_ft['2']})}`,
  ),
);
assert.ok(Math.abs(ld.x.air - 0.018 * ld.factor * ld.ach * ld.x.area * ld.h) < 1e-2);
assert.ok(Math.abs(ld.x.ceiling - ld.cu * ld.x.area) < 1e-2);
assert.ok(Math.abs(ld.x.ua - ld.x.walls - ld.x.air - ld.x.ceiling) < 1e-9);
console.log('PASS: windows go to the rooms behind them, loads add air and ceiling');

// emitter ratings: EDR from the section table at 150 Btu/h per ft² and 170 °F; panels at ΔT50; baseboard per foot at 180 °F;
// paint and covers; the power law against the old straight-line rule
const R = JSON.parse(
  evalCode(`{const E=lib().emitters,P=E.rating_points,col={type:'cast_iron_column',count:3,height_in:26,sections:10};JSON.stringify({col:radiatorRef(col),out120:radiatorOutput(col,120,68),old120:oldRuleOutput(col,120,68),out170:radiatorOutput(col,170,70),old170:oldRuleOutput(col,170,70),
 panel:radiatorRef({type:'panel',watts_dt50:1000}),base:radiatorRef({type:'baseboard',btuh_per_ft:600,length_ft:5}),painted:radiatorRef({...col,paint:'metallic',cover:'enclosed'}),none:radiatorRef({type:'cast_iron_column',count:3,height_in:99,sections:10}),E,P})}`),
);
assert.equal(R.col.edr, 37.5);
assert.equal(R.col.q, 37.5 * 150);
assert.equal(R.col.dt, 100);
assert.ok(Math.abs(R.out170 - R.col.q) < 1e-9, 'rated at 170 °F in a 70 °F room');
assert.ok(Math.abs(R.old170 - R.col.q) < 1e-9, 'old rule agrees at the rating point');
assert.ok(Math.abs(R.out120 - R.col.q * (52 / 100) ** 1.3) < 1e-9);
assert.ok(R.out120 > 1.15 * R.old120, 'the straight line understates output at low water temperatures');
assert.ok(Math.abs(R.panel.q - 1000 * R.P.watts_to_btuh) < 1e-9);
assert.equal(R.panel.dt, R.P.dt50_mean_water_f - R.P.dt50_room_f);
assert.equal(R.base.q, (600 / R.P.per_ft_heating_effect) * 5, 'without the 15% the rating adds for heating effect');
assert.equal(R.base.n, 1.4);
assert.ok(Math.abs(R.painted.q - R.col.q * R.E.derate.paint.metallic * R.E.derate.cover.enclosed) < 1e-9);
assert.equal(R.none, null, 'a height the table lacks has no rating');
// radiant floors: a straight line through room temperature, and its inverse, which stops at the floor-surface limit
const F = JSON.parse(
  evalCode(
    `{const p=radiantProduct({product:'warmboard'}),E=lib().emitters;JSON.stringify({p,s:E.surface_r,f100:radiantFlux(p,100,68),f200:radiantFlux(p,200,68),back:radiantMeanFor(p,radiantFlux(p,100,68),68),over:radiantMeanFor(p,99,68)})}`,
  ),
);
assert.ok(Math.abs(F.f100 - 32 / (F.p.panel_r + F.p.cover_r + F.s)) < 1e-9);
assert.ok(
  Math.abs(F.f200 - (F.p.max_floor_f - 68) / F.s) < 1e-9,
  'hotter water gives no more than the floor surface may',
);
assert.ok(Math.abs(F.back - 100) < 1e-9);
assert.equal(F.over, null);
{
  const [heat, flux] = JSON.parse(
    evalCode(
      `JSON.stringify((r=>{const p=roomRadiant(r,'current').p;return [radiantHeat(p,r,100,68),radiantFlux(p,100,68)]})(roomById('laundry')))`,
    ),
  );
  // 92 ft² of open floor, and 41 ft² under cabinets where R 1.0 becomes R 2.8
  assert.ok(Math.abs(heat / flux - (92 + 41 / 2.8)) < 1, 'floor under a cabinet gives less');
  assert.equal(
    evalCode(`Math.round(panelArea(roomRadiant(roomById('bath1'),'current').p))`),
    42,
    'no tubing under the tub',
  );
}
console.log(
  'PASS: radiator ratings at their rating points, the power law against the old rule, radiant output and its inverse',
);

// the design check: after the renovation the TV room and entry have no heat, the planned Warmboard rooms are covered,
// radiator rooms need sizes; the front bedroom's radiator is spare; nothing simulated feeds the check
let ck = JSON.parse(
  evalCode(`JSON.stringify(Object.fromEntries(phaseChecks('renovated').checks.map(c=>[c.room.id,c.status])))`),
);
assert.equal(ck.tv, 'none');
assert.equal(ck.entry, 'none');
for (const r of ['primary_bed', 'wic', 'primary_bath']) assert.ok(['ok', 'tight'].includes(ck[r]), r + ' ' + ck[r]);
assert.equal(ck.laundry, 'short');
assert.equal(ck.living, 'tight', 'just enough at −10°');
assert.deepEqual(JSON.parse(evalCode(`JSON.stringify(radiatorsByRoom('renovated').spare.map(x=>x.key))`)), [
  'emit_bed1#r1',
]);
assert.equal(
  evalCode(`roomCheck(roomById('living','current'),'current').source`),
  'modeled',
  'the simulated learner never sizes the real house',
);
// sizes entered for the living room's radiators: their outputs add up, and the lowest supply found really meets the load
evalCode(
  `asset('emit_living').meta.plan.units.forEach((u,i)=>u.rating={type:'cast_iron_column',count:3,height_in:26,sections:[30,24,30][i]})`,
);
const lv = JSON.parse(
  evalCode(
    `{const c=roomCheck(roomById('living','current'),'current'),Tin=hEnv().design.indoor_f,give=s=>c.rads.reduce((a,x)=>a+radiatorOutput(x.unit.rating,meanOf(s,false),Tin),0);JSON.stringify({c:{status:c.status,need:c.need,have:c.have,min:c.minSupply},sum:give(supplies().radiators),atMin:give(c.minSupply)})}`,
  ),
);
assert.ok(Math.abs(lv.c.have - lv.sum) < 1e-6);
assert.ok(Math.abs(lv.atMin - lv.c.need) < 1e-3 * lv.c.need, 'output at the lowest supply equals the load');
// moving a radiator into the TV room covers it and takes it from the living room; putting it back restores both
evalCode(`housePhase='renovated';setMove('emit_living#r3','tv')`);
ck = JSON.parse(
  evalCode(
    `JSON.stringify(Object.fromEntries(phaseChecks('renovated').checks.map(c=>[c.room.id,[c.status,c.rads.length]])))`,
  ),
);
assert.notEqual(ck.tv[0], 'none');
assert.equal(ck.tv[1], 1);
assert.equal(ck.living[1], 2);
evalCode(`setMove('emit_living#r3','')`);
assert.equal(evalCode(`roomCheck(roomById('tv','renovated'),'renovated').status`), 'none');
console.log(
  'PASS: design check after the renovation, spare radiators, the lowest supply meets the load, moves cover the TV room',
);

// entering sizes, placing a radiator on the plan, saving: outside Live mode the change stays in the page
evalCode(`page='plan';housePhase='current';roomSel='left_bed';startEmitterDraft('left_bed')`);
assert.ok(evalCode('emitterDraft!==null'));
evalCode(
  `emitterDraft.units[0].rating={type:'cast_iron_tube',count:5,height_in:26,sections:12};placing=true;placeUnitAt({level:2,x:14,d:30})`,
);
assert.deepEqual(JSON.parse(evalCode(`JSON.stringify(emitterDraft.units.map(u=>[u.wall,u.x_ft,u.d_ft]))`)), [
  ['left', 2.6, 30.5],
  ['right', 14.1, 30],
]);
assert.equal(evalCode(`placing=1;placeUnitAt({level:1,x:5,d:30})`), false, 'a radiator goes in the room being edited');
await evalCode(`placing=false;saveEmitterDraft()`);
assert.equal(evalCode('emitterDraft'), null);
assert.equal(evalCode(`asset('emit_bed2').meta.plan.units.length`), 2);
assert.equal(evalCode(`asset('emit_bed2').meta.plan.units[0].rating.sections`), 12);
assert.ok(/simulation/.test(toasts.at(-1)), 'outside Live mode the save stays in the page');
console.log('PASS: radiator sizes, placement on the plan and saving outside Live mode');
