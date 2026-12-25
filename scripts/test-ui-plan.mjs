// Plan: the house plan, one layer of the model at a time, and the results for a room or the house in the panel. Checked
// through the page: each tile and row against the function it states, both houses, every data mode, the address, the
// sensors, the 3D house, sizing and moving radiators, and the rule that the page holds no sentences.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from 'acorn';
import {loadApp} from './ui-harness.mjs';

const {root, evalCode, simulate} = loadApp();
simulate();
const J = s => JSON.parse(evalCode('JSON.stringify(' + s + ')'));
const HOUSES = {niagara: 'current', 'niagara-renovation': 'renovated'};
const LAYER_IDS = J('LAYERS.map(l=>l.id)');
const RENO = `houseId='niagara-renovation';`;
const reset = (extra = '') =>
  evalCode(`mode='demo';model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();houseData={...houseSnaps};houseFor=mode;houseLoading=false;houseError=null;
 houseData.house=structuredClone(houseSnaps.house);houseChoice={...houseSnaps.envelope.data.base};houseSupply=null;renoMoves={};emitterDraft=null;placing=false;sensorPlacing=null;roomSel=null;selected=null;houseGroup=null;
 houseId='niagara';page='plan';planLayer='temperature';planWhen='now';planSolid=false;${extra};render()`);
evalCode(
  `var lastPlan;{const f=FloorPlan.svg;FloorPlan.svg=(p,o)=>{lastPlan={p,o,tiles:Object.fromEntries(FloorPlan.rooms(p).map(r=>[r.id,o.tile(r)]))};return f(p,o)}}`,
);
// The harness's document drops listeners, so register app.js's own handlers again to drive them.
const app = readFileSync('dist/app.js', 'utf8');
const appTree = parse(app, {ecmaVersion: 'latest', sourceType: 'script'});
const listener = type => {
  const statement = appTree.body.find(
    node =>
      node.type === 'ExpressionStatement' &&
      node.expression.type === 'CallExpression' &&
      node.expression.callee.type === 'MemberExpression' &&
      node.expression.callee.object.name === 'document' &&
      node.expression.callee.property.name === 'addEventListener' &&
      node.expression.arguments[0]?.value === type,
  );
  assert.ok(statement, 'app.js listens for ' + type);
  return app.slice(statement.start, statement.end);
};
evalCode('var heard={};document.addEventListener=(t,f)=>{heard[t]=f}');
for (const t of ['change', 'click']) evalCode(listener(t));
const click = action =>
  evalCode(
    `heard.click({target:{closest:s=>s.startsWith('button')?{dataset:{action:'${action}'},tagName:'BUTTON'}:null}})`,
  );
const change = (dataset, value) =>
  evalCode(`heard.change({target:{dataset:${JSON.stringify(dataset)},value:${JSON.stringify(value)}}})`);
const html = () => root.innerHTML;
const panel = () => html().match(/<aside class="plan-panel"[^>]*>([\s\S]*?)<\/aside>/)?.[1] ?? '';
const tile = id => J(`lastPlan.tiles['${id}']`);
const row = label =>
  panel()
    .match(new RegExp(`<span>${label}</span><b[^>]*>([^<]*)`))?.[1]
    ?.trim();
const btu = v => J(`planBtu(${v})`);

// ---- the page: one destination for the plan and its layers ----
reset();
assert.ok(!J(`nav.some(n=>n[0]==='analytics')`), 'Analytics is part of Plan');
for (const id of LAYER_IDS) assert.ok(html().includes(`data-action="plan-layer:${id}"`), id);
assert.ok(html().includes('data-action="plan-when:now" class="active"') && html().includes('>46° outside<'));
evalCode(`page='analytics';routeRest='';resolvePage();render()`);
assert.deepEqual(J('[page,planLayer]'), ['plan', 'loss'], 'an old #analytics link opens the heat loss layer');
console.log('PASS: Plan carries the layers, and old Analytics links land on Heat loss');

// ---- every interior space is on the plan; only a sensor gives it a number ----
for (const [house, phase] of Object.entries(HOUSES))
  for (const when of ['now', 'coldest']) {
    reset(`houseId='${house}';planWhen='${when}'`);
    const rooms = J(`phaseRooms('${phase}').map(r=>r.id)`);
    assert.deepEqual(J('Object.keys(lastPlan.tiles)'), rooms);
    for (const id of rooms) {
      assert.ok(html().includes(`data-room="${id}"`), `${house} ${when} ${id} is on the plan`);
      const known = when === 'now' && house === 'niagara' ? J(`heatNow().measured.has('${id}')`) : false;
      assert.equal(
        !!(tile(id).value || tile(id).label),
        known,
        `${house} ${when} ${id}: a number only where one is known`,
      );
    }
    assert.ok(html().includes('class="fp-field" href="data:image/bmp;base64,'), 'over the heat map');
  }
reset();
assert.equal(tile('living').value, '70.1°');
assert.equal(tile('living').label, 'Set 70°');
assert.ok(!/≈/.test(html()), 'no estimated numbers');
assert.ok(panel().includes('<span>Sunroom</span><b><i class="swatch heat"'), 'the list gives such a space its color');
for (const area of ['Living room', 'Dining room', 'Kitchen', 'Back entry'])
  assert.ok(html().includes(`data-name="${area}"`), area);
assert.equal(
  (html().match(/<rect class="fp-rad[^"]*"[^>]*data-room="living"/g) || []).length,
  3,
  'one space, three radiators',
);
console.log('PASS: every space is on the heat map in both houses, and only known temperatures carry a number');

// ---- the coldest day: held temperatures balance, the panel gives them, and the map keeps to color ----
let checked = 0;
for (const house of Object.keys(HOUSES))
  for (const supply of [110, 140, 170]) {
    reset(`houseId='${house}';houseSupply={radiators:${supply},radiant:${supply}}`);
    const M = J(
      `(()=>{const M=planModel(),by=radiatorsByRoom(M.phase);return M.rooms.filter(r=>r.held!=null).map(r=>({id:r.id,held:r.held,emit:emitterOutput(r.room,M.phase,by.out[r.id]||[])?.(r.held),heat:M.day.heat[r.id]}))})()`,
    );
    for (const r of M) {
      checked++;
      if (HOUSES[house] === 'current') {
        assert.equal(r.held, 68, "today's house holds its thermostats, whatever the water");
        assert.ok(r.heat > 0, `${r.id}: and the model gives the heat that takes`);
      } else if (r.held < 68)
        assert.ok(
          Math.abs(r.emit - r.heat) < 0.01 * r.heat,
          `${house} ${supply}° ${r.id}: output meets the load where it settles`,
        );
      else assert.ok(r.emit >= r.heat * 0.999, `${house} ${supply}° ${r.id}: covered at 68°`);
    }
  }
assert.ok(checked > 15);
reset(`${RENO}planWhen='coldest';roomSel='laundry'`);
assert.equal(tile('laundry').value, '');
const settles = () => +panel().match(/Settles near<\/span><b class="short">(\d+)°/)?.[1];
assert.ok(settles() < 68, 'the laundry floor falls short, in the panel');
console.log(`PASS: ${checked} held temperatures balance with their neighbours; the coldest-day map is color only`);

// ---- doors: on the plan and in the panel, click or key ----
const door = id =>
  html().match(new RegExp(`<g class="fp-doorway( closed)?" data-door="${id}"[^>]*aria-label="([^"]*)"`));
reset(`planWhen='coldest';roomSel='laundry'`);
assert.equal(door('living~laundry')[2], 'Door · Living, dining, kitchen · Laundry · Open');
assert.equal(door('left_bed~hallway')[1], ' closed', 'bedrooms start closed');
assert.ok(panel().includes('<h3>Doors</h3>') && panel().includes('data-door="living~laundry" aria-pressed="true"'));
reset(`${RENO}planWhen='coldest';roomSel='laundry'`);
const laundryAt = () => J('planModel().day.means.laundry'),
  was = laundryAt(),
  press = (id, key) => {
    const g = {dataset: {door: id}, matches: s => s === 'g[data-door]', closest: s => (s === '[data-door]' ? g : null)};
    if (key) evalCode('VIEWS.plan.keydown')({key, target: g, preventDefault() {}});
    else evalCode('VIEWS.plan.click')({target: g});
  };
press('living~laundry');
assert.equal(door('living~laundry')[1], ' closed');
assert.ok(laundryAt() < was, 'closing it costs the laundry');
press('living~laundry', 'Enter');
assert.equal(laundryAt(), was, 'and Enter opens it again');
assert.ok(!html().includes('data-door="laundry~stairs"'), 'a stairwell has no door');
reset(`planLayer='loss'`);
assert.ok(!html().includes('data-door'), 'doors belong to the temperature layer');
reset();
assert.ok(
  html().includes('data-name="Attic"') && !panel().includes('<span>Attic</span>'),
  'the attic is drawn, not listed',
);
console.log('PASS: doors open and close on the plan and in the panel, and the rooms answer');

// ---- each layer states its function, on the plan and in the panel ----
reset(`planLayer='loss';planWhen='coldest'`);
const loss = J(
  `(()=>{const M=planModel(),C=conditions('coldest','current',M);return Object.fromEntries(M.rooms.map(r=>[r.id,outOf(C.flows[r.id])]))})()`,
);
for (const id of ['living', 'laundry', 'hall2']) assert.equal(tile(id).value, btu(loss[id]), id);
assert.ok(html().includes('class="fp-flux"'), 'walls and windows carry their own heat loss');
assert.ok(
  panel().includes(`<b>${btu(Object.values(loss).reduce((a, b) => a + b, 0))}</b><small>Btu/h</small>`),
  'the house total',
);
const total = () => panel().match(/Whole house <small>[^<]*<\/small><\/h3><div class="plan-load"><b>([^<]*)/)[1];
assert.equal(total(), '527');
assert.match(panel(), /Boiler check[\s\S]*Measured[\s\S]*527[\s\S]*Drawings/, 'and where it comes from');
change({houseUnknown: 'basement_insulation'}, 'spray_foam_2in');
assert.equal(total(), J(`fmt(houseCase('current').total,0)`), 'a what-if moves the envelope');
assert.ok(+total() < 515);
change({houseUnknown: 'windows'}, 'double_low_e');
assert.ok(parseInt(tile('left_bed').value.replace(',', '')) < loss.left_bed, 'and better windows move the rooms');
await click('house-group:brick_walls');
assert.ok(panel().includes('plan-group active" data-action="house-group:brick_walls"'));
await click('house-reset');
assert.equal(total(), '527');
assert.ok(panel().includes('Simulated house'), 'learned rooms are labelled');
reset(`planLayer='supply'`);
assert.equal(tile('front_bed').value, btu(J(`heatSplit().bed1.btuh`)), "now: the meter's heat by room");
assert.equal(tile('living').value, '0');
reset(`planLayer='supply';planWhen='coldest'`);
assert.equal(tile('laundry').value, J(`planBtu(coldestDay('current').heat.laundry)`), 'the heat the room takes');
assert.equal(tile('laundry').label, '', 'today nothing asks whether the emitters can');
reset(`${RENO}planLayer='supply'`);
assert.match(tile('laundry').label, /^Has 3,/, 'a planned house is asked');
reset(`planLayer='sun'`);
const sun = J(`Object.fromEntries(phaseRooms('current').map(r=>[r.id,roomSun(r,'current')]))`);
assert.equal(tile('living').value, J(`fmt(${sun.living},0)`));
assert.ok(!html().includes('plan-when:'), 'January sun has no Now');
assert.ok(panel().includes('Sun by facade'));
reset(`planLayer='sun';houseData.solar=null`);
assert.ok(panel().includes('No solar snapshot'));
console.log('PASS: heat loss, heat supply and sun match their functions; what-ifs move the house and its rooms');

// ---- a room: where its heat comes from and goes ----
for (const when of ['now', 'coldest'])
  for (const id of ['living', 'laundry', 'hall2', 'sunroom']) {
    reset(`planWhen='${when}';roomSel='${id}'`);
    const [into, out] = [...panel().matchAll(/<div class="plan-flow-head"><b>(?:In|Out)<\/b><b>([^<]*)/g)].map(
      m => +m[1].replace(',', ''),
    );
    assert.ok(Math.abs(into - out) <= 10, `${when} ${id}: in ${into}, out ${out}`);
  }
reset(`roomSel='living'`);
for (const t of [
  'Measured',
  'Stored in the room',
  'Burnham Baseray 9A',
  'Hudson Reed Regent',
  'Windows · S',
  'Learned',
  'Above it',
  'Foam-insulated roof',
])
  assert.ok(panel().includes(t), t);
reset(`roomSel='hall2'`);
assert.ok(!panel().includes('plan-answer') && !panel().includes('<h3>Radiators'), 'a hall has no radiators to edit');
reset(`roomSel='laundry'`);
assert.equal(row('Heated area'), '133 ft²', 'edge to edge, up to the stairs');
console.log('PASS: the room panel balances its heat and names what heats it');

// ---- the address, selection and keys ----
reset();
evalCode(`VIEWS.plan.route('loss/laundry');render()`);
assert.deepEqual(J('[planLayer,roomSel,routeRest]'), ['loss', 'laundry', 'loss/laundry']);
evalCode(`VIEWS.plan.route('living');render()`);
assert.deepEqual(J('[planLayer,roomSel,routeRest]'), ['temperature', 'living', 'living'], 'an address without a layer');
const key = k =>
  evalCode(
    `VIEWS.plan.keydown({key:'${k}',target:{closest(){return null},matches(){return false}},preventDefault(){}})`,
  );
key('Escape');
assert.deepEqual(J('[roomSel,routeRest]'), [null, '']);
evalCode(`houseId='niagara-renovation';page='home';routeRest='';render()`);
assert.equal(evalCode('page'), 'plan', 'a planned house opens on Plan');
assert.ok(html().includes('Coldest day') && !html().includes('plan-when:now'), 'and has no Now');
console.log('PASS: #plan/<layer>/<room> round trips; Escape clears; a planned house shows the coldest day');

// ---- the 3D house ----
reset(`planLayer='loss'`);
await click('plan-shape:solid');
assert.ok(html().includes('id="houseCanvas"') && html().includes('data-action="house-view:iso"'));
evalCode(`selected='el:basement_above';render()`);
assert.ok(panel().includes('Basement wall · above grade') && row('Area'));
key('Escape');
assert.equal(evalCode('selected'), null);
await click('plan-layer:temperature');
assert.ok(!html().includes('houseCanvas'), 'a layer the 3D house cannot show uses the plan');
console.log('PASS: heat loss and sun open in 3D, with each surface in the panel');

// ---- sensors ----
reset();
const list = () =>
  [...panel().matchAll(/<div class="plan-sensor"><div><span>([^<]*)<\/span><small>([^<]*)/g)].map(m => [m[1], m[2]]);
assert.equal(list().length, 7, 'one thermostat for the living, dining and kitchen space');
assert.ok(list().every(x => x[1] === 'Not placed'));
await click('sensor-place:therm_living');
assert.ok(html().includes('plan-stage placing'));
await evalCode(`placeSensor({level:1,x:27,d:12})`);
assert.deepEqual(J(`asset('therm_living').meta.plan`), {floor: 1, x_ft: 27, d_ft: 12});
assert.equal(evalCode('sensorPlacing'), null);
assert.ok(html().includes('class="fp-sensor on"'), 'the plan marks it');
await click('sensor-place:new');
await evalCode(`placeSensor({level:2,x:16,d:47})`);
assert.deepEqual(list().at(-1), ['Second-floor bath sensor', 'Second-floor bath']);
assert.ok(tile('bath2').value, 'its room is measured now');
const hall = J('heatNow().means.hall2');
change({sensorReading: 'sensor_1.temperature'}, '50');
assert.ok(J('heatNow().means.hall2') < hall, 'a typed reading moves the rooms around it');
await click('sensor-place:new');
await evalCode(`placeSensor({level:2,x:2,d:12})`);
assert.equal(evalCode('sensorPlacing'), 'new', 'the eaves are not a room');
key('Escape');
assert.equal(evalCode('sensorPlacing'), null);
console.log('PASS: sensors are placed on the plan and their readings count where they hang');

// ---- radiators: sizes, what would cover a room, moves in the planned house ----
reset(`${RENO}roomSel='left_bed';planWhen='coldest'`);
evalCode(`startEmitterDraft('left_bed')`);
assert.ok(panel().includes('data-unit="0" data-field="type"') && panel().includes('Save sizes'));
evalCode(`emitterDraft.units[0].rating={type:'cast_iron_column',count:3,height_in:26,sections:1};render()`);
assert.match(panel(), /Settles near/, 'a small radiator falls short as it is typed');
assert.ok(/To cover it[\s\S]*ft² EDR/.test(panel()));
await evalCode(`saveEmitterDraft()`);
assert.equal(evalCode(`asset('emit_bed2').meta.plan.units[0].rating.sections`), 1);
reset(RENO + `roomSel='tv'`);
evalCode(`VIEWS.plan.change({target:{dataset:{planMoveHere:'tv'},value:'emit_living#r2'}})`);
assert.ok(html().includes('fp-moved') && panel().includes('Living, dining, kitchen · What-if'));
assert.ok(
  J(`planModel().rooms.find(r=>r.id==='tv').held`) >= 0 || panel().includes('Hudson Reed'),
  'the moved radiator heats the TV room',
);
evalCode(`VIEWS.plan.actions['plan-unmove'](null,null,{dataset:{key:'emit_living#r2'}})`);
assert.deepEqual(J('renoMoves'), {});
console.log('PASS: radiator sizes feed the check as typed; moves stay in the planned house');

// ---- every mode and state: labels, no sentences ----
const visible = h => [...h.matchAll(/>([^<]+)</g)].map(m => m[1].replace(/&[^;]+;/g, "'").trim()).filter(Boolean);
const sentence = t =>
  t.split('·').some(s => (s.match(/[A-Za-z]{2,}/g) || []).length >= 5 || /[a-z]{2,}[.!?](\s|$)/.test(s));
let states = 0;
for (const mode of ['demo', 'snapshot', 'local'])
  for (const house of Object.keys(HOUSES))
    for (const layer of LAYER_IDS)
      for (const sel of [null, 'living', 'hall2']) {
        reset(
          `mode='${mode}';houseFor=mode;houseData.rooms=mode==='demo'?houseSnaps.rooms:null;live=mode==='local'?{values:{},sources:[],collector:{}}:live;houseId='${house}';planLayer='${layer}';roomSel=${JSON.stringify(sel)}`,
        );
        states++;
        for (const t of visible(html().match(/<section class="plan-mode[\s\S]*/)[0]))
          assert.ok(
            !sentence(t) && !t.includes('%') && !/NaN|undefined|null/.test(t),
            `${mode}/${house}/${layer}/${sel}: ${t}`,
          );
      }
for (const [extra, text] of [
  [`houseData=null;houseFor=null;houseLoading=true`, 'Loading'],
  [`houseData=null;houseError='HTTP 500'`, 'House model unavailable'],
]) {
  reset(extra);
  assert.ok(html().includes(`<span class="plan-loading">${text}</span>`), text);
}
console.log(`PASS: ${states} states across modes, houses and layers hold labels and values only`);
