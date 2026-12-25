// Smoke test for the view registry: every registered view renders in every data mode from the shared harness.
import assert from 'node:assert/strict';
import {loadApp} from './ui-harness.mjs';
const {root, evalCode, simulate} = loadApp();
simulate();
for (const id of JSON.parse(evalCode('JSON.stringify(Object.keys(VIEWS))'))) {
  for (const m of ['demo', 'snapshot', 'local']) {
    evalCode(`mode=${JSON.stringify(m)};page=${JSON.stringify(id)};render()`);
    assert.ok(root.innerHTML.includes('class="content page-' + id), m + ' ' + id);
  }
}
console.log('PASS: registered views render in every data mode');
