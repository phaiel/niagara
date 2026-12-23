// The stylesheets use the theme and nothing else: no raw colour, type size or weight outside dist/theme.css, no text
// under 11px, every variable defined, and no rule for a class that no page can produce.
import {readdirSync, readFileSync} from 'node:fs';
import postcss from 'postcss';

const read = file => readFileSync(file, 'utf8');
const list = (dir, ext) =>
  readdirSync(dir)
    .filter(f => f.endsWith(ext))
    .map(f => `${dir}/${f}`);
const sheets = ['dist/style.css', ...list('dist/views', '.css')];
const pages = ['dist/app.js', 'dist/index.html', ...list('dist/views', '.js'), ...list('dist/lib', '.js')];
const markup = [...pages, 'local/config/system.json'].map(read).join('\n');

// A class counts as used when the word appears in a page, or starts with a prefix a page builds on: 'fp-f-' + fill.
const words = new Set(markup.match(/[A-Za-z_][\w-]*/g));
const prefixes = [...markup.matchAll(/([a-z][\w-]*-)(?:'\s*\+|\$\{)/g)].map(m => m[1]);
const produced = name => words.has(name) || prefixes.some(p => name.startsWith(p));

const RAW = [
  [/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\(/i, /./, 'raw colour'],
  [/\d(?:px|r?em)\b/, /^font(-size)?$/, 'raw type size'],
  [/\b(?:[1-9]00|bold)\b/, /^font(-weight)?$/, 'raw weight'],
];
const MIN_TEXT_PX = 11;
const problems = [];
const trees = ['dist/theme.css', ...sheets].map(file => [file, postcss.parse(read(file), {from: file})]);
const defined = new Set([...markup.matchAll(/(--[\w-]+)['":]/g)].map(m => m[1]));
for (const [, tree] of trees) tree.walkDecls(/^--/, d => void defined.add(d.prop));

for (const [file, tree] of trees) {
  const report = (node, text) => problems.push(`${file}:${node.source.start.line} ${text}`);
  tree.walkDecls(d => {
    const text = /^(--t-\w+|font|font-size)$/.test(d.prop) && d.value.match(/([\d.]+)px/);
    if (text && +text[1] < MIN_TEXT_PX) report(d, `text under ${MIN_TEXT_PX}px: ${d}`);
    for (const [, name] of d.value.matchAll(/var\((--[\w-]+)\)/g)) {
      if (!defined.has(name)) report(d, `${name} is not defined`);
    }
    // The floor plan and charts size text in screen px through a scale: calc(var(--fp-u) * 12px).
    if (file === 'dist/theme.css' || d.value.includes('url(') || d.value.includes('-u')) return;
    for (const [raw, prop, name] of RAW) if (prop.test(d.prop) && raw.test(d.value)) report(d, `${name}: ${d}`);
  });
  tree.walkRules(rule => {
    for (const [, name] of rule.selector.matchAll(/\.([A-Za-z_][\w-]*)/g)) {
      if (!produced(name)) report(rule, `.${name} matches nothing`);
    }
  });
}
for (const problem of problems) console.log(problem);
if (problems.length) process.exit(1);
console.log(`PASS: ${sheets.length} stylesheets use only the theme, and every class is in use`);
