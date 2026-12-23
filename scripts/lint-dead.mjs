// No page script declares something nothing uses, or uses something nothing declares. Top-level names are shared by every script, so all are read together.
// A use inside the declaration itself (recursion) does not count, and a value built by a call may be there for its effect.
import assert from 'node:assert/strict';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';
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

// Names used but declared in no page script. The browser's own come from the list below.
const BROWSER = new Set(
  `document window location localStorage fetch console navigator URL URLSearchParams Blob FormData Headers Image CSS
  requestAnimationFrame cancelAnimationFrame setTimeout clearTimeout setInterval clearInterval matchMedia structuredClone
  getComputedStyle
  MutationObserver ResizeObserver AbortSignal AbortController confirm globalThis arguments undefined Infinity NaN`.split(
    /\s+/,
  ),
);
function undeclared(scripts) {
  const scopes = scripts.map(({filename, code}) => {
    const tree = parse(code, {ecmaVersion: 2022, sourceType: 'script', locations: true, ranges: true});
    return {filename, scope: analyze(tree, {ecmaVersion: 2022, sourceType: 'script'}).globalScope};
  });
  const known = new Set(scopes.flatMap(s => s.scope.variables.map(v => v.name)));
  return scopes.flatMap(({filename, scope}) =>
    scope.through
      .map(ref => ref.identifier)
      .filter(id => !known.has(id.name) && !BROWSER.has(id.name) && !(id.name in globalThis))
      .map(id => ({filename, line: id.loc.start.line, name: id.name})),
  );
}

const sample = 'function used(){} function dead(){dead()} const alsoDead=1; used();';
assert.deepEqual(
  unused([{filename: 'sample.js', code: sample}]).map(d => d.name),
  ['dead', 'alsoDead'],
);

assert.deepEqual(
  undeclared([{filename: 'sample.js', code: 'const a=1; function f(b){return a+b+missing}'}]).map(u => u.name),
  ['missing'],
);

const missing = undeclared(appScripts());
for (const u of missing) console.log(`${u.filename}:${u.line} ${u.name} is not declared`);
const dead = unused(appScripts());
for (const d of dead) console.log(`${d.filename}:${d.owner.loc.start.line} ${d.name} is never used`);
if (dead.length || missing.length) process.exit(1);
console.log('PASS: every top-level name in the page scripts is used, and every name used is declared');
