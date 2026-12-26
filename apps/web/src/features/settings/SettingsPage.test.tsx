// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { AppProvider } from '../../data/app.tsx';
import { SettingsPage } from './SettingsPage.tsx';

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AppProvider>
        <SettingsPage />
      </AppProvider>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

test('Appearance offers System, Light and Dark', () => {
  show();
  for (const label of ['System', 'Light', 'Dark'])
    expect(screen.getByRole('button', { name: label })).toBeDefined();
});

test('Dark puts the page in the dark scheme and keeps the choice', async () => {
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Dark' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(localStorage.getItem('niagara.appearance')).toBe('dark');
});

test('without a server it says the server is not reachable', async () => {
  localStorage.setItem('niagara.mode', 'live');
  show();
  expect(await screen.findByText('Not reachable')).toBeDefined();
});
