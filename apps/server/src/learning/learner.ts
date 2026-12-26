import type { House } from '@niagara/house';
import type { Traits } from '@niagara/physics';
import type { Signal, Trial, Tuning } from '@niagara/telemetry';
import { LOOK_BACK_DAYS, NEEDED_DAYS, type Outcome } from '@niagara/twin';
import type { Store } from '../database/store.ts';
import type { Tunings } from '../database/tunings.ts';
import type { Log } from '../log.ts';
import type { Job } from './apart.ts';
import { basisOf } from './basis.ts';

type Parts = {
  house: House;
  signals: Signal[];
  store: Store;
  tunings: Tunings;
  tune: (job: Job) => Promise<Outcome>;
  log: Log;
};

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const SHOWN_TRIALS = 30;

const traitsFrom = (trial: Trial | null): Traits =>
  Object.fromEntries((trial?.traits ?? []).map(({ id, value }) => [id, value]));

export type Learner = {
  /** One attempt, if a day has passed since the last. Gives how long to wait before the next, in milliseconds. */
  tryAgain: () => Promise<number>;
  tuning: () => Promise<Tuning>;
};

/** Learns the house from its own readings, once a day. It reads and it remembers; it never touches the equipment. */
export function createLearner({ house, signals, store, tunings, tune, log }: Parts): Learner {
  const basis = basisOf(house);
  let days: Tuning['days'] = null;

  const attempt = async (now: Date): Promise<void> => {
    const to = new Date(Math.floor(now.getTime() / MS_PER_HOUR) * MS_PER_HOUR);
    const from = new Date(to.getTime() - LOOK_BACK_DAYS * MS_PER_DAY);
    const samples = await store.samples(
      signals.map((s) => s.id),
      { from, to },
    );
    const recording = { startMs: from.getTime(), days: LOOK_BACK_DAYS, samples };
    const current = traitsFrom(await tunings.current(basis));
    const outcome = await tune({ houseId: house.id, recording, current });
    days = { usable: outcome.days, needed: NEEDED_DAYS };
    if (outcome.trial) await tunings.save(basis, outcome.trial);
    const { before, after, adopted } = outcome.trial ?? {};
    log.info({ days, before, after, adopted }, 'learned');
  };

  return {
    async tryAgain() {
      try {
        const now = new Date();
        const last = await tunings.lastMadeAt(basis);
        const since = last ? now.getTime() - last.getTime() : MS_PER_DAY;
        if (since < MS_PER_DAY) return MS_PER_DAY - since;
        await attempt(now);
        return MS_PER_DAY;
      } catch (error) {
        log.warn({ error }, 'nothing learned');
        return MS_PER_HOUR;
      }
    },

    async tuning() {
      const [current, trials] = await Promise.all([
        tunings.current(basis),
        tunings.recent(basis, SHOWN_TRIALS),
      ]);
      return { current, trials, days };
    },
  };
}
