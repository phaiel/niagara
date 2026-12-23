// The display standard: one way to write each quantity, state and status (dist/lib/display.js).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({
  esc: s => String(s),
  icon: name => `<svg ${name}>`,
  signal: id => ({valve: {data_type: 'boolean', meta: {role: 'end_switch'}}, flow: {unit: 'gpm', meta: {}}})[id],
  val: id => ({valve: false, flow: 1.65})[id] ?? null,
});
const D = vm.runInContext(
  readFileSync('dist/lib/display.js', 'utf8') +
    ';({amount, roomTemp, degrees, offset, span, stateHtml, statusHtml, signalHtml, qualityStatus, QUANTITIES, STATUSES, NONE})',
  context,
);

const amounts = [
  [68.45, '°F', 'temperature', '68.5°'],
  [109.1, '°F', undefined, '109°'],
  [12.96, '°F', 'delta_t', '13.0°'],
  [10725, 'BTU/h', undefined, '10,730 Btu/h'],
  [12.6, '%', undefined, '13%'],
  [1.65, 'gpm', undefined, '1.7 gpm'],
  [778, 'starts', undefined, '778'],
  [-0.04, '°F', 'temperature', '0.0°'],
  [null, '°F', undefined, D.NONE],
  [NaN, 'gpm', undefined, D.NONE],
];
for (const [v, unit, role, text] of amounts) assert.equal(D.amount(v, unit, role), text);
assert.equal(D.amount(10725, 'BTU/h', null, true), '10,730', 'a header can carry the unit');
assert.equal(D.amount(8, '°F', 'delta_t', true), '8.0°', 'degrees always stay on the value');
assert.equal(D.offset(-1.4), '\u22121.4°');
assert.equal(D.offset(0.2), '+0.2°');

assert.equal(D.stateHtml('burner_state', true), '<span class="state"><i class="light on"></i>On</span>');
assert.equal(D.stateHtml('end_switch', false), '<span class="state"><i class="light"></i>Closed</span>');
assert.equal(D.stateHtml('call', null), D.NONE, 'an unknown state is not Off');
assert.equal(D.signalHtml('valve'), D.stateHtml('end_switch', false));
assert.equal(D.signalHtml('flow'), '1.7 gpm');
assert.equal(D.signalHtml(undefined), D.NONE);

assert.match(D.statusHtml('stale'), /status warn"><svg warn>Stale/);
assert.match(D.statusHtml('down'), /status fault"><svg fault>Down/);
assert.doesNotMatch(D.statusHtml('ok'), /svg/, 'a good reading is quiet');
assert.equal(D.qualityStatus('stale'), 'stale');
assert.equal(D.qualityStatus('something new'), 'fault', 'an unlisted quality is never shown as good');

// Every unit the model uses has a rule, so none falls through to a default.
const model = JSON.parse(readFileSync('local/config/system.json', 'utf8'));
const units = new Set(model.signals.map(s => s.unit).filter(Boolean));
for (const unit of units) assert.ok(D.QUANTITIES[unit], `QUANTITIES has no rule for "${unit}"`);
console.log('PASS: quantities, states and statuses are written one way, and every unit in the model has a rule');
