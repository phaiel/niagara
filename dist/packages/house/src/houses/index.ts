import { House } from '../schema/house.ts';
import { ASSUMPTIONS, type Assumptions, BASE } from './niagara/assumptions.ts';
import { planned } from './niagara/planned/index.ts';
import { today } from './niagara/today/index.ts';

/** Every house in the app, under any choice of what nobody has measured. */
export const houses = (choice: Partial<Assumptions> = {}): House[] =>
  [today, planned].map((house) => House.parse(house({ ...BASE, ...choice })));

export { ASSUMPTIONS, type Assumptions };
