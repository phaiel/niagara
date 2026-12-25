// Hosted prototype: durable SQLite observations; private Site access; no device mutations.
const IAM = 'https://iam.viessmann-climatesolutions.com/idp/v3';
const API = 'https://api.viessmann-climatesolutions.com';
const PERIOD = 120000,
  SERVICE = 'viessmann',
  PRIOR = '2026-12-21T20:04:00Z';
const decoder = new TextDecoder(),
  encoder = new TextEncoder();
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const urlbase = a => b64(a).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const newRand = () => urlbase(crypto.getRandomValues(new Uint8Array(32)));
const iso = t => (t == null ? null : new Date(t).toISOString());
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'},
  });
const redirect = url =>
  new Response(null, {
    status: 303,
    headers: {Location: url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'},
  });
const read = (env, q, ...p) =>
  env.DB.prepare(q)
    .bind(...p)
    .first();
const rows = async (env, q, ...p) =>
  (
    await env.DB.prepare(q)
      .bind(...p)
      .all()
  ).results;
const write = (env, q, ...p) =>
  env.DB.prepare(q)
    .bind(...p)
    .run();

async function cryptKey(env) {
  return crypto.subtle.importKey('raw', unb64(env.TOKEN_ENCRYPTION_KEY), {name: 'AES-GCM'}, false, [
    'encrypt',
    'decrypt',
  ]);
}
async function encrypt(env, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return (
    b64(iv) +
    '.' +
    b64(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await cryptKey(env), encoder.encode(JSON.stringify(value))))
  );
}
async function decrypt(env, record) {
  const [iv, cipher] = record.split('.');
  return JSON.parse(
    decoder.decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: unb64(iv)}, await cryptKey(env), unb64(cipher))),
  );
}
async function tokenExchange(params) {
  const res = await fetch(IAM + '/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json'},
    body: new URLSearchParams(params),
    redirect: 'error',
  });
  if (!res.ok) throw new Error('OAuth token exchange HTTP ' + res.status);
  const data = await res.json();
  if (typeof data.access_token !== 'string') throw new Error('OAuth response missing token');
  return {...data, expires_at: Date.now() + 1000 * (Number(data.expires_in) || 3600)};
}
async function saveCredentials(env, t) {
  await write(
    env,
    'INSERT INTO oauth_credentials(id,encrypted,updated_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET encrypted=excluded.encrypted,updated_at=excluded.updated_at',
    SERVICE,
    await encrypt(env, t),
    Date.now(),
  );
}
async function getCredentials(env) {
  let r = await read(env, 'SELECT encrypted FROM oauth_credentials WHERE id=?', SERVICE);
  return r ? decrypt(env, r.encrypted) : null;
}
async function refresh(env, t) {
  if (!t.refresh_token) throw new Error('Reconnect Viessmann: no refresh token');
  const n = await tokenExchange({
    grant_type: 'refresh_token',
    client_id: env.VIESSMANN_CLIENT_ID,
    refresh_token: t.refresh_token,
  });
  if (!n.refresh_token) n.refresh_token = t.refresh_token;
  await saveCredentials(env, n);
  return n;
}
function configured(env) {
  return Boolean(
    env.TOKEN_ENCRYPTION_KEY &&
    env.VIESSMANN_CLIENT_ID &&
    env.VIESSMANN_INSTALLATION &&
    env.VIESSMANN_GATEWAY &&
    env.VIESSMANN_DEVICE,
  );
}
// OAuth provider authorization is separate from the Site's existing ChatGPT sign-in.
async function startOAuth(req, env, url) {
  if (!configured(env)) return json({error: 'Viessmann configuration incomplete'}, 503);
  const state = newRand(),
    verifier = newRand();
  await write(env, 'DELETE FROM oauth_state WHERE expires < ?', Date.now());
  await write(
    env,
    'INSERT INTO oauth_state(state,verifier_encrypted,expires) VALUES(?,?,?)',
    state,
    await encrypt(env, verifier),
    Date.now() + 600000,
  );
  const challenge = urlbase(await crypto.subtle.digest('SHA-256', encoder.encode(verifier)));
  return redirect(
    IAM +
      '/authorize?' +
      new URLSearchParams({
        client_id: env.VIESSMANN_CLIENT_ID,
        redirect_uri: publicOrigin(env, url) + '/api/oauth/callback',
        response_type: 'code',
        scope: 'IoT openid',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
      }),
  );
}
async function callback(env, url) {
  const state = url.searchParams.get('state'),
    code = url.searchParams.get('code');
  if (!state || !code) return redirect('/?oauth=denied#integrations');
  const row = await read(
    env,
    'DELETE FROM oauth_state WHERE state=? AND expires>? RETURNING verifier_encrypted',
    state,
    Date.now(),
  );
  if (!row) return redirect('/?oauth=invalid#integrations');
  try {
    const t = await tokenExchange({
      grant_type: 'authorization_code',
      client_id: env.VIESSMANN_CLIENT_ID,
      redirect_uri: publicOrigin(env, url) + '/api/oauth/callback',
      code,
      code_verifier: await decrypt(env, row.verifier_encrypted),
    });
    await saveCredentials(env, t);
    await write(
      env,
      'INSERT INTO source_status(id,last_error,next_due) VALUES(?,NULL,0) ON CONFLICT(id) DO UPDATE SET last_error=NULL,next_due=0',
      SERVICE,
    );
    return redirect('/?oauth=connected#integrations');
  } catch {
    return redirect('/?oauth=failed#integrations');
  }
}
function valueFor(f, s, p) {
  if (!f || f.properties?.status?.value === 'error' || f.properties?.status?.value === 'notConnected') return null;
  const prop = f.properties?.[p];
  let v = prop?.value;
  if (s.data_type === 'number' && typeof v === 'number') {
    if (prop.unit === 'celsius' && s.unit === '°F') v = v * 1.8 + 32;
    return Number.isFinite(v) ? v : null;
  }
  if (s.data_type === 'boolean' && typeof v === 'boolean') return v;
  return null;
}
function getVal(r) {
  return !r ? null : (r.value_number ?? (r.value_bool == null ? null : Boolean(r.value_bool)) ?? r.value_text ?? null);
}
async function poll(env, model) {
  if (!configured(env)) return {ok: false, error: 'Viessmann configuration incomplete'};
  const at = Date.now();
  let token = await getCredentials(env);
  if (!token) return {ok: false, error: 'Connect Viessmann first'};
  await write(env, 'INSERT OR IGNORE INTO source_status(id,next_due) VALUES(?,0)', SERVICE);
  const lease = await write(
    env,
    'UPDATE source_status SET last_attempt=?,next_due=? WHERE id=? AND next_due<=?',
    at,
    at + PERIOD,
    SERVICE,
    at,
  );
  if (!lease.meta?.changes)
    return {
      ok: true,
      skipped: true,
      next_due: iso((await read(env, 'SELECT next_due FROM source_status WHERE id=?', SERVICE)).next_due),
    };
  try {
    if (token.expires_at <= at + 60000) token = await refresh(env, token);
    const path = `/iot/v2/features/installations/${encodeURIComponent(env.VIESSMANN_INSTALLATION)}/gateways/${encodeURIComponent(env.VIESSMANN_GATEWAY)}/devices/${encodeURIComponent(env.VIESSMANN_DEVICE)}/features`;
    const get = () =>
      fetch(API + path, {
        headers: {Authorization: 'Bearer ' + token.access_token, Accept: 'application/json'},
        redirect: 'error',
      });
    let res = await get();
    if (res.status === 401 && token.refresh_token) {
      token = await refresh(env, token);
      res = await get();
    }
    if (!res.ok) {
      if (res.status === 429) {
        const retry = Number(res.headers.get('Retry-After'));
        await write(
          env,
          'UPDATE source_status SET next_due=? WHERE id=?',
          Date.now() + Math.max(900000, Number.isFinite(retry) ? retry * 1000 : 0),
          SERVICE,
        );
      }
      throw new Error('Viessmann API HTTP ' + res.status);
    }
    const payload = await res.json();
    if (!Array.isArray(payload.data)) throw new Error('Unexpected Viessmann API payload');
    const f = new Map(payload.data.filter(x => x.isEnabled !== false && x.isReady !== false).map(x => [x.feature, x]));
    const prior = await rows(
      env,
      "SELECT o.* FROM observation o JOIN (SELECT signal_id,MAX(time) AS time FROM observation WHERE source_id='viessmann' GROUP BY signal_id) l ON l.signal_id=o.signal_id AND l.time=o.time WHERE o.source_id='viessmann'",
    );
    const prev = new Map(prior.map(x => [x.signal_id, x]));
    const taken = Date.now();
    let statements = [],
      vs = new Map();
    for (const s of model.signals.filter(s => s.source_id === SERVICE)) {
      const [fname, pname] = s.meta.feature.split('|'),
        feature = f.get(fname);
      const v = valueFor(feature, s, pname);
      vs.set(s.id, v);
      statements.push(
        env.DB.prepare(
          'INSERT INTO observation(time,signal_id,source_id,source_time,received_at,value_number,value_bool,value_text,quality) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(time,signal_id,source_id) DO NOTHING',
        ).bind(
          taken,
          s.id,
          SERVICE,
          feature?.timestamp || null,
          taken,
          typeof v === 'number' ? v : null,
          typeof v === 'boolean' ? Number(v) : null,
          null,
          v === null ? 'invalid' : 'good',
        ),
      );
    }
    const evt = (id, kind, before, after, details) =>
      env.DB.prepare('INSERT INTO state_event(time,signal_id,kind,prior,state,details) VALUES(?,?,?,?,?,?)').bind(
        taken,
        id,
        kind,
        JSON.stringify(before),
        JSON.stringify(after),
        JSON.stringify(details),
      );
    for (const spec of model.signals.filter(s => s.source_id === SERVICE && s.data_type === 'boolean')) {
      const pr = prev.get(spec.id),
        before = getVal(pr),
        after = vs.get(spec.id);
      if (typeof before === 'boolean' && typeof after === 'boolean' && before !== after)
        statements.push(
          evt(spec.id, 'transition', before, after, {
            gap: taken - pr.time > spec.expected_seconds * 2500 || pr.quality !== 'good',
          }),
        );
    }
    for (const profile of model.interval_profiles || []) {
      const counter = profile.counter_signal,
        active = profile.state_signal;
      if (!counter || !vs.has(counter)) continue;
      const oldStarts = getVal(prev.get(counter)),
        newStarts = vs.get(counter),
        oldActive = getVal(prev.get(active)),
        newActive = vs.get(active);
      if (typeof oldStarts === 'number' && typeof newStarts === 'number') {
        const d = newStarts - oldStarts;
        if (d < 0 || d > 1 || (d === 1 && oldActive === newActive))
          statements.push(
            evt(counter, d < 0 ? 'counter_reset' : 'unobserved_start', oldStarts, newStarts, {gap: true, delta: d}),
          );
      }
    }
    statements.push(
      env.DB.prepare('UPDATE source_status SET last_ok=?,last_error=NULL WHERE id=?').bind(taken, SERVICE),
    );
    await env.DB.batch(statements);
    return {ok: true, observations: vs.size, time: iso(taken)};
  } catch (err) {
    const msg =
      err.message?.startsWith('OAuth token exchange HTTP') ||
      err.message?.startsWith('Viessmann API HTTP') ||
      err.message?.startsWith('Reconnect')
        ? err.message
        : 'Viessmann polling failed';
    await write(env, 'UPDATE source_status SET last_error=? WHERE id=?', msg, SERVICE);
    return {ok: false, error: msg};
  }
}
async function sourceStatus(env) {
  const s = await read(env, 'SELECT * FROM source_status WHERE id=?', SERVICE),
    cred = await read(env, 'SELECT updated_at FROM oauth_credentials WHERE id=?', SERVICE),
    count = await read(env, 'SELECT COUNT(*) AS count, COUNT(DISTINCT time) AS polls FROM observation');
  return {
    mode: 'live',
    backend: 'hosted-sqlite',
    sources: [
      {id: SERVICE, last_ok: iso(s?.last_ok), last_error: s?.last_error || null, last_contact: iso(s?.last_attempt)},
    ],
    collector: {
      connected: !!cred,
      configured: configured(env),
      poll_interval: 120,
      samples: count.count,
      polls: count.polls,
      next_due: iso(s?.next_due),
      background: false,
    },
  };
}
async function history(env, url, registry) {
  const p = url.searchParams,
    hours = Math.max(1, Math.min(24 * 365, Number(p.get('hours')) || 24)),
    ids = csv(p.get('signals'))
      .filter(x => registry.has(x))
      .slice(0, 20),
    aggregate = p.get('aggregate') || 'avg';
  if (!CONTRACT.aggregates.includes(aggregate)) return {series: {}, aggregate};
  const expr = {
    avg: 'AVG(COALESCE(value_number,value_bool))',
    min: 'MIN(COALESCE(value_number,value_bool))',
    max: 'MAX(COALESCE(value_number,value_bool))',
    count: 'COUNT(COALESCE(value_number,value_bool))',
  }[aggregate];
  if (!expr || !ids.length) return {series: {}, aggregate};
  const end = Date.parse(p.get('to')) || Date.now(),
    begin = Math.max(end - LIM.max_range_days * 86400000, Date.parse(p.get('from')) || end - hours * 3600000);
  const width = Math.max(
    60000,
    Math.ceil((end - begin) / LIM.max_series_buckets_per_signal),
    Math.min(86400000, (Number(p.get('bucket_seconds')) || 0) * 1000),
  );
  const rs = await rows(
    env,
    `SELECT CAST(time / ? AS INTEGER)*? AS bucket,signal_id,${expr} AS value,COUNT(*) AS samples FROM observation WHERE time>=? AND time<=? AND quality IN ('good','estimated') AND signal_id IN (${ids.map(() => '?').join(',')}) GROUP BY bucket,signal_id ORDER BY bucket`,
    width,
    width,
    begin,
    end,
    ...ids,
  );
  const series = {};
  for (const r of rs) (series[r.signal_id] ??= []).push({time: iso(r.bucket), value: r.value, samples: r.samples});
  return {series, bucket_seconds: width / 1000, aggregate, from: iso(begin), to: iso(end)};
}
// Pure, storage-independent burner/pump cycle inference. Shared contract: tests/contract-vectors.json#cycles.
function inferCycles(rs, profile) {
  const {state_signal: active, counter_signal: counter, max_gap_seconds, short_seconds} = profile;
  let old = null,
    start = null,
    oldStarts = null,
    cs = [];
  const pairs = new Map();
  for (const r of [...rs].sort((x, y) => x.time - y.time)) {
    if (!pairs.has(r.time)) pairs.set(r.time, {});
    pairs.get(r.time)[r.signal_id] = r;
  }
  for (const [at, r] of pairs) {
    const av = r[active],
      st = counter ? r[counter] : null,
      a = av?.quality === 'good' ? getVal(av) : null,
      n = st?.quality === 'good' ? getVal(st) : null;
    const delta = typeof n === 'number' && typeof oldStarts === 'number' ? n - oldStarts : null;
    const gap =
      !old ||
      a === null ||
      old.a === null ||
      at - old.at > max_gap_seconds * 1000 ||
      Boolean(counter && (delta === null || delta < 0 || delta > 1 || (delta === 1 && old.a === a)));
    if (gap) {
      if (start) cs.push({...start, stop_time: iso(at), duration_seconds: null, completeness: 'gap'});
      start = a === true ? {start_time: iso(at), completeness: 'partial'} : null;
    } else if (a === true && old.a === false) {
      start = {start_time: iso(at), completeness: 'observed'};
    } else if (a === false && old.a === true && start) {
      cs.push({
        ...start,
        stop_time: iso(at),
        duration_seconds: start.completeness === 'observed' ? (at - Date.parse(start.start_time)) / 1000 : null,
      });
      start = null;
    }
    old = {a, at};
    oldStarts = n;
  }
  if (start) cs.push({...start, stop_time: null, duration_seconds: null});
  const observed = cs.filter(c => c.completeness === 'observed' && c.duration_seconds != null);
  return {
    profile: profile.id,
    cycles: cs.reverse().slice(0, 200),
    summary: {
      count: observed.length,
      avg_minutes: observed.length ? observed.reduce((a, b) => a + b.duration_seconds, 0) / 60 / observed.length : null,
      short_cycles: observed.filter(c => c.duration_seconds < short_seconds).length,
    },
  };
}
async function cycles(env, profileId = 'burner', hours = LIM.max_interval_hours, model) {
  const profile = (model.interval_profiles || []).find(p => p.id === profileId);
  if (!profile) return null;
  const {state_signal: active, counter_signal: counter} = profile,
    ids = [active, ...(counter ? [counter] : [])],
    since =
      Date.now() - Math.max(1, Math.min(LIM.max_interval_hours, Number(hours) || LIM.max_interval_hours)) * 3600000;
  const rs = await rows(
    env,
    `SELECT * FROM observation WHERE time>=? AND signal_id IN (${ids.map(() => '?').join(',')}) ORDER BY time`,
    since,
    ...ids,
  );
  return inferCycles(rs, profile);
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url),
      path = url.pathname;
    try {
      if (path === '/api/oauth/start' && req.method === 'GET') return startOAuth(req, env, url);
      if (path === '/api/oauth/callback' && req.method === 'GET') return callback(env, url);
      if (path.startsWith('/api/')) return await restAPI(req, env, url);
      const asset = ASSETS[path === '/' ? '/index.html' : path];
      return asset
        ? new Response(asset.body, {
            headers: {'Content-Type': asset.type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff'},
          })
        : new Response('Not found', {status: 404});
    } catch (e) {
      return json({error: 'Service temporarily unavailable'}, 503);
    }
  },
};
