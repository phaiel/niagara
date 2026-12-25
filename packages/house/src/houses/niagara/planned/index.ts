import type { HouseInput } from '../../../schema/house.ts';
import type { Assumptions } from '../assumptions.ts';
import { attic, basement } from '../buffers.ts';
import { constructions } from '../constructions.ts';
import { firstFloorDoors, firstFloorInside } from '../firstFloor.ts';
import { door } from '../parts.ts';
import { today } from '../today/index.ts';
import { firstFloor } from './firstFloor.ts';
import { secondFloor, secondFloorDoors, secondFloorInside } from './secondFloor.ts';

const AIR_CHANGES = 0.35; // assumed: Manual J's average house

export const planned = (choice: Assumptions): HouseInput => ({
  ...today(choice),
  id: 'planned',
  name: 'Planned',
  built: false,
  reading: null,
  floors: [
    {
      level: 1,
      name: 'First floor',
      ceilingFt: 8.5,
      inside: [firstFloorInside, [14.75, 0.47, 27.5, 9.2]],
    },
    { level: 2, name: 'Second floor', ceilingFt: 7.5, inside: secondFloorInside },
  ],
  airChanges: AIR_CHANGES,
  constructions: constructions({ ...choice, atticInsulation: 'r30' }),
  areas: [...firstFloor, ...secondFloor, basement(choice, AIR_CHANGES), attic(430, 342.7)],
  doors: [
    ...firstFloorDoors,
    door(
      1,
      ['entry', 'tv_room'],
      [
        [18.7, 0.47],
        [18.7, 8.65],
      ],
      'open',
    ),
    door(
      1,
      ['entry', 'living'],
      [
        [15.6, 9.2],
        [18.6, 9.2],
      ],
      'open',
    ),
    ...secondFloorDoors,
  ],
});
