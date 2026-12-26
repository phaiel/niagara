import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

/** `nickel` on the path, or wherever NICKEL points. */
const COMMAND = process.env.NICKEL ?? 'nickel';
export const FOLDER = join(import.meta.dirname, '..', 'nickel');
export const MAX_BYTES = 64_000_000;

type Result = { ok: true; json: unknown } | { ok: false; problem: string };

export const hasNickel = () => spawnSync(COMMAND, ['--version']).status === 0;

/** Works out a Nickel expression, with imports relative to the house's Nickel folder. */
export function evaluate(expression: string): Result {
  const { status, stdout, stderr } = spawnSync(COMMAND, ['export', '-I', FOLDER], {
    input: expression,
    encoding: 'utf8',
    maxBuffer: MAX_BYTES,
  });
  return status === 0 ? { ok: true, json: JSON.parse(stdout) } : { ok: false, problem: stderr };
}

/** The files that are not laid out as `nickel format` would. */
export const untidy = (files: string[]) =>
  files.filter(
    (file) => spawnSync(COMMAND, ['format', '--check', join(FOLDER, file)]).status !== 0,
  );
