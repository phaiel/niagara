import { MS_PER_SECOND } from '@niagara/basics';
import type { Signal } from '@niagara/telemetry';
import type { Store } from '../database/store.ts';
import type { Health } from '../health.ts';
import type { Log } from '../log.ts';
import { RateLimited, type ViessmannClient } from './client.ts';
import { readingsFrom } from './readings.ts';

type Parts = {
  client: ViessmannClient;
  signals: Signal[];
  store: Store;
  health: Health;
  log: Log;
  everySeconds: number;
};

/** One poll of the boiler. Gives how long to wait before the next, in milliseconds. */
export const pollBoiler =
  ({ client, signals, store, health, log, everySeconds }: Parts) =>
  async (): Promise<number> => {
    try {
      const features = await client.features();
      const at = new Date();
      await store.save(readingsFrom(signals, features, at));
      health.ok('viessmann', at);
      return everySeconds * MS_PER_SECOND;
    } catch (error) {
      const problem = error instanceof Error ? error.message : 'Unknown problem';
      log.warn({ source: 'viessmann', problem }, 'poll failed');
      health.down('viessmann', problem);
      return (error instanceof RateLimited ? error.retrySeconds : everySeconds) * MS_PER_SECOND;
    }
  };
