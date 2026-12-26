import { Worker } from 'node:worker_threads';
import type { Traits } from '@niagara/physics';
import type { Outcome, Recording } from '@niagara/twin';

/** Everything the tuner needs. It has no database and no network of its own. */
export type Job = { houseId: string; recording: Recording; current: Traits };

/** Tunes on a thread of its own: it takes minutes, and readings keep coming in meanwhile. */
export function tuneApart(job: Job, stopping: AbortSignal): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { workerData: job });
    const stop = () => void worker.terminate();
    stopping.addEventListener('abort', stop, { once: true });
    worker.once('message', resolve);
    worker.once('error', reject);
    // After an answer this changes nothing: a promise settles once.
    worker.once('exit', () => {
      stopping.removeEventListener('abort', stop);
      reject(new Error('The tuner stopped without an answer'));
    });
  });
}
