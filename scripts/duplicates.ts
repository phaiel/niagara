// Fails when the same constant or function is written in two files: npm run duplicates
import { globSync, readFileSync } from 'node:fs';

type Declaration = { file: string; name: string; text: string };

/** Everything a file declares at its outer level, from the word `const` or `function` to the end of the statement. */
function declarationsIn(file: string, source: string): Declaration[] {
  // The formatter puts nothing but the start and the end of an outer statement in the first column.
  const outer =
    /^(?:export )?(?:const|(?:async )?function) (\w+)[^\n]*(?:\n(?:[ \t][^\n]*|[)}\]][^\n]*|(?=\n)))*/gm;
  return [...source.matchAll(outer)].map(([text, name = '']) => ({ file, name, text }));
}

const isFunction = ({ text }: Declaration) => /^(?:export )?(?:async )?function|=>/.test(text);
/** `const house = builtHouse()` may be said in every file: it is a use, not a definition. */
const defines = (declaration: Declaration) =>
  isFunction(declaration) || /^[A-Z][A-Z0-9_]+$/.test(declaration.name);

/** The same thing whatever it is called when it is a function, since a copy is often renamed; a value counts with its name. */
function meaning(declaration: Declaration): string {
  const { name, text } = declaration;
  const plain = text
    .replace(/^export /, '')
    .replace(/\s+/g, ' ')
    .trim();
  return isFunction(declaration) ? plain.replaceAll(new RegExp(`\\b${name}\\b`, 'g'), 'it') : plain;
}

/** One line for each thing that is written more than once. */
export function duplicatesIn(files: ReadonlyMap<string, string>): string[] {
  const byMeaning = Map.groupBy(
    [...files].flatMap(([file, source]) => declarationsIn(file, source)).filter(defines),
    meaning,
  );
  return [...byMeaning.values()]
    .filter((same) => new Set(same.map((d) => d.file)).size > 1)
    .map((same) => same.map(({ file, name }) => `${name} in ${file}`).join(', '));
}

if (import.meta.main) {
  const names = globSync('{apps,packages}/*/{src,scripts}/**/*.{ts,tsx}');
  const files = new Map(names.sort().map((name) => [name, readFileSync(name, 'utf8')]));
  const found = duplicatesIn(files);
  if (found.length) {
    console.error(`Written more than once:\n${found.map((line) => `  ${line}`).join('\n')}`);
    process.exit(1);
  }
}
