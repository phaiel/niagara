// The heat map's solver, against cases with known answers, and the house as it solves it: every room's books balance,
// readings hold where their sensors hang, and every interior space has a temperature.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {loadApp} from './ui-harness.mjs';

const near = (a, b, tol, text) => assert.ok(Math.abs(a - b) <= tol, `${text}: ${a} against ${b}`);

// ---- a slab, one cell deep: heat goes in at one end and out at the other, so the profile is a straight line ----
const context = vm.createContext({btoa});
const HeatFlow = vm.runInContext(readFileSync('dist/lib/heatflow.js', 'utf8') + ';HeatFlow', context);
const SETTINGS = {
  mixing_btuh_per_f: 100,
  doorway_btuh_per_ft_f: 5,
  partition_u: 0.25,
  floor_u: 0.2,
  stairs_btuh_per_ft2_f: 1,
  spread_share: 0,
};
const strip = (rooms, right = '0'.repeat(rooms.length)) => ({
  x0_ft: 0,
  d0_ft: 0,
  cell_ft: 1,
  levels: {1: {rooms: [rooms], right: [right], back: ['2'.repeat(rooms.length)]}},
});
const room = (id, extra = {}) => ({id, height_ft: 8, spread: {}, ...extra});
const sink = (id, side, ua) => ({room: id, side, u0: 0, u1: 1, ua, part: 'walls'});
{
  const N = 10,
    UA = 4,
    net = HeatFlow.network({
      grid: strip('0'.repeat(N)),
      rooms: [room('a')],
      losses: [sink('a', 'right', UA)],
      settings: SETTINGS,
    });
  const source = {radiators: [{side: 'left', u0: 0, u1: 1, share: 1}]},
    s = net.steady([{room: 'a', temp: 70, source}], 10),
    q = s.heat.a;
  near(s.field[N - 1] - 10, q / UA, 1e-9, 'the last cell loses all the heat');
  for (let i = 1; i < N; i++) near(s.field[i - 1] - s.field[i], q / 100, 1e-9, 'an even slope');
  near(s.means.a, 70, 1e-9, 'the average is the reading when the sensor has no place');
  const placed = net.steady([{room: 'a', temp: 70, source, at: {x: 9.5, d: 0.5}}], 10);
  near(placed.field[N - 1], 70, 1e-9, 'the reading holds at the sensor');
  assert.ok(placed.heat.a > q, 'a thermostat at the cold end asks for more heat');
}
// ---- two rooms in series: the second floats between the first and outdoors by its conductances ----
for (const [wall, g] of [
  ['0', 5],
  ['1', 0.25 * 8],
]) {
  const net = HeatFlow.network({
    grid: strip('01', wall + '2'),
    rooms: [room('a'), room('b')],
    losses: [sink('b', 'right', 3)],
    settings: SETTINGS,
  });
  const s = net.steady([{room: 'a', temp: 70}], 0),
    f = net.flows(s);
  near(s.means.b, (70 * g) / (g + 3), 1e-9, 'the unheated room by hand');
  near(f.a.to.b, f.b.out.walls, 1e-9, 'what the first room gives, the second loses');
  near(s.heat.a, f.a.to.b, 1e-9, 'and the first must make');
}
// ---- floors: the ceiling couples a room to the one above, and an open stairwell does it better ----
for (const [stairs, u] of [
  [false, 0.2],
  [true, 1],
]) {
  const grid = strip('0');
  grid.levels[2] = {rooms: ['1'], right: ['2'], back: ['2']};
  const net = HeatFlow.network({
    grid,
    rooms: [room('down'), room('up', {stairs, spread: {ceiling: 0.5}})],
    losses: [],
    settings: SETTINGS,
  });
  near(net.steady([{room: 'down', temp: 60}], 0).means.up, (60 * u) / (u + 0.5), 1e-9, 'the room above by hand');
}
console.log('PASS: the solver matches a slab, two rooms in series and two floors worked by hand');

// ---- the house ----
const {evalCode, simulate} = loadApp();
simulate();
const J = s => JSON.parse(evalCode('JSON.stringify(' + s + ')'));
const reset = () =>
  evalCode(
    `mode='demo';model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();houseChoice={...houseSnaps.envelope.data.base};renoMoves={};houseSupply=null;emitterDraft=null`,
  );
const books = call =>
  J(
    `(()=>{const s=${call},f=s.net.flows(s);return {heat:s.heat,means:s.means,out:Object.fromEntries(Object.entries(f).map(([k,r])=>[k,Object.values(r.out).reduce((a,b)=>a+b,0)])),to:Object.fromEntries(Object.entries(f).map(([k,r])=>[k,Object.values(r.to).reduce((a,b)=>a+b,0)]))}})()`,
  );
reset();
for (const call of ["coldestDay('current')", "coldestDay('renovated')", 'heatNow()']) {
  const b = books(call),
    rooms = Object.keys(b.out);
  for (const id of rooms) near(b.heat[id] || 0, b.out[id] + b.to[id], 1e-4, `${call} ${id}: in equals out`);
  const sum = o => Object.values(o).reduce((a, x) => a + x, 0);
  near(sum(b.heat), sum(b.out), 1e-3, call + ': the house loses what its emitters give');
  const [lo, hi] = call === 'heatNow()' ? [J('outdoorNow()'), 75] : [0, 68.5];
  for (const id of rooms) assert.ok(b.means[id] > lo && b.means[id] < hi, `${call} ${id} at ${b.means[id]}°`);
}
console.log('PASS: every room balances to the last Btu in both houses, on the coldest day and now');

// every wall strip and window has one room behind it, and together they are the house above grade
for (const phase of ['current', 'renovated']) {
  const parts = J(`envelopeParts('${phase}').map(p=>[p.key,p.boundary,p.ua])`),
    all = J(
      `hEnv().phases['${phase}'].elements.filter(e=>/^(masonry|wood|sunroom|window|door):/.test(e.key)&&!e.key.includes('basement')).reduce((a,e)=>a+pickValue(e).ua,0)`,
    ),
    sum = parts.reduce((a, p) => a + p[2], 0);
  assert.ok(
    sum <= all * 1.005 && sum >= 0.95 * all,
    `${phase}: rooms take ${sum.toFixed(0)} of ${all.toFixed(0)} Btu/h·°F`,
  );
}
console.log('PASS: the rooms take the walls, windows and doors of the house above grade');

// ---- sensors: a reading holds at its place, and moving it changes the answer around it ----
reset();
const THERM = 'therm_living',
  place = (id, x, d, floor = 1) => evalCode(`asset('${id}').meta.plan={floor:${floor},x_ft:${x},d_ft:${d}}`),
  at = (r, x, d) => J(`(()=>{const s=heatNow();return s.net.read(s.field,'${r}',{x:${x},d:${d}})})()`),
  reading = J(`val(temperatureSensors().find(s=>s.asset.id==='${THERM}').signalId)`);
near(J('heatNow().means.living'), reading, 1e-6, 'an unplaced thermostat reads the average');
place(THERM, 27, 12);
near(at('living', 27, 12), reading, 1e-6, 'a placed one reads its own spot');
assert.ok(J('heatNow().means.living') > reading, 'by a cold wall, the rest of the room is warmer than it reads');
const before = J('heatNow().means');
evalCode(
  `model.assets.push({id:'sensor_1',name:'Bath',kind:'sensor',meta:{plan:{floor:2,x_ft:16,d_ft:47}}});model.signals.push({id:'s1',asset_id:'sensor_1',zone_id:null,data_type:'number',unit:'°F',meta:{role:'temperature'}});mock.s1=55`,
);
const after = J('heatNow().means');
near(at('bath2', 16, 47), 55, 1e-6, 'a sensor in a room with no thermostat holds there');
assert.ok(after.hall2 < before.hall2 - 0.1, 'and cools the hall next to it');
near(after.front_bed, before.front_bed, 1e-6, 'while a room with its own reading keeps it');
evalCode(`model.assets.at(-1).meta.plan={floor:1,x_ft:3,d_ft:30};mock.s1=72`);
near(at('living', 3, 30), 72, 1e-6, 'a second sensor in a room holds too');
near(at('living', 27, 12), reading, 1e-6, 'and the thermostat still does');
console.log('PASS: readings hold where their sensors hang, and a new sensor corrects the rooms around it');

// ---- the learner: a published heat loss from live readings replaces the one from the drawings ----
reset();
const plain = J("coldestDay('current').heat"),
  learn = (source, published) =>
    evalCode(
      `houseData.rooms={source:'${source}',data:{rooms:[{id:'bed2',published:${published},ua:{mean:2*roomLoad(roomById('left_bed'),'current').ua}}]}}`,
    );
learn('live', true);
const learned = J("coldestDay('current').heat");
assert.ok(learned.left_bed > 1.6 * plain.left_bed, 'twice the measured loss, about twice the heat');
near(learned.front_bed, plain.front_bed, 0.02 * plain.front_bed, 'the other rooms barely notice');
for (const [source, published] of [
  ['simulation', true],
  ['live', false],
]) {
  learn(source, published);
  near(J("coldestDay('current').heat.left_bed"), plain.left_bed, 1e-6, `${source}, published ${published}: no change`);
}
console.log('PASS: what the learner publishes from live readings sizes the heat map; a simulated learner never does');
