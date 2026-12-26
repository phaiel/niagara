// The first floor behind the porch, the same in both houses. Outlines: Beegan A1, A2 (project 25-051).
import type { AreaInput } from '../../schema/area.ts';
import type { Rect } from '../../schema/primitives.ts';
import {
  atticCeiling,
  door,
  foamRoof,
  outsideDoor,
  overBasement,
  thermostat,
  unmeasured,
  wall,
  window,
} from './parts.ts';

const level = 1;

const laundry: AreaInput = {
  id: 'laundry',
  name: 'Laundry',
  outline: {
    level,
    rects: [
      [0.74, 34.6, 11.65, 43.35],
      [11.65, 40.7, 12.6, 43.35],
      [0.74, 43.35, 12.6, 49.77],
    ],
  },
  rooms: [
    { name: 'Laundry', level, at: [7, 38] },
    { name: 'Back entry', level, at: [10, 46.6] },
  ],
  walls: [
    wall({ side: 'back', line: 50.5, span: [0, 13] }, 9.26, 'brick', {
      openings: [window('Back stair', 3.7, 2.46, 4.4), outsideDoor('Rear door', 9.5, 2.57)],
    }),
    wall({ side: 'left', line: 0, span: [35, 51] }, 8.91, 'brick', {
      openings: [window('Laundry', 38.4, 2.4, 3.4), outsideDoor('Side door', 45.45, 2.3)],
    }),
  ],
  surfaces: [
    overBasement,
    foamRoof(3.3),
    { kind: 'ceiling', construction: 'batt_ceiling', ft2: 35.1, beyond: 'attic' },
  ],
  thermostat: thermostat('laundry', 'Laundry', 'underfloor'),
  emitters: [
    {
      kind: 'floor',
      id: 'laundry_floor',
      name: 'Warmboard',
      valve: 'laundry_valve',
      build: 'warmboard',
      tubesAlong: 'depth',
      // Edge to edge, under the cabinets and machines, up to the stairs.
      panels: [
        [0.74, 34.6, 11.65, 43.35],
        [11.65, 40.7, 12.6, 43.35],
        [0.74, 43.35, 12.6, 43.65],
        [6.65, 43.65, 12.6, 46.67],
        [8.28, 46.67, 12.6, 49.77],
      ],
      open: [
        [3.02, 35.41, 11.64, 40.13],
        [7.77, 34.8, 11.64, 35.41],
        [7.34, 40.13, 11.64, 43.3],
        [11.64, 40.89, 12.59, 43.3],
        [8.28, 43.3, 12.59, 43.65],
        [6.65, 43.65, 12.59, 46.67],
        [8.28, 46.67, 12.59, 49.77],
      ],
    },
  ],
  drawing: {
    walls: [
      [
        [0.74, 43.32],
        [8.11, 43.32],
      ],
    ],
    fixtures: [
      [
        [2.53, 35.32],
        [2.53, 40.17],
        [0.74, 40.17],
      ],
      [
        [0.74, 46.67],
        [8.28, 46.67],
        [8.28, 49.77],
      ],
      [
        [6.65, 43.65],
        [6.65, 46.67],
      ],
      ...[5.77, 4.89, 4.01, 3.13, 2.25, 1.37].map((x): [number, number][] => [
        [x, 43.65],
        [x, 46.67],
      ]),
      ...[7.4, 6.52, 5.64, 4.76, 3.88, 3, 2.12, 1.24].map((x): [number, number][] => [
        [x, 46.67],
        [x, 49.77],
      ]),
    ],
  },
};

const bath: AreaInput = {
  id: 'first_bath',
  name: 'First-floor bath',
  outline: { level, rects: [[12.6, 40.45, 18.5, 49.77]] },
  rooms: [{ name: 'Bath', level, at: [15.55, 45.1] }],
  walls: [
    wall({ side: 'back', line: 50.5, span: [13, 19] }, 9.23, 'brick', {
      openings: [window('First-floor bath', 15.45, 2.57, 1.5)],
    }),
  ],
  surfaces: [overBasement],
  thermostat: thermostat('first_bath', 'First-floor bath', 'underfloor'),
  emitters: [
    {
      kind: 'floor',
      id: 'first_bath_floor',
      name: 'Mortar bed',
      valve: 'first_bath_valve',
      build: 'mortar_bed',
      tubesAlong: 'width',
      panels: [[12.6, 40.45, 18.5, 47.64]], // everywhere but the tub
    },
  ],
  drawing: {
    fixtures: [
      [
        [12.96, 47.64],
        [17.68, 47.64],
        [17.68, 49.64],
        [12.96, 49.64],
        [12.96, 47.64],
      ],
      [
        [14.36, 41.15],
        [14.36, 43.96],
      ],
      [
        [12.96, 44.9],
        [14.8, 44.9],
        [14.8, 46.15],
        [12.96, 46.15],
      ],
    ],
  },
};

const rearRoom: AreaInput = {
  id: 'rear_room',
  name: 'Rear room',
  use: 'sleeping',
  outline: { level, rects: [[18.5, 37.5, 28, 49.77]] },
  rooms: [{ name: 'Rear room', level, at: [23.25, 43.2] }],
  walls: [
    wall({ side: 'back', line: 50.5, span: [19, 29] }, 8.93, 'brick', {
      openings: [window('Rear room, back', 20.23, 2.46, 4.5)],
    }),
    wall({ side: 'right', line: 28.75, span: [37, 51] }, 8.3, 'brick', {
      openings: [window('Rear room, right', 38.65, 2.3, 4.7)],
    }),
  ],
  surfaces: [overBasement, atticCeiling(90.8)],
  thermostat: thermostat('rear_room', 'Rear room', 'cast_iron'),
  emitters: [unmeasured('rear_room', 'right', [27.4, 43], 2.7)],
};

const closets: AreaInput[] = [
  {
    id: 'rear_closet',
    name: 'Rear closet',
    use: 'storage',
    outline: { level, rects: [[25.5, 34.6, 28, 37.5]] },
    rooms: [{ name: 'Closet', level, at: [26.75, 36] }],
    walls: [wall({ side: 'right', line: 28.75, span: [35, 37] }, 8.66, 'brick')],
    surfaces: [overBasement, foamRoof(3.1), atticCeiling(0.75)],
  },
  {
    id: 'first_hall',
    name: 'First-floor hall',
    use: 'passage',
    outline: {
      level,
      rects: [
        [11.65, 34.6, 18.5, 40.45],
        [11.65, 40.45, 12.6, 40.7],
      ],
    },
    rooms: [{ name: 'Hall', level, at: [15, 37.6] }],
    surfaces: [overBasement],
  },
  {
    id: 'coat_closet',
    name: 'Closet 1',
    use: 'storage',
    outline: { level, rects: [[18.5, 34.6, 21.85, 37.5]] },
    rooms: [{ name: 'Closet', level, at: [20.2, 36] }],
    surfaces: [overBasement],
  },
  {
    id: 'fridge',
    name: 'Fridge',
    use: 'storage',
    outline: { level, rects: [[21.85, 34.6, 25.5, 37.5]] },
    rooms: [{ name: 'Fridge', level, at: [23.7, 36] }],
    surfaces: [overBasement],
  },
];

export const firstFloor = [laundry, bath, rearRoom, ...closets];

/** Everything inside the brick walls. */
export const firstFloorInside: Rect = [0.74, 9.2, 28, 49.77];

export const firstFloorDoors = [
  door(
    level,
    ['first_hall', 'rear_room'],
    [
      [18.5, 37.71],
      [18.5, 40.7],
    ],
    'closed',
  ),
  door(
    level,
    ['living', 'laundry'],
    [
      [7.5, 34.6],
      [11.5, 34.6],
    ],
    'open',
  ),
  door(
    level,
    ['living', 'first_hall'],
    [
      [11.65, 34.6],
      [14.84, 34.6],
    ],
    'open',
  ),
  door(
    level,
    ['living', 'coat_closet'],
    [
      [18.5, 34.6],
      [21.85, 34.6],
    ],
    'closed',
  ),
  door(
    level,
    ['living', 'fridge'],
    [
      [22.07, 34.6],
      [25.21, 34.6],
    ],
    'open',
  ),
  door(
    level,
    ['rear_closet', 'rear_room'],
    [
      [25.5, 37.5],
      [28, 37.5],
    ],
    'closed',
  ),
  door(
    level,
    ['first_hall', 'first_bath'],
    [
      [15.4, 40.45],
      [18.44, 40.45],
    ],
    'open',
  ),
];
