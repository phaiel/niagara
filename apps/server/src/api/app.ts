import { serveStatic } from '@hono/node-server/serve-static';
import { OpenAPIHono } from '@hono/zod-openapi';
import { MS_PER_HOUR, SECONDS_PER_HOUR } from '@niagara/basics';
import { BOILER, cyclesFrom, type Signal } from '@niagara/telemetry';
import { compress } from 'hono/compress';
import { secureHeaders } from 'hono/secure-headers';
import type { Store } from '../database/store.ts';
import type { Health } from '../health.ts';
import type { Learner } from '../learning/learner.ts';
import type { Log } from '../log.ts';
import { cyclesRoute, eventsRoute, historyRoute, latestRoute, tuningRoute } from './routes.ts';

type Parts = {
  store: Store;
  learner: Pick<Learner, 'tuning'>;
  health: Health;
  signals: Signal[];
  log: Log;
  webRoot: string;
};

/** Enough points for a chart as wide as a screen. */
const POINTS_PER_SERIES = 600;
const MIN_BUCKET_SECONDS = 60;
/** Two polls further apart than this may hide a burn. */
const MAX_POLL_GAP_SECONDS = 300;

const HTTP = { ok: 200, badRequest: 400, notFound: 404, serverError: 500 } as const;

const hoursAgo = (hours: number, now: Date) => new Date(now.getTime() - hours * MS_PER_HOUR);

export function createApp({ store, learner, health, signals, log, webRoot }: Parts) {
  const known = new Set(signals.map((s) => s.id));
  const onOff = signals.filter((s) => s.unit === null).map((s) => s.id);

  const app = new OpenAPIHono({
    defaultHook: (result, c) => {
      if (result.success) return;
      const message = result.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
      return c.json({ message }, HTTP.badRequest);
    },
  });
  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'] },
    }),
  );
  app.use(compress());

  app.openapi(latestRoute, async (c) =>
    c.json({ readings: await store.latest([...known]), sources: health.all() }, HTTP.ok),
  );

  app.openapi(historyRoute, async (c) => {
    const { signals: wanted, hours } = c.req.valid('query');
    const unknown = wanted.filter((id) => !known.has(id));
    if (unknown.length)
      return c.json({ message: `Unknown signals: ${unknown.join(', ')}` }, HTTP.badRequest);
    const to = new Date();
    const bucketSeconds = Math.max(
      MIN_BUCKET_SECONDS,
      Math.ceil((hours * SECONDS_PER_HOUR) / POINTS_PER_SERIES),
    );
    const series = await store.history(wanted, { from: hoursAgo(hours, to), to, bucketSeconds });
    return c.json({ bucketSeconds, series }, HTTP.ok);
  });

  app.openapi(eventsRoute, async (c) =>
    c.json({ events: await store.events(onOff, c.req.valid('query').limit) }, HTTP.ok),
  );

  app.openapi(cyclesRoute, async (c) => {
    const since = hoursAgo(c.req.valid('query').hours, new Date());
    const polls = await store.burnerPolls(BOILER, since);
    return c.json({ cycles: cyclesFrom(polls, MAX_POLL_GAP_SECONDS) }, HTTP.ok);
  });

  app.openapi(tuningRoute, async (c) => c.json(await learner.tuning(), HTTP.ok));

  app.doc31('/api/openapi.json', {
    openapi: '3.1.0',
    info: { title: 'Niagara', version: '1', description: 'Read-only data for one house.' },
  });
  app.get('/healthz', async (c) => {
    await store.latest([]);
    return c.text('ok');
  });
  app.all('/api/*', (c) => c.json({ message: 'No such resource' }, HTTP.notFound));
  app.use('*', serveStatic({ root: webRoot }));
  app.get('*', serveStatic({ root: webRoot, path: 'index.html' }));

  app.onError((error, c) => {
    log.error({ path: c.req.path, error }, 'request failed');
    return c.json({ message: 'Something went wrong here' }, HTTP.serverError);
  });
  return app;
}
