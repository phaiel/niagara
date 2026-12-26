import type { AreaInput } from '../../../schema/area.ts';
import { firstFloor as shared } from '../firstFloor.ts';
import { livingBase, livingSides } from '../livingArea.ts';
import { foamRoof, outsideDoor, overBasement, wall, window } from '../parts.ts';

const level = 1;

const living: AreaInput = {
  ...livingBase,
  walls: [
    wall({ side: 'front', line: 9, span: [0, 14] }, 9.12, 'brick', {
      openings: [window('Living, front', 7.75, 9.5, 4.8)],
    }),
    wall({ side: 'front', line: 9, span: [14, 29] }, 7.45, 'brick', {
      beyond: 'sunroom',
      openings: [outsideDoor('Front door', 17.1, 3), window('Living to sunroom', 24, 4, 4.6)],
    }),
    // Above the porch roof.
    wall({ side: 'front', line: 9, span: [14, 29] }, 1.48, 'brick'),
    ...livingSides,
  ],
  surfaces: [overBasement, foamRoof(180.7)],
};

const sunroom: AreaInput = {
  id: 'sunroom',
  name: 'Sunroom',
  kind: 'buffer',
  outline: { level, rects: [[14.69, 0.47, 27.6, 9.2]] },
  rooms: [{ name: 'Sunroom', level, at: [21.1, 4.9] }],
  airCfm: 24.3, // 1.5 air changes an hour
  walls: [
    wall({ side: 'front', line: 0, span: [14, 28] }, 8.14, 'siding', {
      openings: [window('Porch front', 21.5, 9, 4.6)],
    }),
    wall({ side: 'left', line: 14.25, span: [0, 9] }, 8.17, 'siding', {
      openings: [outsideDoor('Porch door', 3.6, 3)],
    }),
    wall({ side: 'right', line: 28, span: [0, 9] }, 8.13, 'siding', {
      openings: [window('Porch side', 3.9, 5.8, 4.8)],
    }),
  ],
  surfaces: [
    { kind: 'ceiling', construction: 'porch_deck', ft2: 121.5 },
    { kind: 'floor', construction: 'porch_deck', ft2: 121.5 },
  ],
};

export const firstFloor = [living, sunroom, ...shared];
