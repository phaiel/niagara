// Storage rules of the hosted SQLite schema. The same vectors run against TimescaleDB in test_timeseries_db.py.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {migrations} from './sqlite.mjs';

const V = JSON.parse(readFileSync('tests/contract-vectors.json', 'utf8'));
const files = migrations();
const COLUMNS = '(time,signal_id,source_id,received_at,value_number,value_bool,value_text,quality)';
const INSERT = `INSERT INTO observation${COLUMNS} VALUES(?,?,?,?,?,?,?,?)`;
const cell = v => (typeof v === 'boolean' ? Number(v) : v);

const db = new DatabaseSync(':memory:');
files.forEach(f => db.exec(f));
V.storage.forEach((c, i) => {
  const insert = () => db.prepare(INSERT).run(i, 'v', 's', i, ...c.values.map(cell), c.quality);
  if (c.accepted) insert();
  else assert.throws(insert, /CHECK constraint/, c.name);
});

// The order below is the one signalStates() uses in worker/api.js.
const api = readFileSync('worker/api.js', 'utf8');
const order = api.match(/PARTITION BY signal_id ORDER BY ([^)]+)\)/)[1];
V.latest.forEach((c, i) => {
  for (const [source, time, received] of c.rows) {
    db.prepare(INSERT).run(time, 'latest' + i, source, received, 1, null, null, 'good');
  }
  const query = `SELECT source_id FROM observation WHERE signal_id=? ORDER BY ${order} LIMIT 1`;
  assert.equal(db.prepare(query).get('latest' + i).source_id, c.source, c.name);
});

// An existing store upgrades: an empty good row becomes invalid and nothing is lost.
const old = new DatabaseSync(':memory:');
files.slice(0, 2).forEach(f => old.exec(f));
old.prepare(INSERT).run(1, 'a', 's', 1, null, null, null, 'good');
old.prepare(INSERT).run(2, 'a', 's', 2, 5, null, null, 'good');
old.exec(files[2]);
const kept = old.prepare('SELECT time,quality,value_number FROM observation ORDER BY time').all();
assert.deepEqual(
  kept.map(r => ({...r})),
  [
    {time: 1, quality: 'invalid', value_number: null},
    {time: 2, quality: 'good', value_number: 5},
  ],
);
console.log(`PASS: ${V.storage.length + V.latest.length} storage vectors and the hosted upgrade path`);
