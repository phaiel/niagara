// The second floor after the renovation. Outlines: Beegan A2 rev 3.
import type { AreaInput } from '../../../schema/area.ts';
import type { Rect } from '../../../schema/primitives.ts';
import { atticCeiling, door, foamRoof, wall, window } from '../parts.ts';
import { plannedBath, plannedBedrooms } from './bedrooms.ts';

const level = 2;
const SECOND_FLOOR_FT = 7.5;
const toAttic = { beyond: 'attic' };

const passages: AreaInput[] = [
  {
    id: 'second_hall',
    name: 'Second-floor hall',
    use: 'passage',
    outline: {
      level,
      rects: [
        [14.6, 23.3, 18.5, 37.2],
        [11.8, 37.2, 17.8, 44],
        [10.5, 41.2, 11.8, 43.3],
        [9.5, 43.3, 11.8, 44],
        [9.5, 44, 12.4, 49.77],
      ],
    },
    rooms: [{ name: 'Hall', level, at: [14.8, 40.6] }],
    walls: [
      wall({ side: 'back', line: 50.5, span: [9, 12] }, 6.73, 'brick', {
        openings: [window('Second-floor hall', 10.78, 2.46, 4.3)],
      }),
    ],
    surfaces: [foamRoof(54.2), atticCeiling(61.9)],
  },
  {
    id: 'stairs',
    name: 'Stairs',
    use: 'passage',
    outline: { level, rects: [[0.74, 43.3, 9.5, 49.77]] },
    rooms: [{ name: 'Stairs', level, at: [5.1, 46.5] }],
    walls: [
      wall({ side: 'back', line: 50.5, span: [0, 9] }, 2.35, 'brick'),
      wall(
        { side: 'front', line: 43.3, span: [0.74, 6.6] },
        SECOND_FLOOR_FT,
        'attic_wall',
        toAttic,
      ),
      wall(
        { side: 'back', line: 49.77, span: [0.74, 3.66] },
        SECOND_FLOOR_FT,
        'attic_wall',
        toAttic,
      ),
      wall(
        { side: 'left', line: 0.74, span: [43.3, 49.77] },
        SECOND_FLOOR_FT,
        'attic_wall',
        toAttic,
      ),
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
  },
];

const closets: AreaInput[] = [
  {
    id: 'left_closet',
    name: 'Left bedroom closet',
    use: 'storage',
    outline: {
      level,
      rects: [
        [6.2, 37.2, 11.8, 41.2],
        [6.2, 41.2, 10.5, 43.3],
      ],
    },
    rooms: [{ name: 'Closet', level, at: [8.8, 39.8] }],
    walls: [
      wall({ side: 'left', line: 6.2, span: [40, 43.3] }, SECOND_FLOOR_FT, 'attic_wall', toAttic),
    ],
    surfaces: [atticCeiling(31.4)],
  },
  {
    id: 'right_closet',
    name: 'Right bedroom closet',
    use: 'storage',
    outline: { level, rects: [[17.8, 37.2, 25.85, 39.9]] },
    rooms: [{ name: 'Closet', level, at: [21.8, 38.5] }],
    walls: [wall({ side: 'right', line: 26.25, span: [37, 40] }, 4.07, 'new_siding')],
    surfaces: [atticCeiling(21.7)],
  },
  {
    id: 'linen',
    name: 'Linen',
    use: 'storage',
    outline: { level, rects: [[17.8, 39.9, 20.2, 44]] },
    rooms: [{ name: 'Linen', level, at: [19, 42] }],
    surfaces: [atticCeiling(9.8)],
  },
  {
    id: 'storage',
    name: 'Storage',
    use: 'storage',
    outline: { level, rects: [[2, 12.4, 7.1, 15.6]] },
    rooms: [{ name: 'Storage', level, at: [4.5, 14] }],
    walls: [
      wall({ side: 'front', line: 12, span: [1, 7] }, 3.81, 'new_siding'),
      wall({ side: 'left', line: 1.5, span: [11, 16] }, 4.44, 'new_siding'),
    ],
    surfaces: [foamRoof(16.3)],
  },
];

export const secondFloor = [...plannedBedrooms, plannedBath, ...passages, ...closets];

export const secondFloorInside: Rect[] = [
  [7.1, 0.47, 22, 11.8],
  [7.1, 11.8, 26.8, 15.6],
  [2, 12.4, 7.1, 15.6],
  [2, 15.6, 26.8, 37.2],
  [6.2, 37.2, 25.85, 43.3],
  [0.74, 43.3, 25.85, 49.77],
];

export const secondFloorDoors = [
  door(
    level,
    ['primary_bedroom', 'primary_bath'],
    [
      [18.5, 16.4],
      [18.5, 19.36],
    ],
    'closed',
  ),
  door(
    level,
    ['walk_in_closet', 'primary_bedroom'],
    [
      [14.6, 17.4],
      [14.6, 20.88],
    ],
    'closed',
  ),
  door(
    level,
    ['left_bedroom', 'second_hall'],
    [
      [14.6, 32.32],
      [14.6, 35],
    ],
    'closed',
  ),
  door(
    level,
    ['second_hall', 'right_bedroom'],
    [
      [18.5, 32.4],
      [18.5, 34.92],
    ],
    'closed',
  ),
  door(
    level,
    ['second_hall', 'right_closet'],
    [
      [17.8, 37.64],
      [17.8, 39.48],
    ],
    'closed',
  ),
  door(
    level,
    ['second_hall', 'linen'],
    [
      [17.8, 40.07],
      [17.8, 43.81],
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
    ['primary_bedroom', 'second_hall'],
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
      [11.8, 37.2],
    ],
    'closed',
  ),
  door(
    level,
    ['right_bedroom', 'right_closet'],
    [
      [19.6, 37.2],
      [22.2, 37.2],
    ],
    'closed',
  ),
  door(
    level,
    ['second_hall', 'second_bath'],
    [
      [15.99, 44],
      [17.57, 44],
    ],
    'open',
  ),
];
