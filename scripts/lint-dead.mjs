// No page script declares something nothing uses. Top-level names are shared by every script, so all are read together.
// A use inside the declaration itself (recursion) does not count, and a value built by a call may be there for its effect.
import assert from 'node:assert/strict';
import {parse} from 'acorn';
import {appScripts} from './ui-harness.mjs';

const child = node =>
  Object.values(node)
    .flat()
    .filter(v => v && typeof v.type === 'string');

const BOOT = 'init'; // called by the last line of app.js, which the test harness leaves out

function unused(scripts) {
  const declared = [];
  const uses = [];
  for (const {filename, code} of scripts) {
    const tree = parse(code, {ecmaVersion: 'latest', sourceType: 'script', locations: true});
    for (const statement of tree.body) {
      const owners = statement.type === 'VariableDeclaration' ? statement.declarations : [statement];
      for (const owner of owners)
        if (owner.id?.name && owner.init?.type !== 'CallExpression' && owner.id.name !== BOOT)
          declared.push({name: owner.id.name, filename, owner});
    }
    const visit = node => {
      if (node.type === 'Identifier') uses.push({name: node.name, filename, at: node.start});
      child(node).forEach(visit);
    };
    visit(tree);
  }
  const inside = (use, d) => use.filename === d.filename && use.at >= d.owner.start && use.at < d.owner.end;
  return declared.filter(d => !uses.some(use => use.name === d.name && !inside(use, d)));
}

const sample = 'function used(){} function dead(){dead()} const alsoDead=1; used();';
assert.deepEqual(
  unused([{filename: 'sample.js', code: sample}]).map(d => d.name),
  ['dead', 'alsoDead'],
);

const dead = unused(appScripts());
for (const d of dead) console.log(`${d.filename}:${d.owner.loc.start.line} ${d.name} is never used`);
if (dead.length) process.exit(1);
console.log('PASS: every top-level name in the page scripts is used');
