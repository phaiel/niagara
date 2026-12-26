import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { houses } from '@niagara/house';
import { signalsOf } from '@niagara/telemetry';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { type Feature, RateLimited, viessmannClient } from './client.ts';
import { readingsFrom } from './readings.ts';
import { codeFrom } from './redirect.ts';
import { saveTokens, tokenSource } from './tokens.ts';

const house = houses()[0];
if (!house) throw new Error('No house');
const signals = signalsOf(house);
const ids = { installation: '1', gateway: '2', device: '0' };
const answer = (status: number, body: unknown, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });

afterEach(() => vi.unstubAllGlobals());

const feature = (name: string, properties: Feature['properties']): Feature => ({
  feature: name,
  isEnabled: true,
  isReady: true,
  properties,
});

describe('readings', () => {
  const at = new Date('2026-12-25T12:00:00Z');
  const outdoor = (properties: Feature['properties']) =>
    readingsFrom(signals, [feature('heating.sensors.temperature.outside', properties)], at).find(
      (r) => r.signal === 'outdoor.temperature',
    );

  test('Celsius becomes Fahrenheit', () => {
    expect(outdoor({ value: { value: -10, unit: 'celsius' } })?.value).toBe(14);
  });
  test('a sensor that is not connected gives an invalid reading', () => {
    const broken = { value: { value: 20, unit: 'celsius' }, status: { value: 'notConnected' } };
    expect(outdoor(broken)).toMatchObject({ value: null, quality: 'invalid' });
  });
});

describe('client', () => {
  test('a refused token is renewed once', async () => {
    const calls = vi
      .fn()
      .mockResolvedValueOnce(answer(401, {}))
      .mockResolvedValueOnce(answer(200, { data: [] }));
    vi.stubGlobal('fetch', calls);
    const token = vi.fn().mockResolvedValue('token');
    expect(await viessmannClient(token, ids).features()).toEqual([]);
    expect(token.mock.calls).toEqual([[{ refused: false }], [{ refused: true }]]);
  });
  test('a rate limit asks for at least 15 minutes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(429, {}, { 'retry-after': '30' })));
    const poll = viessmannClient(async () => 'token', ids).features();
    await expect(poll).rejects.toThrow(RateLimited);
    await expect(poll).rejects.toMatchObject({ retrySeconds: 900 });
  });
});

describe('tokens', () => {
  const file = async () => join(await mkdtemp(join(tmpdir(), 'niagara-')), 'token.json');

  test('are readable by their owner only', async () => {
    const path = await file();
    await saveTokens(path, { accessToken: 'a', refreshToken: 'r', expiresAt: 0 });
    expect((await stat(path)).mode & 0o777).toBe(0o600);
  });
  test('are refreshed when they have run out, and the refresh token is kept', async () => {
    const path = await file();
    await saveTokens(path, { accessToken: 'old', refreshToken: 'r', expiresAt: 0 });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(answer(200, { access_token: 'new', expires_in: 3600 })),
    );
    expect(await tokenSource(path, 'client')()).toBe('new');
    expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({
      accessToken: 'new',
      refreshToken: 'r',
    });
  });
  test('a missing file reads as not signed in', async () => {
    await expect(tokenSource(await file(), 'client')()).rejects.toThrow('Not signed in');
  });
});

describe('the address after sign-in', () => {
  const redirect = 'http://localhost:4200';
  test('gives its code', () => {
    expect(codeFrom(`${redirect}/?code=abc&state=s`, redirect, 's')).toBe('abc');
  });
  test.each([
    ['https://elsewhere.example/?code=abc&state=s', 'not the redirect'],
    [`${redirect}/?code=abc&state=other`, 'another sign-in'],
    [`${redirect}/?state=s`, 'no code'],
  ])('%s is refused', (address, reason) => {
    expect(() => codeFrom(address, redirect, 's')).toThrow(reason);
  });
});
