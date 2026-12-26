import { builtHouse, type House, houses } from '@niagara/house';
import { describe, expect, test } from 'vitest';
import { sunPosition } from './position.ts';
import { STORED, shadeOf, sunlitShare } from './shade.ts';
import { admitted, bearingOf, DARK, onWall, sunlightAt } from './sunlight.ts';

const house = builtHouse();
const { site } = house;
const OPEN = shadeOf('nowhere', 'nothing');

describe('the sun is where pvlib puts it', () => {
  test.each([
    ['2026-01-15T15:00Z', 17.713, 141.76],
    ['2026-01-15T20:30Z', 15.766, 221.706],
    ['2026-03-20T13:00Z', 15.789, 104.516],
    ['2026-06-21T17:30Z', 71.966, 180.632],
    ['2026-06-21T22:00Z', 31.614, 274.546],
    ['2026-10-01T16:00Z', 41.866, 153.813],
    ['2026-12-21T17:30Z', 25.082, 181.15],
    ['2027-02-10T14:15Z', 16.691, 127.532],
  ])('at %s', (at, altitude, azimuth) => {
    const sun = sunPosition(site, Date.parse(at));
    expect(sun.altitude).toBeCloseTo(altitude, 1);
    expect(sun.azimuth).toBeCloseTo(azimuth, 1);
  });
});

test('an open south wall catches what pvlib says: 368.9 W/m² of beam from 500 on a January morning', () => {
  const light = sunlightAt(site, Date.parse('2026-01-15T15:00Z'), {
    directWm2: 500,
    diffuseWm2: 100,
  });
  const left = { bearing: bearingOf(site, 'left'), shade: OPEN };
  const { beam, diffuse } = onWall(light, left, site.groundReflects);
  const wm2 = 1 / 0.317;
  expect(beam * wm2).toBeCloseTo(368.9, 0);
  const flat = 500 * Math.sin((17.713 * Math.PI) / 180) + 100;
  expect(diffuse * wm2).toBeCloseTo(50 + flat * 0.1, 0);
});

test('the sides face where the house does: the street is east, the left side south', () => {
  expect(bearingOf(site, 'front')).toBe(91);
  expect(bearingOf(site, 'left')).toBe(181);
});

test('there is no light from a sun that is down, whatever the weather service says', () => {
  const night = Date.parse('2026-01-15T05:00Z');
  expect(sunlightAt(site, night, { directWm2: 300, diffuseWm2: 50 })).toBe(DARK);
});

test('glass passes less of a slanting beam, and never less than none', () => {
  const through = (slant: number) => admitted({ beam: 100, diffuse: 0, slant });
  expect(through(1)).toBe(100);
  expect(through(0.5)).toBeCloseTo(95);
  expect(through(0.01)).toBe(0);
});

describe('shade', () => {
  /** Every wall and opening that faces outdoors, as `niagara_analytics shade` writes it down. */
  const describedNow = ({ areas }: House) =>
    Object.fromEntries(
      areas.flatMap((area) =>
        area.walls
          .filter((wall) => wall.beyond === 'outdoors')
          .flatMap(({ id, side, line, span, height, openings }) => [
            [`${area.id}.${id}`, [side, line, ...span, height]] as const,
            ...openings.map(
              (o) => [`${area.id}.${id}.${o.id}`, [side, line, o.at, o.width, o.height]] as const,
            ),
          ]),
      ),
    );

  test.each(houses().map((h) => [h.id, h] as const))(
    'was worked out for %s as it is described now; if not, run `python -m niagara_analytics shade`',
    (id, h) => {
      const { faces, surfaces = {} } = STORED[id] ?? {};
      expect(faces).toBe(h.site.frontAzimuth);
      const made = Object.fromEntries(Object.entries(surfaces).map(([key, { of }]) => [key, of]));
      expect(made).toEqual(describedNow(h));
    },
  );

  test('moves smoothly with the sun, through north too', () => {
    const shade = shadeOf('today', 'living.front.window');
    for (let azimuth = 0; azimuth < 360; azimuth += 1) {
      const step =
        sunlitShare(shade, { altitude: 20, azimuth: azimuth + 1 }) -
        sunlitShare(shade, { altitude: 20, azimuth });
      expect(Math.abs(step)).toBeLessThanOrEqual(0.1001);
    }
  });
});
