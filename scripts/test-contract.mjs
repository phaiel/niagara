// Shared contract vectors against the hosted Worker build. Python runs the same file in
// local/tests/test_contract_vectors.py; both must agree with tests/contract-vectors.json.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const V = JSON.parse(readFileSync('tests/contract-vectors.json', 'utf8'));
const code =
  readFileSync('dist/server/index.js', 'utf8') +
  '\nexport {listCatalog,parseRange,assertParams,mutationCandidate,canonical,inferCycles,seedModel,ApiError,sameJson,modelProblems};';
const W = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const anchor = Date.parse(V.anchor);
const clone = x => structuredClone(x);
let failures = 0,
  passed = 0;
const check = (group, name, fn) => {
  try {
    fn();
    passed++;
  } catch (e) {
    failures++;
    console.error(`FAIL ${group}: ${name}\n  ${e.message.split('\n').slice(0, 6).join('\n  ')}`);
  }
};
const norm = v => (typeof v === 'number' && Math.abs(v) > 1e11 ? new Date(v).toISOString() : v);

async function call(collection, query) {
  const res = W.listCatalog(collection, new URLSearchParams(query), clone(W.seedModel));
  const body = await res.json();
  return {body, status: res.status, cursor: res.headers.get('X-After-Cursor'), per: res.headers.get('X-Per-Page')};
}
async function safeCall(collection, query) {
  try {
    return await call(collection, query);
  } catch (e) {
    if (e instanceof W.ApiError) return {body: {code: e.code}, status: e.status};
    throw e;
  }
}

// Pagination
for (const c of V.pagination) {
  const e = c.expect;
  let query = c.query;
  if (c.cursor_from) query += '&after_cursor=' + (await safeCall(c.collection, c.cursor_from)).cursor;
  if (c.walk) {
    const pages = [];
    let cursor = null;
    for (;;) {
      const r = await safeCall(c.collection, query + (cursor ? '&after_cursor=' + cursor : ''));
      pages.push(r.body.map(x => x.id));
      cursor = r.cursor;
      if (!cursor) break;
    }
    const flat = pages.flat();
    check('pagination', c.name, () => {
      assert.equal(new Set(flat).size, flat.length, 'no repeats across pages');
      if (e.pages) assert.deepEqual(pages, e.pages);
      if (e.total != null) assert.equal(flat.length, e.total);
      if (e.descending) assert.deepEqual(flat, [...flat].sort().reverse());
    });
    continue;
  }
  const r = await safeCall(c.collection, query);
  check('pagination', c.name, () => {
    assert.equal(r.status, e.status);
    if (e.code) assert.equal(r.body.code, e.code);
    if (e.ids)
      assert.deepEqual(
        r.body.map(x => x.id),
        e.ids,
      );
    if (e.count != null) assert.equal(r.body.length, e.count);
    if (e.has_more != null) assert.equal(Boolean(r.cursor), e.has_more);
    if (e.per_page) assert.equal(r.per, e.per_page);
  });
}

// Range parsing
for (const c of V.ranges) {
  check('ranges', c.name, () => {
    const p = new URLSearchParams(c.query);
    let got, err;
    try {
      W.assertParams(c.collection, p);
      got = W.parseRange(c.collection, p, anchor).map(x => [x.field, x.op, norm(x.value)]);
    } catch (e) {
      if (!(e instanceof W.ApiError)) throw e;
      err = e.code;
    }
    if (c.error) assert.equal(err, c.error, 'expected error ' + c.error + ', got ' + JSON.stringify(got));
    else {
      assert.equal(err, undefined, 'unexpected error ' + err);
      assert.deepEqual(got, c.expect);
    }
  });
}
for (const c of V.range_results) {
  const r = await safeCall(c.collection, c.query);
  check('range_results', c.name, () => {
    assert.equal(r.status, c.expect.status);
    assert.deepEqual(
      r.body.map(x => x.id),
      c.expect.ids,
    );
  });
}

// Mutations, dry runs and referential integrity
for (const c of [...V.mutations, ...V.integrity]) {
  check('mutations', c.name, () => {
    let got;
    try {
      const rec = W.mutationCandidate(clone(W.seedModel), c.collection, c.id ?? null, c.body, c.method);
      got = {ok: true, resource: W.canonical(c.collection, rec)};
    } catch (e) {
      if (!(e instanceof W.ApiError)) throw e;
      got = {ok: false, status: e.status, code: e.code};
    }
    assert.equal(got.ok, c.expect.ok, JSON.stringify(got));
    if (c.expect.ok) for (const [k, v] of Object.entries(c.expect.resource)) assert.deepEqual(got.resource[k], v, k);
    else assert.deepEqual([got.status, got.code], [c.expect.status, c.expect.code]);
  });
}

// Burner cycle inference
for (const c of V.cycles) {
  check('cycles', c.name, () => {
    const p = c.profile,
      rows = [];
    for (const [at, state, count] of c.rows) {
      const time = Date.parse(at),
        s = typeof state === 'object' && state !== null ? state : {value: state, quality: 'good'};
      rows.push({time, signal_id: p.state_signal, value_bool: s.value, quality: s.quality});
      if (p.counter_signal && count != null)
        rows.push({time, signal_id: p.counter_signal, value_number: count, quality: 'good'});
    }
    const r = W.inferCycles(rows, p);
    assert.deepEqual(r.cycles, c.expect.cycles);
    assert.deepEqual(r.summary, c.expect.summary);
  });
}

// JSON equality and whole-model validation
for (const c of V.equality) check('equality', c.name, () => assert.equal(W.sameJson(c.a, c.b), c.same));
for (const c of V.model_problems) {
  check('model_problems', c.name, () => {
    const model = clone(W.seedModel);
    if (c.record) model[c.collection].push(c.record);
    assert.deepEqual(W.modelProblems(model), c.problems);
  });
}

if (failures) {
  console.error(`${failures} contract vector(s) failed, ${passed} passed`);
  process.exit(1);
}
console.log(
  `PASS: ${passed} shared contract vectors (pagination, ranges, mutations, integrity, equality, model problems, cycles)`,
);
