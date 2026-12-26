import { serve } from '@hono/node-server';
import { type House, houses } from '@niagara/house';
import { deriveHeat, type Signal, signalsOf } from '@niagara/telemetry';
import { createApp } from './api/app.ts';
import { connect } from './database/connect.ts';
import { migrate } from './database/migrate.ts';
import { createStore, type Store } from './database/store.ts';
import { createTunings } from './database/tunings.ts';
import { type Environment, readEnvironment } from './environment.ts';
import { createHealth, type Health } from './health.ts';
import { tuneApart } from './learning/apart.ts';
import { createLearner } from './learning/learner.ts';
import { createLog, type Log } from './log.ts';
import { listen } from './mqtt/collect.ts';
import { repeat } from './schedule.ts';
import { viessmannClient } from './viessmann/client.ts';
import { pollBoiler } from './viessmann/collect.ts';
import { tokenSource } from './viessmann/tokens.ts';
import { weatherClient } from './weather/client.ts';
import { pollWeather } from './weather/collect.ts';

const DERIVE_EVERY_MS = 30_000;
const SHUTDOWN_MS = 10_000;

function builtHouse(): House {
  const house = houses().find((h) => h.built);
  if (!house) throw new Error('No house is built, so there is nothing to monitor');
  return house;
}

type Parts = {
  env: Environment;
  house: House;
  signals: Signal[];
  store: Store;
  health: Health;
  log: Log;
  stopping: AbortSignal;
};

function startBoiler({ env, signals, store, health, log, stopping }: Parts) {
  if (!env.VIESSMANN_CLIENT_ID) return;
  const client = viessmannClient(tokenSource(env.VIESSMANN_TOKEN_FILE, env.VIESSMANN_CLIENT_ID), {
    installation: env.VIESSMANN_INSTALLATION,
    gateway: env.VIESSMANN_GATEWAY,
    device: env.VIESSMANN_DEVICE,
  });
  const everySeconds = env.VIESSMANN_POLL_SECONDS;
  return repeat(pollBoiler({ client, signals, store, health, log, everySeconds }), stopping);
}

function startMqtt({ env, signals, store, health, log }: Parts) {
  if (!env.MQTT_URL) return;
  const { MQTT_URL: url, MQTT_USERNAME: username, MQTT_PASSWORD: password } = env;
  return listen({ url, username, password, signals, store, health, log });
}

function startWeather({ env, house, signals, store, health, log, stopping }: Parts) {
  if (!env.WEATHER) return;
  const client = weatherClient(house.site);
  return repeat(pollWeather({ client, signals, store, health, log }), stopping);
}

function startHeat({ house, signals, store, log, stopping }: Parts) {
  const inputs = signals.filter((s) => s.source.kind === 'mqtt').map((s) => s.id);
  return repeat(async () => {
    try {
      const latest = await store.latest(inputs);
      const newest = new Map(latest.map((r) => [r.signal, r]));
      await store.save(deriveHeat(house, newest, new Date()));
    } catch (error) {
      log.warn({ error }, 'heat not worked out');
    }
    return DERIVE_EVERY_MS;
  }, stopping);
}

async function main() {
  const env = readEnvironment();
  const log = createLog(env.LOG_LEVEL);
  const database = connect(env.DATABASE_URL);
  await migrate(database, log);

  const house = builtHouse();
  const signals = signalsOf(house);
  const stop = new AbortController();
  const parts: Parts = {
    env,
    house,
    signals,
    log,
    store: createStore(database),
    health: createHealth(),
    stopping: stop.signal,
  };
  const learner = createLearner({
    ...parts,
    tunings: createTunings(database),
    tune: (job) => tuneApart(job, stop.signal),
  });
  const loops = [
    startBoiler(parts),
    startWeather(parts),
    startHeat(parts),
    repeat(learner.tryAgain, stop.signal),
  ];
  const stopMqtt = startMqtt(parts);
  const app = createApp({ ...parts, learner, webRoot: env.WEB_ROOT });
  const server = serve({ fetch: app.fetch, port: env.PORT }, ({ port }) =>
    log.info({ port }, 'ready'),
  );

  const shutDown = async (reason: string) => {
    log.info({ reason }, 'stopping');
    setTimeout(() => process.exit(1), SHUTDOWN_MS).unref();
    stop.abort();
    server.close();
    await Promise.allSettled([...loops, stopMqtt?.()]);
    await database.end();
  };
  for (const name of ['SIGINT', 'SIGTERM'] as const) process.once(name, () => void shutDown(name));
}

await main();
