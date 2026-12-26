import type { Signal } from '@niagara/telemetry';
import mqtt from 'mqtt';
import type { Store } from '../database/store.ts';
import type { Health } from '../health.ts';
import type { Log } from '../log.ts';
import { readingFrom } from './readings.ts';

type Parts = {
  url: string;
  username?: string | undefined;
  password?: string | undefined;
  signals: Signal[];
  store: Store;
  health: Health;
  log: Log;
};

/** Listens to the house's own topics and nothing else. It never publishes. Gives a way to stop. */
export function listen({ url, username, password, signals, store, health, log }: Parts) {
  const byTopic = new Map(
    signals.flatMap((s) => (s.source.kind === 'mqtt' ? [[s.source.topic, s] as const] : [])),
  );
  const client = mqtt.connect(url, {
    clientId: 'niagara-collector',
    ...(username ? { username } : {}),
    ...(password ? { password } : {}),
  });

  const receive = async (topic: string, payload: string, retained: boolean) => {
    const signal = byTopic.get(topic);
    const now = new Date();
    const reading = signal && readingFrom(signal, { payload, retained }, now);
    if (!reading) return;
    await store.save([reading]);
    health.ok('mqtt', now);
  };

  client.on('connect', () => {
    health.ok('mqtt');
    client.subscribe([...byTopic.keys()], { qos: 1 }, (error) => {
      if (error) health.down('mqtt', 'Subscription refused');
    });
  });
  client.on('close', () => health.down('mqtt', 'Disconnected'));
  client.on('error', (error) => {
    log.warn({ source: 'mqtt', problem: error.message }, 'broker error');
    health.down('mqtt', 'Connection refused');
  });
  client.on('message', (topic, payload, { retain }) => {
    receive(topic, payload.toString('utf8'), retain).catch((error: unknown) =>
      log.error({ topic, error }, 'reading not saved'),
    );
  });
  return () => client.endAsync();
}
