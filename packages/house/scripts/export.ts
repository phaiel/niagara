// Writes the houses and their types from Nickel: npm run house
// With --check it writes nothing, and fails when what is written no longer matches.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile, type JSONSchema } from 'json-schema-to-typescript';
import { evaluate, FOLDER, hasNickel, untidy } from './nickel.ts';

const GENERATED = join(import.meta.dirname, '..', 'generated');
const HOUSES = join(GENERATED, 'houses.json');
const TYPES = join(GENERATED, 'types.ts');
const MAX_LINES = 300;
const MAX_BYTES = 64_000_000;

function stop(problem: string): never {
  console.error(problem);
  process.exit(1);
}

const sources = globSync('**/*.ncl', { cwd: FOLDER }).sort();
const contents = sources.map((file) => readFileSync(join(FOLDER, file), 'utf8'));

/** Tells a machine without Nickel whether the files changed since the last export. */
const fingerprint = createHash('sha256')
  .update(JSON.stringify([sources, contents]))
  .digest('hex');

function resultOf(expression: string): unknown {
  const result = evaluate(expression);
  return result.ok ? result.json : stop(result.problem);
}

function formatted(path: string, content: string): string {
  const { status, stdout, stderr } = spawnSync(
    'npx',
    ['biome', 'format', `--stdin-file-path=${path}`],
    { input: content, encoding: 'utf8', maxBuffer: MAX_BYTES },
  );
  return status === 0 ? stdout : stop(stderr);
}

async function generate(): Promise<[path: string, content: string][]> {
  const houses = resultOf('import "export.ncl"');
  const schema = resultOf('(import "schema/house.ncl").json_schema') as JSONSchema;
  const types = await compile(schema, 'ExportedHouse', {
    bannerComment: `// Written by \`npm run house\` from nickel/. Do not edit.\n// ${fingerprint}`,
    format: false,
  });
  return [
    [HOUSES, formatted(HOUSES, JSON.stringify(houses))],
    [TYPES, formatted(TYPES, types)],
  ];
}

async function check(): Promise<void> {
  const long = sources.filter((_, i) => (contents[i] ?? '').split('\n').length > MAX_LINES);
  if (long.length) stop(`Over ${MAX_LINES} lines: ${long.join(', ')}`);
  if (!readFileSync(TYPES, 'utf8').includes(fingerprint))
    stop('The house changed since it was exported. Run `npm run house`, which needs Nickel.');
  if (!hasNickel()) {
    console.log('No Nickel here: checked only that the export is as new as its sources.');
    return;
  }
  const messy = untidy(sources);
  if (messy.length) stop(`Run \`nickel format\` on: ${messy.join(', ')}`);
  for (const [path, content] of await generate())
    if (readFileSync(path, 'utf8') !== content)
      stop(`${path} is not what nickel/ gives. Run \`npm run house\`.`);
}

async function write(): Promise<void> {
  if (!hasNickel()) stop('Changing the house needs Nickel: https://nickel-lang.org');
  for (const [path, content] of await generate()) writeFileSync(path, content);
}

await (process.argv.includes('--check') ? check() : write());
