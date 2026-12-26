// The open first-floor room: one thermostat, three radiators.
import type { AreaInput } from '../../schema/area.ts';
import type { Rect } from '../../schema/primitives.ts';
import { thermostat, wall, window } from './parts.ts';

const level = 1;

export const livingBase = {
  id: 'living',
  name: 'Living, dining, kitchen',
  outline: { level, rects: [[0.74, 9.2, 28, 34.6] as Rect] },
  rooms: [
    { name: 'Living room', level, at: [12, 15.6] },
    { name: 'Dining room', level, at: [8.7, 28.2] },
    { name: 'Kitchen', level, at: [23, 28.2] },
  ],
  thermostat: thermostat('living', 'Living area', 'cast_iron'),
  emitters: [
    {
      kind: 'radiator',
      id: 'baseray',
      name: 'Burnham Baseray 9A',
      valve: 'living_valve',
      wall: 'front',
      at: [7.75, 10],
      size: { length: 10, height: 0.82, depth: 0.21 },
      rating: { type: 'per_foot', btuhPerFt: 480, lengthFt: 10, exponent: 1.24 },
    },
    {
      kind: 'radiator',
      id: 'regent',
      name: 'Hudson Reed Regent',
      valve: 'living_valve',
      wall: 'right',
      at: [27.55, 10.5],
      size: { length: 1.54, height: 4.92, depth: 0.33 },
      rating: { type: 'watts', wattsAtDt50: 1355, exponent: 1.35 },
    },
    {
      kind: 'radiator',
      id: 'dining_radiator',
      name: 'American Radiator Co.',
      valve: 'living_valve',
      wall: 'back',
      at: [4.3, 34.1],
      size: { length: 1.67, height: 3.17, depth: 0.96 },
      rating: { type: 'sections', pattern: 'column', count: 4, heightIn: 38, sections: 8 }, // columns, not tubes: assumed
    },
  ],
  drawing: {
    walls: [
      [
        [0.74, 21.68],
        [5.11, 21.68],
      ],
      [
        [18.73, 21.68],
        [28, 21.68],
      ],
    ],
    fixtures: [
      [
        [16.76, 21.68],
        [16.76, 30.36],
        [19.61, 30.36],
        [19.61, 23.84],
        [24.86, 23.84],
        [26.07, 25.05],
        [26.07, 34.24],
      ],
      [
        [26, 26.6],
        [28, 26.6],
      ],
      [
        [26, 29.2],
        [28, 29.2],
      ],
    ],
  },
} satisfies AreaInput;

/** The living area's side walls. Its front differs between the houses. */
export const livingSides = [
  wall({ side: 'left', line: 0, span: [8, 35] }, 7.81, 'brick', {
    openings: [
      window('Living, left front', 11.7, 2.2, 2.3),
      window('Living, left rear', 20.6, 2.2, 2.3),
      window('Dining', 29.2, 6.4, 4.9),
    ],
  }),
  wall({ side: 'right', line: 28.75, span: [9, 35] }, 8.84, 'brick', {
    openings: [
      window('Living, right front', 12.65, 2.3, 4.6),
      window('Living, right rear', 17.15, 2.3, 4.6),
      window('Kitchen front', 23.15, 2.3, 2.8),
      window('Kitchen rear', 30.65, 2.3, 2.8),
    ],
  }),
];
