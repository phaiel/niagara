import { setTimeout as sleep } from 'node:timers/promises';

/** Runs a task, waits as long as it asks, and runs it again until the signal aborts. Runs never overlap. */
export async function repeat(task: () => Promise<number>, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const waitMs = await task();
    // An aborted wait rejects; the loop condition ends it.
    await sleep(waitMs, undefined, { signal }).catch(() => undefined);
  }
}
