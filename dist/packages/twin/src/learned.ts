import type { Traits } from '@niagara/physics';
import type { Trial } from '@niagara/telemetry';

/** What a trial learned, as the physics takes it. Before anything is learned, nothing. */
export const traitsLearned = (trial: Trial | null | undefined): Traits =>
  Object.fromEntries((trial?.traits ?? []).map(({ id, value }) => [id, value]));
