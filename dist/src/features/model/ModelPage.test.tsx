// @vitest-environment jsdom
import type { Trial, Tuning } from '@niagara/telemetry';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { AppProvider } from '../../data/app.tsx';
import { ModelPage } from './ModelPage.tsx';

const trial = (adopted: boolean): Trial => ({
  trainedFrom: '2027-01-07T05:00:00.000Z',
  testedFrom: '2027-01-14T05:00:00.000Z',
  testedTo: '2027-01-17T05:00:00.000Z',
  traits: [{ id: 'heat_loss', value: 0.82, low: 0.76, high: 0.88 }],
  before: { roomsF: 2.4, heat: 0.12 },
  after: { roomsF: 0.31, heat: null },
  adopted,
});

function show(tuning: Tuning) {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(tuning)));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AppProvider>
        <ModelPage />
      </AppProvider>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const row = (name: string) =>
  within(screen.getByRole('cell', { name }).closest('tr') as HTMLElement);

test('says what was learned, and how sure it is', async () => {
  show({ current: trial(true), trials: [trial(true)], days: { usable: 12, needed: 10 } });
  await screen.findByText('82%');
  expect(row('Heat loss').getByText('76–88%')).toBeDefined();
  expect(row('Sun').getAllByText('–')).toHaveLength(2);
  expect(screen.getAllByText('±0.3°')).toHaveLength(2);
});

test('a night that did no better leaves the old model’s accuracy on show', async () => {
  show({ current: null, trials: [trial(false)], days: { usable: 10, needed: 10 } });
  expect(await screen.findByText('±2.4°')).toBeDefined();
  expect(screen.getByText('Kept old')).toBeDefined();
});

test('before there is enough to learn from, it counts the days', async () => {
  show({ current: null, trials: [], days: { usable: 3, needed: 10 } });
  expect(await screen.findByText('3 / 10')).toBeDefined();
});
