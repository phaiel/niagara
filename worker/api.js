// Canonical REST serializers and cursor/range contract; no provider credentials leave this layer.
const CONTRACT = JSON.parse(ASSETS['/api-contract.json'].body),
  LIM = CONTRACT.limits;
class ApiError extends Error {
  constructor(code, message, hint, status = 400) {
    super(message);
    Object.assign(this, {code, hint, status});
  }
}
const fail = (code, message, hint, status) => {
  throw new ApiError(code, message, hint, status);
};
const errorResponse = e =>
  json(
    {
      code: e.code || 'service_unavailable',
      message: e.code ? e.message : 'Service temporarily unavailable',
      hint: e.hint || 'Retry with backoff; contact the site administrator if it persists.',
    },
    e.status || 503,
  );
const apiResponse = (value, status = 200, extra = {}) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });
const utf64 = s => urlbase(encoder.encode(s));
const from64 = s =>
  decoder.decode(unb64(s.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (s.length % 4)) % 4)));
const encodeCursor = x => utf64(JSON.stringify(x));
const cursorDecode = s => {
  try {
    return JSON.parse(from64(s));
  } catch {
    fail('invalid_cursor', 'Invalid cursor.', 'Use X-After-Cursor from the previous page.');
  }
};
const scopeOf = (name, p) =>
  JSON.stringify([
    name,
    [...p.entries()]
      .filter(([k]) => !['after_cursor', 'per_page'].includes(k))
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  ]);
const pageContext = (name, p) => {
  const raw = p.get('per_page') ?? String(LIM.default_per_page),
    per = /^\s*[+]?\d+\s*$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(per) || per < 1 || per > LIM.max_per_page)
    fail(
      'invalid_per_page',
      'per_page must be between 1 and ' + LIM.max_per_page + '.',
      'Choose a supported page size.',
    );
  const scope = scopeOf(name, p),
    cursor = p.get('after_cursor') ? cursorDecode(p.get('after_cursor')) : null;
  if (cursor && (cursor.scope !== scope || !Array.isArray(cursor.last) || !Number.isFinite(cursor.anchor)))
    fail('invalid_cursor', 'Cursor does not match this query.', 'Reuse the same filters and ordering.');
  return {per, scope, anchor: cursor?.anchor ?? Date.now(), last: cursor?.last || null};
};
function pageResponse(items, ctx, key) {
  const hasMore = items.length > ctx.per,
    returned = items.slice(0, ctx.per);
  let next = hasMore ? encodeCursor({scope: ctx.scope, anchor: ctx.anchor, last: key(returned.at(-1))}) : '';
  return apiResponse(returned, 200, {'X-After-Cursor': next, 'X-Per-Page': String(ctx.per)});
}
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// Shared numeric grammar (tests/contract-vectors.json): sign, digits, optional fraction and exponent. No hex, separators or Infinity.
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const decimal = v => (typeof v === 'string' && NUMBER.test(v.trim()) ? Number(v) : NaN);
const rangeFields = type => ({
  ...CONTRACT.collections[type].ranges,
  ...(!['observations', 'events'].includes(type) ? {created_at: 'datetime', updated_at: 'datetime'} : {}),
});
function calendarShift(ms, n, unit) {
  const d = new Date(ms);
  if (unit === 'months' || unit === 'years') {
    if (!Number.isInteger(n))
      fail('invalid_range', 'Calendar periods must be whole numbers.', 'Use integer months or years.');
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n * (unit === 'years' ? 12 : 1));
    const max = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, max));
    return d.getTime();
  }
  return ms + n * {seconds: 1000, minutes: 60000, hours: 3600000, days: 86400000, weeks: 604800000}[unit];
}
function parseRange(type, p, anchor) {
  const fields = rangeFields(type),
    conditions = [],
    relative = {};
  for (const [key, v] of p) {
    const m = key.match(/^([a-z_]+)\[([a-z_]+)\](?:\[([a-z_]+)\])?$/);
    if (!m) {
      if (key.includes('[')) fail('invalid_range', 'Malformed range filter: ' + key, 'Use field[operator]=value.');
      continue;
    }
    const [, field, op, sub] = m;
    if (!fields[field] || !CONTRACT.operators.includes(op))
      fail('invalid_range', 'Unsupported range field or operator: ' + key, 'See the OpenAPI ranges for this resource.');
    if (['in_the_last', 'in_the_next', 'before_the_last'].includes(op)) {
      if (fields[field] !== 'datetime' || !['amount', 'unit'].includes(sub))
        fail(
          'invalid_range',
          'Relative range requires datetime and amount/unit.',
          'Use observed_at[in_the_last][amount]=24 and [unit]=hours.',
        );
      (relative[field + '|' + op] ??= {})[sub] = v;
      continue;
    }
    if (sub) fail('invalid_range', 'Unexpected range nesting.', 'Use field[operator]=value.');
    const value = fields[field] === 'datetime' ? Date.parse(v) : decimal(v);
    if (!Number.isFinite(value))
      fail('invalid_range', 'Invalid range value for ' + field, 'Use ISO 8601 dates or finite numbers.');
    conditions.push({field, op, value});
  }
  for (const [key, r] of Object.entries(relative)) {
    const [field, op] = key.split('|'),
      n = decimal(r.amount);
    if (!r.amount || !Number.isFinite(n) || n < 0 || !CONTRACT.relative_units.includes(r.unit))
      fail('invalid_range', 'Invalid relative period.', 'Provide non-negative amount and a documented unit.');
    const boundary = calendarShift(anchor, (op === 'in_the_next' ? 1 : -1) * n, r.unit);
    if (!Number.isFinite(boundary)) fail('invalid_range', 'Relative range overflow.', 'Choose a smaller period.');
    if (op === 'in_the_last') conditions.push({field, op: 'gte', value: boundary}, {field, op: 'lte', value: anchor});
    else if (op === 'in_the_next')
      conditions.push({field, op: 'gte', value: anchor}, {field, op: 'lte', value: boundary});
    else conditions.push({field, op: 'lt', value: boundary});
  }
  return conditions;
}
const ops = {gt: '>', lt: '<', gte: '>=', lte: '<=', eq: '=', not_eq: '!='};
function rangeMatches(r, conditions, type) {
  return conditions.every(({field, op, value}) => {
    const v = r[field];
    if (v == null) return false;
    const a = rangeFields(type)[field] === 'datetime' ? Date.parse(v) : v;
    if (typeof a !== 'number' || !Number.isFinite(a)) return false;
    return {gt: a > value, lt: a < value, gte: a >= value, lte: a <= value, eq: a === value, not_eq: a !== value}[op];
  });
}
function assertParams(type, p, extra = []) {
  const fields = rangeFields(type),
    allowed = new Set([
      'per_page',
      'after_cursor',
      ...CONTRACT.collections[type].filters,
      ...(CONTRACT.relationships[type] ? ['include'] : []),
      ...extra,
    ]);
  for (const [key] of p) {
    if (allowed.has(key)) continue;
    if (/^([a-z_]+)\[([a-z_]+)\](?:\[([a-z_]+)\])?$/.test(key)) {
      const f = key.slice(0, key.indexOf('['));
      if (!fields[f])
        fail(
          'invalid_range',
          'Unsupported range field or operator: ' + key,
          'See the OpenAPI ranges for this resource.',
        );
      continue;
    }
    fail('invalid_parameter', 'Unknown parameter: ' + key, 'Consult /openapi.json for supported filters.');
  }
}
const redact = v =>
  Array.isArray(v)
    ? v.map(redact)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([k]) => !CONTRACT.model.private_fields.includes(k.toLowerCase()))
            .map(([k, x]) => [k, redact(x)]),
        )
      : v;
const safeBinding = b =>
  Object.fromEntries(Object.entries(b || {}).filter(([k]) => CONTRACT.model.binding_fields.includes(k)));
function canonical(collection, r) {
  const {
    meta,
    metadata,
    created_at,
    updated_at,
    from_port,
    to_port,
    state_signal,
    counter_signal,
    context_signal,
    binding,
    ...fields
  } = r;
  return {
    ...redact(fields),
    id: String(r.id),
    object: CONTRACT.collections[collection].object,
    live_mode: false,
    created_at: created_at ?? null,
    updated_at: updated_at ?? null,
    metadata: redact(metadata ?? meta ?? {}),
    ...(from_port !== undefined ? {from_port_id: from_port, to_port_id: to_port} : {}),
    ...(state_signal !== undefined
      ? {
          state_signal_id: state_signal,
          counter_signal_id: counter_signal ?? null,
          context_signal_id: context_signal ?? null,
        }
      : {}),
    ...(binding ? {binding: redact(safeBinding(binding))} : {}),
  };
}
const obsId = r => 'obs_' + encodeCursor([iso(r.time), r.signal_id, r.source_id]);
const serializeObservation = (r, registry) => ({
  id: obsId(r),
  object: 'observation',
  live_mode: true,
  created_at: iso(r.received_at),
  updated_at: iso(r.received_at),
  metadata: {},
  signal_id: r.signal_id,
  source_id: r.source_id,
  observed_at: iso(r.time),
  source_at: r.source_time && Number.isFinite(Date.parse(r.source_time)) ? iso(r.source_time) : null,
  value: getVal(r),
  unit: registry.get(r.signal_id)?.unit ?? null,
  quality: r.quality,
});
const serializeEvent = r => ({
  id: 'evt_' + r.id,
  object: 'event',
  live_mode: true,
  created_at: iso(r.time),
  updated_at: iso(r.time),
  metadata: redact(JSON.parse(r.details || '{}')),
  signal_id: r.signal_id,
  kind: r.kind,
  occurred_at: iso(r.time),
  prior: JSON.parse(r.prior),
  state: JSON.parse(r.state),
});
function relatedValue(r, key) {
  return key.split('.').reduce((v, k) => v?.[k], r);
}
function expand(type, r, p, model) {
  const relations = CONTRACT.relationships[type] || {},
    names = p.has('include') ? csv(p.get('include')) : Object.keys(relations);
  if (names.length === 1 && names[0] === 'none') return r;
  if (names.some(n => !Object.hasOwn(relations, n)))
    fail('invalid_include', 'Unknown relationship.', 'Use include with documented relationship names or none.');
  return {
    ...r,
    ...Object.fromEntries(
      names.map(name => {
        const [target, local, foreign, card] = relations[name],
          value = relatedValue(r, local),
          matches =
            value == null
              ? []
              : (model[target] || [])
                  .map(x => canonical(target, x))
                  .filter(x => relatedValue(x, foreign) === value)
                  .sort((a, b) => compare(b.id, a.id));
        return [name, card === 'many' ? matches : (matches[0] ?? null)];
      }),
    ),
  };
}
function childQuery(type, id, extra, p, model) {
  const rel = CONTRACT.relationships[type]?.[extra];
  if (!rel || rel[3] !== 'many') fail('not_found', 'Unknown child collection.', 'Consult OpenAPI.', 404);
  const parent = (model[type] || []).find(r => r.id === id);
  if (!parent) fail('not_found', 'Parent not found.', 'List the parent resource.', 404);
  const [target, local, foreign] = rel,
    value = relatedValue(canonical(type, parent), local);
  if (p.has(foreign) && p.get(foreign) !== String(value))
    fail('invalid_filter', 'Child collection already scoped to its parent.', 'Remove conflicting parent filter.');
  const q = new URLSearchParams(p);
  q.set(foreign, String(value));
  return listCatalog(target, q, model);
}
function listCatalog(type, p, model) {
  assertParams(type, p);
  const ctx = pageContext(type, p),
    conds = parseRange(type, p, ctx.anchor);
  if (ctx.last && ctx.last.length !== 1) fail('invalid_cursor', 'Invalid resource cursor.', 'Restart pagination.');
  const sorted = (model[type] || [])
    .map(r => canonical(type, r))
    .filter(
      r =>
        CONTRACT.collections[type].filters.every(k => !p.has(k) || csv(p.get(k)).includes(String(r[k]))) &&
        rangeMatches(r, conds, type),
    )
    .sort((a, b) => compare(b.id, a.id))
    .filter(r => !ctx.last || r.id < ctx.last[0]);
  return pageResponse(
    sorted.map(r => expand(type, r, p, model)),
    ctx,
    r => [r.id],
  );
}
async function listTelemetry(env, type, p, registry) {
  assertParams(type, p);
  const ctx = pageContext(type, p),
    conditions = parseRange(type, p, ctx.anchor),
    obs = type === 'observations',
    timeField = obs ? 'observed_at' : 'occurred_at';
  let clauses = [],
    args = [];
  if (!obs) {
    clauses.push('time<=?');
    args.push(ctx.anchor);
  }
  const cols = obs
    ? {observed_at: 'time', created_at: 'received_at', value: 'value_number'}
    : {occurred_at: 'time', created_at: 'time'};
  if (obs) {
    const ids = csv(p.get('signal_id'));
    if (!ids.length || ids.length > LIM.max_signals)
      fail(
        'invalid_signal_filter',
        'Provide 1–20 signal IDs.',
        'Use signal_id=id1,id2; list /signals to discover IDs.',
      );
    const lower = conditions.filter(c => c.field === timeField && ['gt', 'gte', 'eq'].includes(c.op));
    const upper = conditions.filter(c => c.field === timeField && ['lt', 'lte', 'eq'].includes(c.op));
    const max = Math.min(...upper.map(c => c.value), ctx.anchor),
      min = lower.length ? Math.max(...lower.map(c => c.value)) : max - LIM.default_observation_hours * 3600000;
    if (max - min > LIM.max_range_days * 86400000)
      fail('range_too_large', 'Observation range exceeds 365 days.', 'Use smaller windows or series aggregation.');
    clauses.push('time>=?', 'time<=?');
    args.push(min, max);
  }
  for (const k of CONTRACT.collections[type].filters) {
    if (!p.has(k)) continue;
    const values = csv(p.get(k));
    if (!values.length) return pageResponse([], ctx, () => []);
    if (values.length > 20) fail('invalid_filter', 'Too many filter values.', 'Use at most 20 values per filter.');
    clauses.push(k + ' IN (' + values.map(() => '?').join(',') + ')');
    args.push(...values);
  }
  for (const c of conditions) {
    clauses.push(cols[c.field] + ' ' + ops[c.op] + ' ?');
    args.push(c.value);
  }
  if (ctx.last) {
    const expected = obs ? 3 : 2;
    if (ctx.last.length !== expected || !Number.isFinite(ctx.last[0]))
      fail('invalid_cursor', 'Invalid telemetry cursor.', 'Restart pagination.');
    if (obs) {
      clauses.push('(time,signal_id,source_id)<(?,?,?)');
      args.push(...ctx.last);
    } else {
      clauses.push('(time,id)<(?,?)');
      args.push(...ctx.last);
    }
  }
  const table = obs ? 'observation' : 'state_event',
    order = obs ? 'time DESC,signal_id DESC,source_id DESC' : 'time DESC,id DESC';
  const records = await rows(
    env,
    'SELECT * FROM ' +
      table +
      (clauses.length ? ' WHERE ' + clauses.join(' AND ') : '') +
      ' ORDER BY ' +
      order +
      ' LIMIT ?',
    ...args,
    ctx.per + 1,
  );
  const serialized = records.map(r => (obs ? serializeObservation(r, registry) : serializeEvent(r)));
  return pageResponse(serialized, ctx, r =>
    obs ? [Date.parse(r.observed_at), r.signal_id, r.source_id] : [Date.parse(r.occurred_at), Number(r.id.slice(4))],
  );
}
// Behind a proxy the request URL is the proxy's inner address, so PUBLIC_ORIGIN names the address people use.
const publicOrigin = (env, url) => env.PUBLIC_ORIGIN || url.origin;
function assertSameOrigin(req, env, url) {
  const origin = req.headers.get('Origin');
  if (origin && origin !== url.origin && origin !== publicOrigin(env, url))
    fail('origin_rejected', 'Cross-origin request rejected.', 'Use same-origin or authorized service access.', 403);
}
function projectionEnvelope(id, object, fields = {}) {
  return {id, object, live_mode: true, created_at: null, updated_at: null, metadata: {}, ...fields};
}
// Analytics snapshots bundled with the app (dist/analytics/<kind>.json). The hosted site has no learner, so it serves
// only house-model snapshots; simulated ones (<kind>.simulation.json) stay browser-only.
function analyticsSnapshots(id, p) {
  for (const [k] of p) fail('invalid_parameter', 'Unknown analytics parameter: ' + k, 'See OpenAPI.');
  const docs = CONTRACT.snapshots
    .map(k => ASSETS['/analytics/' + k + '.json'])
    .filter(Boolean)
    .map(a => JSON.parse(a.body))
    .filter(d => d.source !== 'simulation');
  const snap = (d, full) =>
    projectionEnvelope(d.kind, 'analytics_snapshot', {
      kind: d.kind,
      source: d.source,
      schema_version: d.schema_version,
      computed_at: d.computed_at,
      updated_at: d.computed_at,
      ...(full ? {data: d.data} : {}),
    });
  if (!id) return apiResponse(docs.map(d => snap(d, false)));
  if (!CONTRACT.snapshots.includes(id))
    fail('not_found', 'Unknown analytics snapshot kind.', 'Use ' + CONTRACT.snapshots.join(', ') + '.', 404);
  const d = docs.find(x => x.kind === id);
  if (!d)
    fail('not_found', 'This snapshot has not been computed yet.', 'Run python -m niagara_analytics snapshot.', 404);
  return apiResponse(snap(d, true));
}
function projectionSignals(p, registry) {
  const ids = [...new Set(csv(p.get('signal_id')))];
  if (!ids.length || ids.length > LIM.max_signals)
    fail('invalid_signal_filter', 'Provide 1–20 signal IDs.', 'Use signal_id=id1,id2.');
  if (ids.some(id => !registry.has(id)))
    fail('not_found', 'Unknown signal ID.', 'List /api/signals to discover valid IDs.', 404);
  return ids;
}
async function observationSeries(env, p, registry) {
  const ids = projectionSignals(p, registry),
    aggregate = p.get('aggregate') || 'avg',
    bucket = Number(p.get('bucket_seconds') || 60);
  if (!CONTRACT.aggregates.includes(aggregate) || !Number.isInteger(bucket) || bucket < 60 || bucket > 86400)
    fail(
      'invalid_aggregation',
      'Invalid aggregate or bucket_seconds.',
      'Use avg/min/max/count and a 60–86400 second bucket.',
    );
  const timeParams = new URLSearchParams([...p.entries()].filter(([k]) => k.startsWith('observed_at[')));
  for (const [k] of p)
    if (!['signal_id', 'aggregate', 'bucket_seconds'].includes(k) && !k.startsWith('observed_at['))
      fail('invalid_parameter', 'Unknown parameter: ' + k, 'See OpenAPI.');
  const now = Date.now(),
    constraints = parseRange('observations', timeParams, now);
  if (constraints.some(c => c.field !== 'observed_at' || !['gte', 'lte', 'eq'].includes(c.op)))
    fail(
      'invalid_range',
      'Series aggregation supports inclusive time bounds only.',
      'Use observed_at[gte], [lte], or [in_the_last].',
    );
  const upper = constraints.filter(c => ['lte', 'eq'].includes(c.op)).map(c => c.value),
    lower = constraints.filter(c => ['gte', 'eq'].includes(c.op)).map(c => c.value),
    end = Math.min(now, ...upper),
    start = lower.length ? Math.max(...lower) : end - 86400000;
  if (start > end) return apiResponse([]);
  if (end - start > LIM.max_range_days * 86400000)
    fail('range_too_large', 'Aggregation range exceeds 365 days.', 'Use smaller windows.');
  const width = Math.max(bucket, Math.ceil((end - start) / LIM.max_series_buckets_per_signal / 1000)),
    url = new URL('https://local/series');
  url.searchParams.set('from', iso(start));
  url.searchParams.set('to', iso(end));
  url.searchParams.set('signals', ids.join(','));
  url.searchParams.set('aggregate', aggregate);
  url.searchParams.set('bucket_seconds', width);
  const result = await history(env, url, registry);
  return apiResponse(
    ids.map(id =>
      projectionEnvelope('series_' + utf64(JSON.stringify([id, aggregate, start, end, width])), 'observation_series', {
        signal_id: id,
        unit: registry.get(id)?.unit ?? null,
        aggregate,
        bucket_seconds: result.bucket_seconds ?? width,
        from: iso(start),
        to: iso(end),
        points: (result.series[id] || []).map(x => ({observed_at: x.time, value: x.value, samples: x.samples})),
      }),
    ),
  );
}
async function signalStates(env, p, registry) {
  const ids = projectionSignals(p, registry);
  for (const [k] of p) if (k !== 'signal_id') fail('invalid_parameter', 'Unknown parameter: ' + k, 'See OpenAPI.');
  const rs = await rows(
    env,
    `SELECT * FROM (SELECT o.*,ROW_NUMBER() OVER(PARTITION BY signal_id ORDER BY time DESC,received_at DESC,source_id DESC) AS rn FROM observation o WHERE signal_id IN (${ids.map(() => '?').join(',')})) WHERE rn=1`,
    ...ids,
  );
  const index = new Map(rs.map(r => [r.signal_id, r]));
  return apiResponse(
    ids.map(id => {
      const r = index.get(id),
        latest = r ? serializeObservation(r, registry) : null,
        quality = r
          ? Date.now() - r.time > (registry.get(id)?.expected_seconds || 240) * 2500
            ? 'stale'
            : r.quality
          : 'unbound';
      return projectionEnvelope(id, 'signal_state', {
        signal_id: id,
        latest_observation: latest,
        quality,
        updated_at: latest?.created_at ?? null,
      });
    }),
  );
}
async function sourceStatuses(env, p, model) {
  for (const [k] of p)
    if (!['per_page', 'after_cursor'].includes(k)) fail('invalid_parameter', 'Unknown parameter: ' + k, 'See OpenAPI.');
  const ctx = pageContext('source_statuses', p),
    s = await sourceStatus(env),
    statuses = (model.sources || [])
      .map(src => {
        const r = s.sources.find(x => x.id === src.id);
        return projectionEnvelope(src.id, 'source_status', {
          source_id: src.id,
          last_success_at: r?.last_ok ?? null,
          last_contact_at: r?.last_contact ?? null,
          last_error: r?.last_error ?? null,
          updated_at: r?.last_contact ?? null,
          status: r?.last_error
            ? 'error'
            : r?.last_ok
              ? 'connected'
              : src.id === SERVICE && s.collector.connected
                ? 'authorized'
                : 'unconfigured',
          backend: s.backend,
        });
      })
      .sort((a, b) => compare(b.id, a.id))
      .filter(r => !ctx.last || r.id < ctx.last[0]);
  return pageResponse(statuses, ctx, r => [r.id]);
}
async function intervalSummary(env, id, p, model) {
  const hours = Number(p.get('hours') || LIM.max_interval_hours);
  if (!Number.isInteger(hours) || hours < 1 || hours > LIM.max_interval_hours)
    fail('invalid_range', 'hours must be between 1 and 168.', 'Use a bounded interval window.');
  for (const [k] of p) if (k !== 'hours') fail('invalid_parameter', 'Unknown parameter: ' + k, 'See OpenAPI.');
  const result = await cycles(env, id, hours, model);
  if (!result) fail('not_found', 'Unknown interval profile.', 'List /interval_profiles.', 404);
  return apiResponse(
    projectionEnvelope(id, 'interval_summary', {
      interval_profile_id: id,
      hours,
      ...result.summary,
      intervals: result.cycles.map(c =>
        projectionEnvelope('interval_' + utf64(JSON.stringify([id, c.start_time])), 'interval', {
          interval_profile_id: id,
          start_at: c.start_time,
          end_at: c.stop_time,
          duration_seconds: c.duration_seconds,
          completeness: c.completeness,
        }),
      ),
    }),
  );
}
async function restAPI(req, env, url) {
  try {
    const p = url.searchParams,
      path = url.pathname.split('/').slice(2).map(decodeURIComponent),
      [type, id, extra] = path;
    if (type === 'openapi.json' && !id && req.method === 'GET')
      return new Response(ASSETS['/openapi.json'].body, {
        headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache'},
      });
    const config = await readConfiguration(env),
      model = config.model,
      registry = new Map(model.signals.map(s => [s.id, s]));
    if (type === 'collector' && !id && req.method === 'GET') {
      const s = await sourceStatus(env);
      return apiResponse(
        projectionEnvelope('collector', 'collector', {backend: s.backend, ...s.collector, grafana_url: null}),
      );
    }
    if (type === 'sources' && id === 'viessmann' && extra === 'poll' && req.method === 'POST') {
      assertSameOrigin(req, env, url);
      const result = await poll(env, model);
      return apiResponse(projectionEnvelope('viessmann', 'source_poll', result));
    }
    if (
      ((req.method === 'POST' && !id) || (req.method === 'PATCH' && id && !extra)) &&
      Object.hasOwn(CONTRACT.mutations, type)
    )
      return await mutateConfig(req, env, url, type, id, config);
    if (req.method !== 'GET')
      fail('method_not_allowed', 'Method not supported.', 'Use the operations documented in OpenAPI.', 405);
    if (type === 'analytics_snapshots' && !extra) return analyticsSnapshots(id, p);
    if (type === 'observation_series' && !id) return await observationSeries(env, p, registry);
    if (type === 'signal_states' && !id) return await signalStates(env, p, registry);
    if (type === 'source_statuses' && !id) return await sourceStatuses(env, p, model);
    if (type === 'interval_profiles' && id && extra === 'summary') return await intervalSummary(env, id, p, model);
    if (path.length === 3 && id && extra) return childQuery(type, id, extra, p, model);
    if (path.length > 2 || !Object.hasOwn(CONTRACT.collections, type))
      fail('not_found', 'Unknown resource.', 'Consult /openapi.json.', 404);
    if (!id)
      return ['observations', 'events'].includes(type)
        ? await listTelemetry(env, type, p, registry)
        : listCatalog(type, p, model);
    if (id && type === 'observations') {
      let key;
      try {
        if (!id.startsWith('obs_')) throw Error();
        key = JSON.parse(from64(id.slice(4)));
        if (key.length !== 3 || !Number.isFinite(Date.parse(key[0]))) throw Error();
      } catch {
        fail('not_found', 'Observation not found.', 'Use an ID from the observation collection.', 404);
      }
      const r = await read(
        env,
        'SELECT * FROM observation WHERE time=? AND signal_id=? AND source_id=?',
        Date.parse(key[0]),
        key[1],
        key[2],
      );
      if (!r) fail('not_found', 'Observation not found.', 'Use an ID from the observation collection.', 404);
      return apiResponse(serializeObservation(r, registry));
    }
    if (type === 'events') {
      const n = Number(id.replace(/^evt_/, ''));
      const r =
        id.startsWith('evt_') && Number.isInteger(n)
          ? await read(env, 'SELECT * FROM state_event WHERE id=?', n)
          : null;
      if (!r) fail('not_found', 'Event not found.', 'Use an ID from the event collection.', 404);
      return apiResponse(serializeEvent(r));
    }
    const r = (model[type] || []).find(r => r.id === id);
    if (!r) fail('not_found', 'Resource not found.', 'List the collection to discover IDs.', 404);
    return apiResponse(expand(type, canonical(type, r), p, model));
  } catch (e) {
    return errorResponse(e);
  }
}
