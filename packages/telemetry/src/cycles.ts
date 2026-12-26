import { MS_PER_SECOND } from '@niagara/basics';
import { z } from 'zod';

/** One burn. `complete` means both its start and its stop were seen, so its length can be trusted. */
export const Cycle = z.object({
  startedAt: z.iso.datetime(),
  stoppedAt: z.iso.datetime().nullable(),
  complete: z.boolean(),
});
export type Cycle = z.infer<typeof Cycle>;

/** The burner as one poll saw it. */
export type BurnerPoll = { at: string; burning: boolean; starts: number | null };

type Step = { cycles: Cycle[]; previous: BurnerPoll | null };

/** Whether the burner did something between two polls that neither of them saw. */
function missedSomething(a: BurnerPoll, b: BurnerPoll, maxGapSeconds: number): boolean {
  if ((Date.parse(b.at) - Date.parse(a.at)) / MS_PER_SECOND > maxGapSeconds) return true;
  if (a.starts === null || b.starts === null) return false;
  const started = b.starts - a.starts;
  const seen = !a.burning && b.burning ? 1 : 0;
  return started !== seen;
}

const closed = (cycles: Cycle[], at: string, complete: boolean): Cycle[] =>
  cycles.map((cycle) =>
    cycle.stoppedAt === null
      ? { ...cycle, stoppedAt: at, complete: cycle.complete && complete }
      : cycle,
  );

function advance({ cycles, previous }: Step, poll: BurnerPoll, maxGapSeconds: number): Cycle[] {
  const open = (complete: boolean): Cycle => ({
    startedAt: poll.at,
    stoppedAt: null,
    complete,
  });
  if (!previous || missedSomething(previous, poll, maxGapSeconds)) {
    const ended = closed(cycles, poll.at, false);
    return poll.burning ? [...ended, open(false)] : ended;
  }
  if (poll.burning === previous.burning) return cycles;
  return poll.burning ? [...cycles, open(true)] : closed(cycles, poll.at, true);
}

/**
 * Burns, from a run of polls in time order. A gap in the polls, or a start counter that disagrees with them, marks the
 * burn on either side as incomplete rather than guessing.
 */
export function cyclesFrom(polls: BurnerPoll[], maxGapSeconds: number): Cycle[] {
  const seed: Step = { cycles: [], previous: null };
  return polls.reduce<Step>(
    (step, poll) => ({ cycles: advance(step, poll, maxGapSeconds), previous: poll }),
    seed,
  ).cycles;
}
