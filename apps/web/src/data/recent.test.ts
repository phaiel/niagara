import { expect, test } from 'vitest';
import { recentAnswers } from './recent.ts';

test('an answer carries on from the one before it', async () => {
  const ask = recentAnswers<number>(2);
  const addOne = async (before?: Promise<number>) => ((await before) ?? 0) + 1;
  await ask('a', addOne);
  expect(await ask('a', addOne)).toBe(2);
});

test('a failure is forgotten, so asking again tries again', async () => {
  const ask = recentAnswers<string>(2);
  await expect(ask('a', () => Promise.reject(new Error('No luck')))).rejects.toThrow('No luck');
  expect(await ask('a', async (before) => (await before) ?? 'fresh')).toBe('fresh');
});

test('only the latest few are kept', async () => {
  const ask = recentAnswers<string>(2);
  for (const key of ['a', 'b', 'c']) await ask(key, async () => key);
  expect(await ask('a', async (before) => (await before) ?? 'forgotten')).toBe('forgotten');
});
