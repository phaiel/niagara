// Every value joined into markup must be escaped. Parses the page scripts and follows values through variables,
// functions and parameters, so escaping is checked where the markup is built rather than by reading for it.
//
//   node scripts/lint-html.mjs          list violations, exit 1 if there are any
//   node scripts/lint-html.mjs --fix    wrap each one in esc()
//
// Markup is any + chain or template literal with a tag or an attribute in it, and anything assigned to innerHTML.
// Safe: literals, numbers, comparisons, esc(...), other markup, and variables or functions that only hold those. A
// function parameter that lands in markup is checked at every call instead.
import {readFileSync, writeFileSync} from 'node:fs';
import {parse} from 'acorn';
import {appScripts} from './ui-harness.mjs';

const MARKUP = /<\/?[a-z]|[a-z-]+="/i;
const SAFE_CALLS = new Set(['esc', 'encodeURIComponent', 'Number', 'parseInt', 'parseFloat', 'Boolean']);
// Registries of renderers, plus anything called render…(). The markup inside each one is checked where it is written.
const RENDERERS = new Set(['PAGES', 'VIEWS', 'FloorPlan', 'widgetRenderers', 'sourceActionRenderers']);
const NUMERIC_METHODS = new Set([
  'toFixed',
  'getTime',
  'indexOf',
  'findIndex',
  'includes',
  'some',
  'every',
  'has',
  'test',
]);
const PASS_THROUGH = new Set([
  'trim',
  'toUpperCase',
  'toLowerCase',
  'slice',
  'filter',
  'reverse',
  'padStart',
  'replace',
]);
const ARITHMETIC = new Set(['-', '*', '/', '%', '**', '|', '&', '>>', '<<', '^']);
const COMPARISON = new Set(['==', '===', '!=', '!==', '<', '>', '<=', '>=', 'in', 'instanceof']);
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

const children = node =>
  Object.entries(node)
    .filter(([key]) => !['scope', 'file', 'parent'].includes(key))
    .flatMap(([, value]) => value)
    .filter(value => value && typeof value.type === 'string');

class Scope {
  constructor(parent, fn) {
    Object.assign(this, {parent, fn, names: new Map()});
  }
  declare(name, info) {
    if (!this.names.has(name)) this.names.set(name, {values: [], ...info});
    return this.names.get(name);
  }
  lookup(name) {
    return this.names.get(name) ?? this.parent?.lookup(name);
  }
}

// ---- Pass 1: scopes, and every value each variable is given ----
function bindPattern(pattern, scope, value) {
  if (pattern.type === 'Identifier') scope.declare(pattern.name, {}).values.push(value);
  else if (pattern.type === 'AssignmentPattern') bindPattern(pattern.left, scope, value);
  else if (pattern.type === 'RestElement') bindPattern(pattern.argument, scope, null);
  else if (pattern.type === 'ArrayPattern') {
    pattern.elements.forEach((p, i) => {
      if (p) bindPattern(p, scope, value?.type === 'ArrayExpression' ? value.elements[i] : null);
    });
  } else if (pattern.type === 'ObjectPattern') pattern.properties.forEach(p => bindPattern(p.value || p, scope, null));
}

function annotate(node, scope, file) {
  Object.assign(node, {scope, file});
  let inner = scope;
  if (FUNCTIONS.has(node.type)) {
    if (node.type === 'FunctionDeclaration') scope.declare(node.id.name, {}).values.push(node);
    inner = new Scope(scope, node);
    node.params.forEach((param, index) => {
      const target = param.type === 'AssignmentPattern' ? param.left : param;
      if (target.type === 'Identifier') inner.declare(target.name, {param: {fn: node, index, fallback: param.right}});
      else bindPattern(target, inner, null);
    });
  } else if (
    ['BlockStatement', 'ForStatement', 'ForOfStatement', 'ForInStatement', 'CatchClause'].includes(node.type)
  ) {
    inner = new Scope(scope, scope.fn);
    if (node.param) bindPattern(node.param, inner, null);
  }
  if (node.type === 'VariableDeclaration') {
    const loop = ['ForOfStatement', 'ForInStatement'].includes(node.parent?.type);
    for (const d of node.declarations) {
      if (d.init) bindPattern(d.id, scope, d.init);
      else if (loop) bindPattern(d.id, scope, null);
      else if (d.id.type === 'Identifier') scope.declare(d.id.name, {});
    }
  }
  for (const child of children(node)) {
    child.parent = node;
    annotate(child, inner, file);
  }
}

function collectAssignments(node) {
  if (node.type === 'AssignmentExpression' && node.left.type === 'Identifier') {
    node.scope.lookup(node.left.name)?.values.push(node.right);
  }
  children(node).forEach(collectAssignments);
}

function collectCalls(node) {
  const fn = node.type === 'CallExpression' && resolveFunction(node.callee);
  if (fn) callers.set(fn, [...(callers.get(fn) ?? []), node]);
  children(node).forEach(collectCalls);
}

// ---- Pass 2: is a value safe to join into markup? ----
const violations = new Map(); // node -> true, the expressions to escape
const markupParams = new Map(); // function -> Set of parameter indexes that reach markup
const callers = new Map(); // function -> the calls to it
let changed = true;

const paramsOf = fn => markupParams.get(fn) ?? markupParams.set(fn, new Set()).get(fn);

function resolveFunction(callee) {
  if (FUNCTIONS.has(callee.type)) return callee;
  if (callee.type !== 'Identifier') return null;
  const values = callee.scope.lookup(callee.name)?.values.filter(Boolean) ?? [];
  return values.length === 1 && FUNCTIONS.has(values[0].type) ? values[0] : null;
}

function returnsOf(fn) {
  if (fn.body.type !== 'BlockStatement') return [fn.body];
  const found = [];
  const visit = node => {
    if (FUNCTIONS.has(node.type)) return;
    if (node.type === 'ReturnStatement' && node.argument) found.push(node.argument);
    children(node).forEach(visit);
  };
  visit(fn.body);
  return found;
}

// Does this value build markup itself? Then an unsafe part is reported where it is joined in; otherwise the value is
// plain text and is reported whole.
function buildsMarkup(node, seen = new Set()) {
  if (!node || seen.has(node)) return false;
  seen.add(node);
  if (isMarkup(node)) return true;
  if (FUNCTIONS.has(node.type)) return returnsOf(node).some(r => buildsMarkup(r, seen));
  if (node.type === 'Identifier') return Boolean(node.scope.lookup(node.name)?.values.some(v => buildsMarkup(v, seen)));
  if (node.type === 'CallExpression') {
    const parts = [resolveFunction(node.callee), node.callee.object, ...node.arguments];
    return parts.some(p => buildsMarkup(p, seen));
  }
  const parts = {
    ConditionalExpression: [node.consequent, node.alternate],
    LogicalExpression: [node.left, node.right],
    BinaryExpression: [node.left, node.right],
    ArrayExpression: node.elements,
  };
  return (parts[node.type] ?? []).some(p => buildsMarkup(p, seen));
}
const joinsText = node =>
  node.type === 'BinaryExpression' && node.operator === '+'
    ? joinsText(node.left) || joinsText(node.right)
    : node.type === 'TemplateLiteral' ||
      (node.type === 'Literal' && typeof node.value === 'string') ||
      isEscape(node) ||
      buildsMarkup(node);
const isEscape = node => node?.type === 'CallExpression' && node.callee.name === 'esc';
const containsEscape = node => isEscape(node) || Boolean(node && children(node).some(containsEscape));
// Do callers hand this parameter finished markup? Then each caller escapes; otherwise the function does.
const takesMarkup = (fn, index) =>
  (callers.get(fn) ?? []).some(call => buildsMarkup(call.arguments[index]) || containsEscape(call.arguments[index]));
const blame = (node, target, found) => (!found.length ? [] : buildsMarkup(target) ? found : [node]);

// The unsafe expressions inside `node`; empty means safe. `seen` stops recursion through cycles.
function unsafe(node, seen = new Set()) {
  if (!node) return [];
  if (seen.has(node)) return [];
  seen = new Set(seen).add(node);
  const all = nodes => nodes.flatMap(n => unsafe(n, seen));
  switch (node.type) {
    case 'Literal':
    case 'UnaryExpression':
    case 'UpdateExpression':
      return [];
    case 'TemplateLiteral':
      return all(node.expressions);
    case 'BinaryExpression':
      if (ARITHMETIC.has(node.operator) || COMPARISON.has(node.operator)) return [];
      // A + with no text in it may be a sum: escaping its parts would turn 1 + 2 into 12, so it is escaped whole.
      if (!joinsText(node)) return all([node.left, node.right]).length ? [node] : [];
      return all([node.left, node.right]);
    case 'ConditionalExpression':
      return all([node.consequent, node.alternate]);
    case 'LogicalExpression':
      return node.operator === '&&' ? all([node.right]) : all([node.left, node.right]);
    case 'AssignmentExpression':
      return all([node.right]);
    case 'SequenceExpression':
      return all(node.expressions.slice(-1));
    case 'ChainExpression':
    case 'ParenthesizedExpression':
      return all([node.expression]);
    case 'ArrayExpression':
      return all(node.elements.map(e => (e?.type === 'SpreadElement' ? e.argument : e)));
    case 'ObjectExpression':
      return node.properties.every(p => p.value && !unsafe(p.value, seen).length) ? [] : [node];
    case 'Identifier':
      return unsafeName(node, seen);
    case 'MemberExpression':
      return unsafeMember(node, seen);
    case 'CallExpression':
      return unsafeCall(node, seen);
    default:
      return [node];
  }
}

function unsafeName(node, seen) {
  if (node.name === 'undefined') return [];
  const found = node.scope.lookup(node.name);
  if (!found) return [node];
  if (found.param) {
    const {fn, index, fallback} = found.param;
    if (index === 1 && fn.parent?.callee?.property?.name === 'map') return []; // the index
    // A callback's other parameters come from the array it walks, not from a call we can see.
    const callable = fn.type === 'FunctionDeclaration' || fn.parent?.type === 'VariableDeclarator';
    if (!callable || unsafe(fallback, seen).length) return [node];
    if (!takesMarkup(fn, index)) return [node];
    if (!paramsOf(fn).has(index)) {
      paramsOf(fn).add(index);
      changed = true;
    }
    return found.values.some(v => unsafe(v, seen).length) ? [node] : [];
  }
  if (found.values.includes(null)) return [node];
  return found.values.flatMap(v => blame(node, v, unsafe(v, seen)));
}

function unsafeMember(node, seen) {
  if (!node.computed && ['length', 'size'].includes(node.property.name)) return [];
  if (node.object.type === 'Identifier' && node.object.name === 'Math') return [];
  // A lookup in a constant table: safe when every entry of the table is.
  let table = node.object;
  while (table.type === 'MemberExpression' || table.type === 'ChainExpression')
    table = table.object ?? table.expression;
  const found = table.type === 'Identifier' && table.scope.lookup(table.name);
  const constant = found && !found.param && found.values.length === 1 ? found.values[0] : null;
  const literal = ['ObjectExpression', 'ArrayExpression'].includes(constant?.type);
  return literal && !unsafe(constant, seen).length ? [] : [node];
}

function unsafeCall(node, seen) {
  const {callee} = node;
  let owner = callee;
  while (owner.type === 'MemberExpression') owner = owner.object;
  if (owner.name === 'CSS') return []; // a selector, not markup
  if (RENDERERS.has(owner.name) || /^render[A-Z]/.test(callee.name ?? callee.property?.name)) return [];
  if (callee.type === 'Identifier') {
    if (SAFE_CALLS.has(callee.name)) return [];
    if (callee.name === 'String') return node.arguments.flatMap(a => unsafe(a, seen));
  }
  if (callee.type === 'MemberExpression' && !callee.computed) {
    const method = callee.property.name;
    if (callee.object.type === 'Identifier' && callee.object.name === 'Math') return [];
    if (NUMERIC_METHODS.has(method)) return [];
    if (/^toLocale/.test(method) && callee.object.type === 'NewExpression') return [];
    if (method === 'join') return blame(node, callee.object, unsafe(callee.object, seen));
    if (method === 'map' || method === 'flatMap') {
      return FUNCTIONS.has(node.arguments[0]?.type)
        ? returnsOf(node.arguments[0]).flatMap(r => unsafe(r, seen))
        : resolveAndCheck(node.arguments[0], node, seen);
    }
    if (method === 'concat') return [callee.object, ...node.arguments].flatMap(a => unsafe(a, seen));
    if (PASS_THROUGH.has(method)) return unsafe(callee.object, seen).length ? [node] : [];
  }
  return resolveAndCheck(callee, node, seen);
}

function resolveAndCheck(callee, node, seen) {
  const fn = callee && resolveFunction(callee);
  if (!fn) return [node];
  return returnsOf(fn).flatMap(r => blame(node, r, unsafe(r, seen)));
}

// ---- Pass 3: find the markup ----
const isMarkup = node =>
  (node.type === 'Literal' && typeof node.value === 'string' && MARKUP.test(node.value)) ||
  (node.type === 'TemplateLiteral' && node.quasis.some(q => MARKUP.test(q.value.raw))) ||
  (node.type === 'BinaryExpression' && node.operator === '+' && (isMarkup(node.left) || isMarkup(node.right)));

const report = nodes => nodes.forEach(n => violations.set(n, true));

function visit(node) {
  if ((node.type === 'BinaryExpression' || node.type === 'TemplateLiteral') && isMarkup(node)) report(unsafe(node));
  if (node.type === 'AssignmentExpression' && node.left.property?.name === 'innerHTML') report(unsafe(node.right));
  if (node.type === 'CallExpression') {
    if (node.callee.property?.name === 'insertAdjacentHTML') report(unsafe(node.arguments[1]));
    const fn = resolveFunction(node.callee);
    if (fn) for (const index of paramsOf(fn)) report(unsafe(node.arguments[index]));
  }
  children(node).forEach(visit);
}

export function lint(scripts) {
  violations.clear();
  markupParams.clear();
  callers.clear();
  const globalScope = new Scope(null, null);
  const trees = scripts.map(({filename, code}) => {
    const tree = parse(code, {ecmaVersion: 'latest', sourceType: 'script', locations: true});
    annotate(tree, globalScope, {filename, code});
    return tree;
  });
  trees.forEach(collectAssignments);
  trees.forEach(collectCalls);
  // A parameter found to reach markup adds checks at its callers, so repeat until nothing new turns up.
  for (changed = true; changed;) {
    changed = false;
    violations.clear();
    trees.forEach(visit);
  }
  return [...violations.keys()]
    .map(n => ({
      file: n.file.filename,
      start: n.start,
      end: n.end,
      line: n.loc.start.line,
      column: n.loc.start.column + 1,
      source: n.file.code.slice(n.start, n.end),
    }))
    .sort((a, b) => a.file.localeCompare(b.file) || a.start - b.start);
}

function fix(found) {
  for (const file of new Set(found.map(v => v.file))) {
    let code = readFileSync(file, 'utf8');
    for (const v of found.filter(x => x.file === file).reverse()) {
      code = code.slice(0, v.start) + 'esc(' + code.slice(v.start, v.end) + ')' + code.slice(v.end);
    }
    writeFileSync(file, code);
  }
}

if (import.meta.filename === process.argv[1]) {
  const found = lint(appScripts());
  if (process.argv.includes('--fix')) fix(found);
  for (const v of found) console.log(`${v.file}:${v.line}:${v.column} unescaped in markup: ${v.source.slice(0, 100)}`);
  if (found.length && !process.argv.includes('--fix')) process.exit(1);
  console.log(found.length ? `Escaped ${found.length} values` : 'PASS: every value joined into markup is escaped');
}
