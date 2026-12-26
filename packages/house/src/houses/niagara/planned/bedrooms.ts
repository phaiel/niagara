import type { AreaInput } from '../../../schema/area.ts';
import type { WarmFloor } from '../../../schema/emitter.ts';
import type { Rect } from '../../../schema/primitives.ts';
import { foamRoof, wall, window } from '../parts.ts';
import { bedrooms } from '../today/bedrooms.ts';

const level = 2;

/** Warmboard over the whole room. Its thermostat and valve are not designed yet. */
const warmboard = (area: string, panels: Rect[]): WarmFloor => ({
  kind: 'floor',
  id: `${area}_floor`,
  name: 'Warmboard',
  valve: null,
  build: 'warmboard',
  tubesAlong: 'depth',
  panels,
});

const primary: Record<'bedroom' | 'closet' | 'bath', Rect[]> = {
  bedroom: [
    [7.1, 0.47, 22, 11.8],
    [7.1, 11.8, 18.5, 15.6],
    [14.6, 15.6, 18.5, 23.3],
  ],
  closet: [[2, 15.6, 14.6, 23.3]],
  bath: [[18.5, 11.8, 26.8, 23.3]],
};

const primarySuite: AreaInput[] = [
  {
    id: 'primary_bedroom',
    name: 'Primary bedroom',
    use: 'sleeping',
    outline: { level, rects: primary.bedroom },
    rooms: [{ name: 'Primary bedroom', level, at: [14.4, 6.4] }],
    walls: [
      wall({ side: 'front', line: 0, span: [6, 23] }, 6.25, 'new_siding', {
        openings: [window('Primary bedroom', 14.38, 8, 4)],
      }),
      wall({ side: 'front', line: 12, span: [7, 19] }, 0.92, 'new_siding'),
    ],
    surfaces: [foamRoof(242.2)],
    emitters: [warmboard('primary_bedroom', primary.bedroom)],
  },
  {
    id: 'walk_in_closet',
    name: 'Walk-in closet',
    use: 'storage',
    outline: { level, rects: primary.closet },
    rooms: [{ name: 'Closet', level, at: [8.3, 19.4] }],
    walls: [wall({ side: 'left', line: 1.5, span: [16, 23] }, 5.31, 'new_siding')],
    surfaces: [foamRoof(97)],
    emitters: [warmboard('walk_in_closet', primary.closet)],
  },
  {
    id: 'primary_bath',
    name: 'Primary bath',
    outline: { level, rects: primary.bath },
    rooms: [{ name: 'Bath', level, at: [22.6, 17.5] }],
    walls: [
      wall({ side: 'front', line: 12, span: [19, 28] }, 3.14, 'new_siding'),
      wall({ side: 'right', line: 27.25, span: [11, 23] }, 5.09, 'new_siding', {
        openings: [
          window('Primary bath, front', 17.6, 2.2, 3.5),
          window('Primary bath, rear', 21.4, 2.2, 2.2),
        ],
      }),
    ],
    surfaces: [foamRoof(95.5)],
    emitters: [warmboard('primary_bath', primary.bath)],
  },
];

/** The two dormer bedrooms stay, with their walls insulated and the rooms in front of them heated. */
const kept: Record<string, Partial<AreaInput>> = {
  left_bedroom: {
    walls: [
      wall({ side: 'back', line: 37.75, span: [1, 13] }, 2.65, 'new_siding'),
      wall({ side: 'left', line: 1.5, span: [23, 37] }, 5.27, 'new_siding', {
        openings: [window('Left dormer', 30.5, 8, 3.5)],
      }),
    ],
  },
  right_bedroom: {
    outline: { level, rects: [[18.5, 23.3, 26.8, 37.2]] },
    walls: [
      wall({ side: 'back', line: 37.75, span: [18, 28] }, 0.57, 'new_siding'),
      wall({ side: 'right', line: 27.25, span: [23, 38] }, 5.05, 'new_siding', {
        openings: [window('Right dormer', 30, 8, 3.5)],
      }),
    ],
    surfaces: [foamRoof(115.4)],
  },
};

export const plannedBedrooms = [
  ...primarySuite,
  ...bedrooms.flatMap((area) => (kept[area.id] ? [{ ...area, ...kept[area.id] }] : [])),
];

export const plannedBath: AreaInput = {
  id: 'second_bath',
  name: 'Second-floor bath',
  outline: {
    level,
    rects: [
      [12.4, 44, 20.2, 49.77],
      [20.2, 39.9, 25.85, 49.77],
    ],
  },
  rooms: [{ name: 'Bath', level, at: [23, 44.8] }],
  walls: [
    wall({ side: 'back', line: 50.5, span: [12, 27] }, 5.48, 'brick', {
      openings: [window('Second-floor bath', 15.71, 2.46, 3.6)],
    }),
    wall({ side: 'back', line: 50.5, span: [16, 27] }, 2.12, 'new_siding'),
    wall({ side: 'right', line: 26.25, span: [40, 51] }, 4.45, 'new_siding', {
      openings: [window('Second-floor bath, right', 46.25, 2.5, 2.2)],
    }),
  ],
  surfaces: [{ kind: 'ceiling', construction: 'attic_ceiling', ft2: 100.8, beyond: 'attic' }],
  emitters: [
    warmboard('second_bath', [
      [12.4, 44, 20.2, 49.77],
      [20.2, 39.9, 25.85, 49.77],
    ]),
  ],
};
