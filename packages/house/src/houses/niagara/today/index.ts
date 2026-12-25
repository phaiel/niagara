import type { HouseInput } from '../../../schema/house.ts';
import type { Assumptions } from '../assumptions.ts';
import { attic, basement } from '../buffers.ts';
import { constructions } from '../constructions.ts';
import { firstFloorDoors, firstFloorInside } from '../firstFloor.ts';
import { plant } from '../plant.ts';
import { GAINS, READING, SITE, STAIRWELL } from '../site.ts';
import { firstFloor } from './firstFloor.ts';
import { secondFloor, secondFloorDoors, secondFloorInside } from './secondFloor.ts';

const AIR_CHANGES = 0.6; // assumed until a blower-door test: Manual J puts a loose house at 0.66

export const today = (choice: Assumptions): HouseInput => ({
  id: 'today',
  name: '2166 Niagara',
  built: true,
  site: SITE,
  floors: [
    {
      level: 1,
      name: 'First floor',
      ceilingFt: 8.5,
      inside: [firstFloorInside, [14.69, 0.47, 27.6, 9.2]],
    },
    { level: 2, name: 'Second floor', ceilingFt: 7.5, inside: secondFloorInside },
  ],
  airChanges: AIR_CHANGES,
  gains: GAINS,
  reading: READING,
  constructions: constructions(choice),
  areas: [...firstFloor, ...secondFloor, basement(choice, AIR_CHANGES), attic(442, 342.7)],
  doors: [...firstFloorDoors, ...secondFloorDoors],
  stairwell: STAIRWELL,
  plant,
});
