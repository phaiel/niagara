import type { AreaInput } from '../../../schema/area.ts';
import { firstFloor as shared } from '../firstFloor.ts';
import { livingBase, livingSides } from '../livingArea.ts';
import { atticCeiling, foamRoof, outsideDoor, overBasement, wall, window } from '../parts.ts';

const level = 1;
const overVoid = (ft2: number) =>
  ({ kind: 'floor', construction: 'new_porch_floor', ft2 }) as const;

const living: AreaInput = {
  ...livingBase,
  walls: [
    wall({ side: 'front', line: 9, span: [0, 29] }, 5, 'brick', {
      openings: [window('Living, front', 7.75, 9.5, 4.8)],
    }),
    ...livingSides,
  ],
  surfaces: [overBasement, foamRoof(91.3)],
};

/** The old sunroom, inside the house once it is insulated. Neither has an emitter on the drawings. */
const entry: AreaInput = {
  id: 'entry',
  name: 'Entry',
  use: 'passage',
  outline: { level, rects: [[14.75, 0.47, 18.7, 9.2]] },
  rooms: [{ name: 'Entry', level, at: [16.7, 4.9] }],
  walls: [
    wall({ side: 'front', line: 0, span: [14, 19] }, 6.6, 'new_siding'),
    wall({ side: 'left', line: 14.25, span: [0, 9] }, 8.94, 'new_siding', {
      openings: [outsideDoor('Porch door', 3.6, 3)],
    }),
  ],
  surfaces: [overVoid(34.5)],
};
const tvRoom: AreaInput = {
  id: 'tv_room',
  name: 'TV room',
  outline: { level, rects: [[18.7, 0.47, 27.5, 9.2]] },
  rooms: [{ name: 'TV room', level, at: [23.1, 4.9] }],
  walls: [
    wall({ side: 'front', line: 0, span: [19, 28] }, 10.29, 'new_siding', {
      openings: [window('Porch front', 21.5, 9, 4.6)],
    }),
    wall({ side: 'right', line: 28, span: [0, 9] }, 8.75, 'new_siding', {
      openings: [window('Porch side', 3.9, 5.8, 4.8)],
    }),
  ],
  surfaces: [overVoid(76.8), foamRoof(48)],
};

/** The second floor covers more of the rear than it does today. */
const ceilings: Record<string, AreaInput['surfaces']> = {
  rear_room: [overBasement, atticCeiling(26.4)],
  rear_closet: [overBasement, foamRoof(3.1), atticCeiling(0.6)],
};

export const firstFloor = [
  living,
  entry,
  tvRoom,
  ...shared.map((area) => ({ ...area, surfaces: ceilings[area.id] ?? area.surfaces })),
];
