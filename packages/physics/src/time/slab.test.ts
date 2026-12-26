import { HOURS_PER_DAY, mean } from '@niagara/basics';
import { expect, test } from 'vitest';
import { STEP_MIN } from './settings.ts';
import { onTheirOwn, type ReadySlab, readySlab, slabOf } from './slab.ts';

// Walls against answers from outside this project. Units are the standard's: W, m², °C, hours.

const TURN = (2 * Math.PI) / HOURS_PER_DAY;
const stepH = STEP_MIN / 60;

/** ISO 13786:2017, case D.1: 200 mm of concrete. */
const THICKNESS = 0.2;
const CONDUCTIVITY = 1.8;
const concrete = {
  name: 'Concrete',
  r: THICKNESS / CONDUCTIVITY,
  capacity: (2400 * THICKNESS * 1000) / 3600,
};
const ROOM_FILM = 0.13;
const OUTER_FILM = 0.04;

function wall(innerFilmR: number, outerFilmR: number): ReadySlab {
  const ua = 1 / (innerFilmR + concrete.r + outerFilmR);
  const stack = { layers: [concrete], innerFilmR, outerFilmR, ft2: 1, ua };
  return readySlab(slabOf({ from: 0, to: 1 }, stack), stepH);
}

/** Every step of a wall with these temperatures at its ends, starting at zero throughout. */
function* living(slab: ReadySlab, room: (hour: number) => number, outer: (hour: number) => number) {
  let pieces = slab.capacities.map(() => 0);
  for (let i = 1; ; i++) {
    const hour = i * stepH;
    const [a, b] = [room(hour), outer(hour)];
    pieces = onTheirOwn(slab, pieces, [0, 0]).map(
      (own, k) => own + (slab.near[k] ?? 0) * a + (slab.far[k] ?? 0) * b,
    );
    const into = (slab.links[0] ?? 0) * (a - (pieces[0] ?? 0));
    const out = (slab.links.at(-1) ?? 0) * ((pieces.at(-1) ?? 0) - b);
    yield { hour, pieces, into, out };
  }
}

/** Size, and hours ahead of the temperature, of a flow that swings once a day. Taken from the last of ten days. */
function swing(slab: ReadySlab, side: 'room' | 'outer', flow: 'into' | 'out') {
  const still = () => 0;
  const daily = (hour: number) => Math.cos(TURN * hour);
  const run = side === 'room' ? living(slab, daily, still) : living(slab, still, daily);
  let [along, across] = [0, 0];
  for (const { hour, ...flows } of run) {
    if (hour > 9 * HOURS_PER_DAY) {
      along += flows[flow] * Math.cos(TURN * hour);
      across -= flows[flow] * Math.sin(TURN * hour);
    }
    if (hour >= 10 * HOURS_PER_DAY) break;
  }
  const size = (Math.hypot(along, across) * 2 * stepH) / HOURS_PER_DAY;
  return { size, ahead: Math.atan2(across, along) / TURN };
}

const within = (share: number, value: number, reference: number) =>
  expect(Math.abs(value / reference - 1)).toBeLessThan(share);

test("a daily swing goes into and through ISO 13786's concrete wall as the standard says", () => {
  const slab = wall(ROOM_FILM, OUTER_FILM);
  const atRoom = swing(slab, 'room', 'into');
  within(0.02, atRoom.size, 5.7);
  expect(Math.abs(atRoom.ahead - 0.95)).toBeLessThan(0.1);

  const through = swing(slab, 'room', 'out');
  within(0.04, through.size, 1.83);
  expect(Math.abs(through.ahead + 5.68)).toBeLessThan(0.1);

  // Heat into the outer face is heat leaving the wall the other way: half a day round.
  const atOuter = swing(slab, 'outer', 'out');
  within(0.02, atOuter.size, 11.59);
  expect(Math.abs(atOuter.ahead + HOURS_PER_DAY / 2 - 1.87)).toBeLessThan(0.1);
});

/** Average temperature of a plane wall whose two sides are warmed by one degree at once (Carslaw and Jaeger, §3.11). */
function exactAverage(hour: number): number {
  const half = THICKNESS / 2;
  const biot = half / (ROOM_FILM * CONDUCTIVITY);
  const spread = (hour * CONDUCTIVITY * THICKNESS) / concrete.capacity / half ** 2;
  let left = 0;
  for (let n = 0; n < 8; n++) {
    // The root of z·tan(z) = biot in this branch, by halving.
    let [low, high] = [n * Math.PI, (n + 0.5) * Math.PI];
    for (let i = 0; i < 60; i++) {
      const middle = (low + high) / 2;
      if (middle * Math.tan(middle) > biot) high = middle;
      else low = middle;
    }
    const z = low;
    const share = (4 * Math.sin(z)) / (2 * z + Math.sin(2 * z));
    left += share * (Math.sin(z) / z) * Math.exp(-(z ** 2) * spread);
  }
  return 1 - left;
}

test('a wall warmed suddenly follows the exact answer within 1% of the change', () => {
  const slab = wall(ROOM_FILM, ROOM_FILM);
  const one = () => 1;
  for (const { hour, pieces } of living(slab, one, one)) {
    const average = mean(pieces);
    expect(Math.abs(average - exactAverage(hour))).toBeLessThan(0.01);
    if (hour > 2 * HOURS_PER_DAY) break;
  }
});
