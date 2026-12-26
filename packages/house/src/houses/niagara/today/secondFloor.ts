// The second floor as it stands. Outlines: Beegan A1. The bedrooms' back wall divides the foam roof from the attic.
import type { AreaInput } from '../../../schema/area.ts';
import type { Rect } from '../../../schema/primitives.ts';
import { atticCeiling, door, foamRoof, wall, window } from '../parts.ts';
import { bedrooms } from './bedrooms.ts';

const level = 2;
const SECOND_FLOOR_FT = 7.5;
const toAttic = { beyond: 'attic' };

const bath: AreaInput = {
  id: 'second_bath',
  name: 'Second-floor bath',
  outline: { level, rects: [[12.9, 43.9, 20.6, 49.77]] },
  rooms: [{ name: 'Bath', level, at: [16.75, 46.8] }],
  walls: [
    wall({ side: 'back', line: 50.5, span: [13, 22] }, 6.88, 'brick', {
      openings: [window('Second-floor bath', 15.71, 2.46, 3.6)],
    }),
    wall(
      { side: 'right', line: 20.6, span: [43.9, 47.66] },
      SECOND_FLOOR_FT,
      'attic_wall',
      toAttic,
    ),
  ],
  surfaces: [atticCeiling(45.2)],
  emitters: [
    {
      kind: 'radiator',
      id: 'second_bath_radiator',
      name: 'Radiator',
      valve: null, // which thermostat runs it is not known yet
      wall: 'back',
      at: [16.9, 49.3],
      size: { length: 2, height: 1.5, depth: 0.6 },
      rating: null,
    },
  ],
};

const stairs: AreaInput = {
  id: 'stairs',
  name: 'Stairs',
  use: 'passage',
  outline: { level, rects: [[0.74, 43.3, 9.5, 49.77]] },
  rooms: [{ name: 'Stairs', level, at: [5.1, 46.5] }],
  walls: [
    wall({ side: 'back', line: 50.5, span: [0, 9] }, 2.23, 'brick'),
    wall({ side: 'front', line: 43.3, span: [0.74, 6.9] }, SECOND_FLOOR_FT, 'attic_wall', toAttic),
    wall({ side: 'back', line: 49.77, span: [0.74, 3.66] }, SECOND_FLOOR_FT, 'attic_wall', toAttic),
    wall({ side: 'left', line: 0.74, span: [43.3, 49.77] }, SECOND_FLOOR_FT, 'attic_wall', toAttic),
  ],
  surfaces: [atticCeiling(56.7)],
  drawing: {
    fixtures: [
      [
        [3.55, 43.3],
        [3.55, 46.65],
        [9.5, 46.65],
      ],
    ],
  },
};

const passages: AreaInput[] = [
  {
    id: 'bedroom_hall',
    name: 'Bedroom hall',
    use: 'passage',
    outline: { level, rects: [[14.6, 23.3, 18.6, 37.2]] },
    rooms: [{ name: 'Hallway', level, at: [16.6, 30.3] }],
    surfaces: [foamRoof(55.6)],
  },
  {
    id: 'second_hall',
    name: 'Second-floor hall',
    use: 'passage',
    outline: {
      level,
      rects: [
        [11.5, 37.2, 20.6, 43.9],
        [10.4, 41, 11.5, 43.3],
        [9.5, 43.3, 11.5, 43.9],
        [9.5, 43.9, 12.9, 49.77],
      ],
    },
    rooms: [{ name: 'Hall', level, at: [16.2, 40.5] }],
    walls: [
      wall({ side: 'back', line: 50.5, span: [9, 13] }, 7.16, 'brick', {
        openings: [window('Second-floor hall', 10.78, 2.46, 4.3)],
      }),
      wall(
        { side: 'right', line: 20.6, span: [38.27, 43.9] },
        SECOND_FLOOR_FT,
        'attic_wall',
        toAttic,
      ),
    ],
    surfaces: [atticCeiling(84.7)],
  },
];

const closets: AreaInput[] = [
  {
    id: 'front_closet_south',
    name: 'Front closet, south',
    use: 'storage',
    outline: { level, rects: [[5.3, 18.4, 11.7, 23.3]] },
    rooms: [{ name: 'Closet', level, at: [8.5, 20.9] }],
    surfaces: [foamRoof(31.4)],
  },
  {
    id: 'front_closet_north',
    name: 'Front closet, north',
    use: 'storage',
    outline: { level, rects: [[21.5, 14.1, 24.4, 23.3]] },
    rooms: [{ name: 'Closet', level, at: [22.9, 18.7] }],
    surfaces: [foamRoof(26.7)],
  },
  {
    id: 'left_closet',
    name: 'Left bedroom closet',
    use: 'storage',
    outline: {
      level,
      rects: [
        [6.5, 37.2, 11.5, 41],
        [6.5, 41, 10.4, 43.3],
      ],
    },
    rooms: [{ name: 'Closet', level, at: [8.8, 39.8] }],
    walls: [
      wall(
        { side: 'left', line: 6.5, span: [39.93, 43.3] },
        SECOND_FLOOR_FT,
        'attic_wall',
        toAttic,
      ),
    ],
    surfaces: [atticCeiling(28)],
  },
];

export const secondFloor = [...bedrooms, bath, stairs, ...passages, ...closets];

export const secondFloorInside: Rect[] = [
  [7.3, 9.57, 21.5, 18.4],
  [5.3, 18.4, 21.5, 23.3],
  [21.5, 14.1, 24.4, 23.3],
  [2, 23.3, 26.8, 37.2],
  [6.5, 37.2, 20.6, 43.3],
  [0.74, 43.3, 20.6, 49.77],
];

export const secondFloorDoors = [
  door(
    level,
    ['front_bedroom', 'front_closet_north'],
    [
      [21.5, 14.4],
      [21.5, 22.9],
    ],
    'closed',
  ),
  door(
    level,
    ['front_closet_south', 'front_bedroom'],
    [
      [11.7, 20.7],
      [11.7, 22.5],
    ],
    'closed',
  ),
  door(
    level,
    ['left_bedroom', 'bedroom_hall'],
    [
      [14.6, 32.32],
      [14.6, 35],
    ],
    'closed',
  ),
  door(
    level,
    ['bedroom_hall', 'right_bedroom'],
    [
      [18.6, 32.4],
      [18.6, 34.92],
    ],
    'closed',
  ),
  door(
    level,
    ['stairs', 'second_hall'],
    [
      [9.5, 43.3],
      [9.5, 49.77],
    ],
    'open',
  ),
  door(
    level,
    ['front_bedroom', 'bedroom_hall'],
    [
      [14.75, 23.3],
      [18.24, 23.3],
    ],
    'closed',
  ),
  door(
    level,
    ['left_bedroom', 'left_closet'],
    [
      [9.4, 37.2],
      [11.5, 37.2],
    ],
    'closed',
  ),
  door(
    level,
    ['bedroom_hall', 'second_hall'],
    [
      [15.35, 37.2],
      [17.85, 37.2],
    ],
    'open',
  ),
  door(
    level,
    ['second_hall', 'second_bath'],
    [
      [14.19, 43.9],
      [16.32, 43.9],
    ],
    'open',
  ),
];
