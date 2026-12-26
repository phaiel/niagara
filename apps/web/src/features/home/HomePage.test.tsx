// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { AppProvider } from '../../data/app.tsx';
import { HomePage } from './HomePage.tsx';

function show(mode: 'live' | 'simulation') {
  localStorage.setItem('niagara.mode', mode);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AppProvider>
        <HomePage />
      </AppProvider>
    </QueryClientProvider>,
  );
}
afterEach(cleanup);

test('counts the rooms that are warm enough', async () => {
  show('simulation');
  expect(await screen.findByText('7 / 7')).toBeDefined();
});

test('a room shows its thermostat and valve as one control', async () => {
  show('simulation');
  await userEvent.click(await screen.findByRole('button', { name: 'Laundry' }));
  const panel = within(screen.getByRole('complementary'));
  expect(panel.getByRole('heading', { name: 'Laundry' })).toBeDefined();
  for (const label of ['Temperature', 'Call', 'Valve'])
    expect(panel.getByText(label)).toBeDefined();
});

test('without a server it shows no numbers rather than old ones', async () => {
  show('live');
  expect((await screen.findAllByText('–')).length).toBeGreaterThan(2);
  expect(screen.queryByText('7 / 7')).toBeNull();
});
