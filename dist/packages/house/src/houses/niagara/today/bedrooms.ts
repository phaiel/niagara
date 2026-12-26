import type { AreaInput } from '../../../schema/area.ts';
import { foamRoof, thermostat, unmeasured, wall, window } from '../parts.ts';

const level = 2;

const frontBedroom: AreaInput = {
  id: 'front_bedroom',
  name: 'Front bedroom',
  use: 'sleeping',
  outline: {
    level,
    rects: [
      [7.3, 9.57, 21.5, 18.4],
      [11.7, 18.4, 21.5, 23.3],
    ],
  },
  rooms: [{ name: 'Front bedroom', level, at: [14.4, 16.4] }],
  walls: [
    wall({ side: 'front', line: 9, span: [6, 23] }, 6.36, 'brick', {
      openings: [window('Front bedroom', 14.38, 6, 4)],
    }),
  ],
  surfaces: [foamRoof(173.4)],
  thermostat: thermostat('front_bedroom', 'Front bedroom', 'cast_iron'),
  emitters: [unmeasured('front_bedroom', 'front', [14.4, 10.2], 1.5)],
};

const leftBedroom: AreaInput = {
  id: 'left_bedroom',
  name: 'Left bedroom',
  use: 'sleeping',
  outline: { level, rects: [[2, 23.3, 14.6, 37.2]] },
  rooms: [{ name: 'Left bedroom', level, at: [8.3, 30.8] }],
  walls: [
    wall({ side: 'back', line: 37.75, span: [1, 13] }, 2.58, 'siding'),
    wall({ side: 'front', line: 23.5, span: [1, 13] }, 2.63, 'siding'),
    wall({ side: 'left', line: 1.5, span: [23, 38] }, 5.23, 'siding', {
      openings: [window('Left dormer', 30.5, 8, 3.5)],
    }),
  ],
  surfaces: [foamRoof(175.1)],
  thermostat: thermostat('left_bedroom', 'Left bedroom', 'cast_iron'),
  emitters: [unmeasured('left_bedroom', 'left', [2.6, 30.5], 1.9)],
};

const rightBedroom: AreaInput = {
  id: 'right_bedroom',
  name: 'Right bedroom',
  use: 'sleeping',
  outline: { level, rects: [[18.6, 23.3, 26.8, 37.2]] },
  rooms: [{ name: 'Right bedroom', level, at: [22.4, 30.8] }],
  walls: [
    wall({ side: 'back', line: 37.75, span: [19, 28] }, 3.07, 'siding'),
    wall({ side: 'front', line: 23.5, span: [19, 28] }, 3.09, 'siding'),
    wall({ side: 'right', line: 27.25, span: [23, 38] }, 5.23, 'siding', {
      openings: [window('Right dormer', 30, 8, 3.5)],
    }),
  ],
  surfaces: [foamRoof(114)],
  thermostat: thermostat('right_bedroom', 'Right bedroom', 'cast_iron'),
  emitters: [unmeasured('right_bedroom', 'right', [26.2, 30], 1.5)],
};

export const bedrooms = [frontBedroom, leftBedroom, rightBedroom];
