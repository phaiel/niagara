// The hosted schema for tests: every drizzle migration, in order.
import {readdirSync, readFileSync} from 'node:fs';

export const migrations = () =>
  readdirSync('drizzle')
    .filter(f => f.endsWith('.sql'))
    .sort()
    .map(f => readFileSync('drizzle/' + f, 'utf8'));
