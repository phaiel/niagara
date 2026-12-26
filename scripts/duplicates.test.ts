import { expect, test } from 'vitest';
import { duplicatesIn } from './duplicates.ts';

const found = (...sources: string[]) =>
  duplicatesIn(new Map(sources.map((source, i) => [`${i}.ts`, source])));

test('finds a constant written twice, exported or not', () => {
  expect(found('const LIMIT = 5;\n', '/** Most. */\nexport const LIMIT = 5;\n')).toEqual([
    'LIMIT in 0.ts, LIMIT in 1.ts',
  ]);
});

test('finds a function that was copied and renamed', () => {
  const twice = (name: string) =>
    `function ${name}(n: number): number {\n  if (n > 9) return n;\n\n  return ${name}(n * 2);\n}\n`;
  expect(found(twice('grow'), `const X = 1;\n${twice('swell')}`)).toEqual([
    'grow in 0.ts, swell in 1.ts',
  ]);
});

test('leaves alone what only shares a name, and values that are merely used alike', () => {
  expect(found('const LIMIT = 5;\n', 'const LIMIT = 6;\n')).toEqual([]);
  expect(found('const house = builtHouse();\n', 'const house = builtHouse();\n')).toEqual([]);
});
