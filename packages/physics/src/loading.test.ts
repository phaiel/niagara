import { expect, test, vi } from 'vitest';

test('loading the physics cannot fail, even when no house has a reading', async () => {
  vi.doMock('@niagara/house', async (original) => ({
    ...(await original<typeof import('@niagara/house')>()),
    houses: () => [],
  }));
  const { calibratedModel } = await import('./index.ts');
  const { houses } = await vi.importActual<typeof import('@niagara/house')>('@niagara/house');
  const [house] = houses();
  expect(() => house && calibratedModel(house)).toThrow('No house has an energy reading');
});
