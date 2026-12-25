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
  opening_discharge: 0.6,
  opening_height_ft: 6.67,
  closed_door_btuh_per_f: 20,
  partition_u: 0.25,
  floor_u: 0.2,
  stairs_width_ft: 3,
  spread_share: 0,
  solve_steps: 60,
  solve_tolerance_f: 1e-9,
};
const strip = (rooms, right = '0'.repeat(rooms.length), doorways = []) => ({
  doorways,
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
const chain = doorways => {
  const net = HeatFlow.network({
      grid: strip('01', '12', doorways),
      rooms: [room('a'), room('b')],
      losses: [sink('b', 'right', 30)],
      settings: SETTINGS,
    }),
    solve = closed => {
      const s = net.steady([{room: 'a', temp: 70}], 0, closed),
        f = net.flows(s);
      near(f.a.to.b, f.b.out.walls, 1e-6, 'what the first room gives, the second loses');
      near(s.heat.a, f.a.to.b, 1e-6, 'and the first must make');
      return {b: s.means.b, through: s.doors[0]?.btuh};
    };
  return solve;
};
const WALL = 0.25 * 8;
near(chain([])([]).b, (70 * WALL) / (WALL + 30), 1e-9, 'through a wall, by hand');
// ---- a doorway: air moves both ways, and its heat grows with the 1.5 power of the difference (Brown and Solvason) ----
{
  const solve = chain([{rooms: ['a', 'b'], level: 1, axis: 'right', across: 0, start: 0, count: 1, width_ft: 2.67}]),
    open = solve([]),
    shut = solve(['a~b']),
    // Q = Cd/3 · ρ cp · W · √(g/T) · (H ΔT)^1.5, in SI and then Btu/h
    law = dT =>
      (0.6 / 3) * 1.2 * 1006 * (2.67 * 0.3048) * Math.sqrt(9.81 / 293) * ((6.67 * 0.3048 * dT) / 1.8) ** 1.5 * 3.412142;
  near(open.through / law(70 - open.b), 1, 0.01, 'the heat through an open doorway');
  near(shut.b, (70 * (WALL + 20)) / (WALL + 20 + 30), 1e-6, 'a closed door leaks a little, by hand');
  assert.ok(open.b > shut.b + 10, 'an open door holds the next room much closer');
}
// ---- floors: the ceiling couples a room to the one above, and an open stairwell does it better, upward only ----
{
  const grid = strip('0');
  grid.levels[2] = {rooms: ['1'], right: ['2'], back: ['2']};
  const upstairs = stairs =>
      HeatFlow.network({
        grid,
        rooms: [room('down', {spread: {ceiling: 0.5}}), room('up', {stairs, spread: {ceiling: 0.5}})],
        losses: [],
        settings: SETTINGS,
      }),
    floor = (60 * 0.2) / (0.2 + 0.5);
  near(upstairs(false).steady([{room: 'down', temp: 60}], 0).means.up, floor, 1e-9, 'the room above by hand');
  assert.ok(upstairs(true).steady([{room: 'down', temp: 60}], 0).means.up > floor + 10, 'warm air climbs the stairs');
  near(upstairs(true).steady([{room: 'up', temp: 60}], 0).means.down, floor, 1e-3, 'and does not come back down');
}
console.log('PASS: the solver matches a slab, rooms in series, doors open and closed, and two floors worked by hand');

// ---- the house ----
const {evalCode, simulate} = loadApp();
simulate();
const J = s => JSON.parse(evalCode('JSON.stringify(' + s + ')'));
const reset = () =>
  evalCode(
    `mode='demo';model=structuredClone(seed);defaultModel=structuredClone(seed);rebuildStores();houseChoice={...houseSnaps.envelope.data.base};doorChoices={};renoMoves={};houseSupply=null;emitterDraft=null`,
  );
const books = call =>
  J(
    `(()=>{const s=${call},f=s.net.flows(s);return {heat:Object.fromEntries(Object.keys(f).map(id=>[id,(s.heat[id]||0)+(s.gains[id]||0)])),means:s.means,out:Object.fromEntries(Object.entries(f).map(([k,r])=>[k,Object.values(r.out).reduce((a,b)=>a+b,0)])),to:Object.fromEntries(Object.entries(f).map(([k,r])=>[k,Object.values(r.to).reduce((a,b)=>a+b,0)]))}})()`,
  );
reset();
for (const call of ["coldestDay('current')", "coldestDay('renovated')", 'heatNow()']) {
  const b = books(call),
    rooms = Object.keys(b.out);
  for (const id of rooms) near(b.heat[id] || 0, b.out[id] + b.to[id], 1e-4, `${call} ${id}: in equals out`);
  const sum = o => Object.values(o).reduce((a, x) => a + x, 0);
  near(sum(b.heat), sum(b.out), 1e-3, call + ': the house loses what its emitters and people give');
  const [lo, hi] = call === 'heatNow()' ? [J('outdoorNow()'), 75] : [-10, 68.5];
  for (const id of rooms.filter(id => id !== 'closet3'))
    assert.ok(b.means[id] > lo && b.means[id] < hi, `${call} ${id} at ${b.means[id]}°`);
}
console.log('PASS: every room balances to the last Btu in both houses, on the coldest day and now');

// every wall strip, window and knee wall has one room behind it, and with the ceilings, their share of the air and the floor over
// the basement the rooms make up the house
for (const phase of ['current', 'renovated']) {
  const rooms = J(`roomsInside('${phase}').map(r=>({id:r.id,...roomLoad(r,'${phase}')}))`),
    sum = f => rooms.reduce((a, r) => a + f(r), 0),
    value = key => J(`pickValue(houseElements('${key}','${phase}')[0])`),
    parts = J(`envelopeParts('${phase}').map(p=>[p.key,p.ua])`).filter(p => !p[0].startsWith('knee_walls')),
    all = J(
      `hEnv().phases['${phase}'].elements.filter(e=>/^(masonry|wood|sunroom|window|door):/.test(e.key)).reduce((a,e)=>a+pickValue(e).ua,0)`,
    ),
    under = kind =>
      J(
        `hEnv().phases['${phase}'].elements.filter(e=>e.name.startsWith('${kind}')).reduce((a,e)=>a+pickValue(e).ua,0)`,
      ),
    walls = parts.reduce((a, p) => a + p[1], 0);
  assert.ok(
    walls <= all * 1.005 && walls >= 0.95 * all,
    `${phase}: rooms take ${walls.toFixed(0)} of ${all.toFixed(0)}`,
  );
  near(
    sum(r => r.ceiling),
    under('ceilings'),
    0.05,
    phase + ': every ceiling under the attic',
  );
  near(
    J(`envelopeParts('${phase}').filter(p=>p.key.startsWith('knee_walls')).reduce((a,p)=>a+p.ua,0)`),
    under('knee walls'),
    0.05,
    phase + ': every knee wall',
  );
  near(sum(r => r.air) / value('air_leakage').ua, 1, 0.1, phase + ': the air of the house; the basement has its own');
  near(
    sum(r => r.floor),
    (phase === 'renovated' ? value('sunroom_floor').ua : 0) +
      value('first_floor').ua * J(`houseCase('${phase}').b.basement`),
    0.1 * value('first_floor').ua,
    phase + ': the floor over the basement, and the porch',
  );
}
{
  const above = J(
      `Object.fromEntries(roomsInside('current').map(r=>[r.id,Object.fromEntries(r.ceilings.map(c=>[c.cover,c.area_ft2]))]))`,
    ),
    perFt2 = id => J(`roomLoad(roomById('${id}'),'current').ceiling`) / J(`rectArea(roomById('${id}').rects_ft)`);
  assert.ok(perFt2('bath2') > 5 * perFt2('front_bed'), 'a bare ceiling loses far more than a foam-insulated roof');
  assert.ok(above.laundry['Vented attic, batts'] > 30 && !above.laundry['Vented attic'], 'the batts cover the laundry');
}
assert.equal(J(`roomLoad(roomById('hall1'),'current').ceiling`), 0, 'no ceiling loss under a heated floor');
assert.ok(J(`roomLoad(roomById('living'),'current').ceiling`) > 0, 'but the living room reaches past the second floor');
console.log('PASS: the rooms take the walls, windows, ceilings and air of the house above the basement');

// ---- doors: bedrooms and closets start closed; opening one warms the cold side, and the choice is kept per house ----
reset();
{
  const laundry = () => J("coldestDay('current',true).means.laundry"),
    hall = () => J("coldestDay('current',true).means.hallway"),
    set = (id, shut) => evalCode(`setDoor('current','${id}',${shut})`),
    [open, cold] = [laundry(), hall()];
  assert.deepEqual(J("closedIn('current')").sort(), [
    'front_bed~front_closet_n',
    'front_bed~hallway',
    'front_closet_s~front_bed',
    'hall1~rear',
    'hallway~right_bed',
    'left_bed~closet4',
    'left_bed~hallway',
    'living~closet1',
    'rear_closet~rear',
  ]);
  set('living~laundry', true);
  assert.ok(laundry() < open - 0.2, 'closing the dining room door costs the laundry some heat');
  set('living~laundry', false);
  near(laundry(), open, 1e-6, 'and opening it brings them back');
  set('left_bed~hallway', false);
  assert.ok(hall() > cold + 1, 'an open bedroom door warms the hall');
  assert.deepEqual(J("closedIn('renovated')").includes('left_bed~hall2'), true, 'the other house keeps its own doors');
}
console.log('PASS: doors start as the plan says, and opening or closing one moves the rooms on both sides');

// ---- what each spot feels: the air and what the spot looks at ----
{
  const feel = {
      sight_rays: 72,
      walls_share: 0.5,
      air_share: 0.5,
      seated_ft: 2,
      inside_film_r: 0.68,
      soften_ft: 0.5,
    },
    N = 12,
    rows = Array.from({length: N}, () => '0'.repeat(N)),
    grid = {
      x0_ft: 0,
      d0_ft: 0,
      cell_ft: 1,
      doorways: [],
      levels: {
        1: {
          rooms: rows,
          right: rows.map(() => '0'.repeat(N - 1) + '2'),
          back: rows.map((_, j) => (j < N - 1 ? '0' : '2').repeat(N)),
        },
      },
    },
    net = HeatFlow.network({
      grid,
      rooms: [room('a')],
      losses: [{room: 'a', side: 'left', u0: 4, u1: 8, ua: 0.5 * 8 * 4, part: 'windows'}],
      settings: {...SETTINGS, ...feel},
    }),
    air = new Float64Array(net.cells).fill(70),
    see = (outdoor, radiators = []) => net.felt({field: air, means: {a: 70}, outdoor}, [], {radiators, floors: []}),
    spot = (f, x, d) => net.read(f, 'a', {x, d});
  for (const v of see(70)) near(v, 70, 1e-9, 'with nothing cold or warm to see, a spot feels its air');
  const cold = see(0);
  assert.ok(
    spot(cold, 1, 6) < spot(cold, 4, 6) && spot(cold, 4, 6) < spot(cold, 11, 6),
    'colder all the way to the window',
  );
  assert.ok(spot(cold, 1, 6) < spot(cold, 1, 11), 'and beside it less than in front of it');
  // By hand: half the view of a spot against the glass is a face at 70 − 0.5·0.68·70, a quarter of what it feels.
  assert.ok(spot(cold, 0.5, 6) > 70 - 0.25 * 0.34 * 70 && spot(cold, 0.5, 6) < 70 - 0.05 * 0.34 * 70);
  const radiator = height_ft => see(70, [{room: 'a', side: 'right', u0: 4, u1: 8, height_ft, temp: 150}]),
    warm = radiator(2.4),
    rise = f => spot(f, 11, 6) - 70;
  near(rise(radiator(4.8)) / rise(warm), 2, 1e-6, 'a radiator twice as tall is felt twice as much');
  assert.ok(
    spot(warm, 11, 6) > spot(warm, 6, 6) + 1 && spot(warm, 6, 6) > spot(warm, 1, 6),
    'a radiator warms what is near it most',
  );
  // Two rooms with an outer wall between them, as the living room and the sunroom: neither colors the other.
  const half = N / 2,
    apart = HeatFlow.network({
      grid: {
        ...grid,
        levels: {
          1: {
            rooms: rows.map(() => '0'.repeat(half) + '1'.repeat(half)),
            right: rows.map(() => '0'.repeat(half - 1) + '2' + '0'.repeat(half - 1) + '2'),
            back: grid.levels[1].back,
          },
        },
      },
      rooms: [room('a'), room('b')],
      losses: [
        {room: 'a', side: 'right', u0: 0, u1: N, ua: 0.5 * 8 * N, part: 'walls', to: 'b'},
        {room: 'b', side: 'right', u0: 0, u1: N, ua: 0.5 * 8 * N, part: 'walls'},
      ],
      settings: {...SETTINGS, ...feel},
    }),
    beside = b => {
      const field = Float64Array.from({length: apart.cells}, (_, k) => (k % N < half ? 70 : b));
      return apart.read(apart.felt({field, means: {a: 70, b}, outdoor: 0}, [], {radiators: [], floors: []}), 'a', {
        x: half - 0.5,
        d: 6,
      });
    };
  near(beside(70), 70, 1e-9, 'a wall to a room as warm costs nothing, whatever it is outdoors');
  assert.ok(
    beside(30) > spot(cold, 0.5, 6) && beside(30) < 70,
    'and a cool one is felt as a cold wall, milder than outdoors',
  );
}
reset();
{
  const jump =
    J(`(()=>{const s=coldestDay('current',true),run=shut=>s.net.felt(s,shut,s.warm),f=run(closedIn('current'));
   let far=0;for(let d=30;d<36;d+=0.5){const a=s.net.read(f,'living',{x:9.5,d:Math.min(d,34.4)});far=Math.max(far,Math.abs(a-s.net.read(f,'living',{x:9.5,d:Math.min(d+0.5,34.4)})))}
   return {far,inside:s.net.read(f,'living',{x:9.5,d:34.4}),beyond:s.net.read(f,'laundry',{x:9.5,d:34.8})}})()`);
  assert.ok(
    jump.far < 0.5 && Math.abs(jump.inside - jump.beyond) < 0.5,
    'the field runs on through an open door without a step',
  );
  const scale = J(
    `(c=>({ends:[0,0.5,1].map(c.read),white:c.of(68),paper:hexRgb(themeColor('--paper'))}))(colorScale(68))`,
  );
  assert.deepEqual(scale.ends, [60, 68, 76], 'colors go by the degree');
  assert.deepEqual(scale.white, scale.paper, 'and white is the target');
}
console.log('PASS: a spot feels the windows, walls and radiators it can see, smoothly, and through open doors');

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
