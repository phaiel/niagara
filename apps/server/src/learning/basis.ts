import { createHash } from 'node:crypto';
import type { House } from '@niagara/house';
import { calibratedModel, traitsOf, worldOf } from '@niagara/physics';

/**
 * Names what a tuning is a correction to: the house as described, the physics it runs on, and the traits it may have. Any
 * change to them changes this, and what was learned before then no longer counts.
 */
export function basisOf(house: House): string {
  const described = JSON.stringify([worldOf(calibratedModel(house)), traitsOf(house)]);
  return createHash('sha256').update(described).digest('hex');
}
