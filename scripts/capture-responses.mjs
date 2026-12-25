// Boots the Worker build on in-memory SQLite, performs one mocked Viessmann poll and records real
// API responses. scripts/validate-responses.py checks each body against dist/openapi.json.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, writeFileSync} from 'node:fs';
import {migrations} from './sqlite.mjs';

const db = new DatabaseSync(':memory:');
for (const sql of migrations()) db.exec(sql);
class Prepared {
  constructor(q, p = []) {
    this.q = q;
    this.p = p;
  }
  bind(...p) {
    return new Prepared(this.q, p);
  }
  async first() {
    return db.prepare(this.q).get(...this.p) || null;
  }
  async all() {
    return {results: db.prepare(this.q).all(...this.p)};
  }
  async run() {
    return {meta: {changes: db.prepare(this.q).run(...this.p).changes}};
  }
}
const env = {
  DB: {
    prepare: q => new Prepared(q),
    batch: async ss => {
      db.exec('BEGIN');
      try {
        const r = await Promise.all(ss.map(s => s.run()));
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  },
  TOKEN_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'),
  VIESSMANN_CLIENT_ID: 'test',
  VIESSMANN_INSTALLATION: 'test',
  VIESSMANN_GATEWAY: 'test',
  VIESSMANN_DEVICE: '0',
};
const {default: worker} = await import(
  'data:text/javascript;base64,' + Buffer.from(readFileSync('dist/server/index.js', 'utf8')).toString('base64')
);
const origin = 'https://hydronics.test';
const req = (path, method = 'GET', body) =>
  worker.fetch(
    new Request(origin + path, {
      method,
      ...(body ? {body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}} : {}),
    }),
    env,
  );

globalThis.fetch = async url =>
  url.endsWith('/token')
    ? Response.json({access_token: 'mock', refresh_token: 'mock-r', expires_in: 3600})
    : Response.json({
        data: [
          {feature: 'heating.burners.0', properties: {active: {value: true}}},
          {feature: 'heating.burners.0.modulation', properties: {value: {value: 12.1}}},
          {feature: 'heating.burners.0.statistics', properties: {starts: {value: 780}, hours: {value: 475}}},
          {
            feature: 'heating.boiler.sensors.temperature.commonSupply',
            properties: {value: {value: 40, unit: 'celsius'}},
          },
          {feature: 'heating.sensors.temperature.outside', properties: {value: {value: 4, unit: 'celsius'}}},
        ],
      });
const state = new URL((await req('/api/oauth/start')).headers.get('location')).searchParams.get('state');
await req('/api/oauth/callback?state=' + state + '&code=test');
await req('/api/sources/viessmann/poll', 'POST');

const observations = await (await req('/api/observations?signal_id=boiler.active')).json();
const paths = [
  ['GET', '/api/assets?kind=manifold'],
  ['GET', '/api/analytics_snapshots'],
  ['GET', '/api/analytics_snapshots/envelope'],
  ['GET', '/api/analytics_snapshots/rooms'],
  ['GET', '/api/assets/boiler'],
  ['GET', '/api/ports?asset_id=boiler&per_page=5'],
  ['GET', '/api/connections?kind=supply&per_page=5'],
  ['GET', '/api/rooms/room_living'],
  ['GET', '/api/zones?manifold_id=radman'],
  ['GET', '/api/signals?zone_id=living'],
  ['GET', '/api/sources'],
  ['GET', '/api/circuits/primary'],
  ['GET', '/api/interval_profiles/burner'],
  ['GET', '/api/assets/boiler/signals'],
  ['GET', '/api/observations?signal_id=boiler.active,boiler.modulation'],
  ['GET', '/api/observations/' + encodeURIComponent(observations[0].id)],
  ['GET', '/api/signal_states?signal_id=boiler.active,boiler.modulation,living.temperature'],
  ['GET', '/api/observation_series?signal_id=boiler.modulation&bucket_seconds=120'],
  ['GET', '/api/source_statuses'],
  ['GET', '/api/interval_profiles/burner/summary?hours=24'],
  ['POST', '/api/connections?simulate=true', {from_port_id: 'boiler.supply', to_port_id: 'radpump.in', kind: 'supply'}],
  ['GET', '/api/assets?per_page=500'],
];
const out = [];
for (const [method, path, body] of paths) {
  const r = await req(path, method, body);
  out.push({method, path, status: r.status, body: await r.json()});
}
writeFileSync(process.argv[2] || 'tests/.responses.json', JSON.stringify(out, null, 1));
console.log(`Captured ${out.length} Worker responses`);
