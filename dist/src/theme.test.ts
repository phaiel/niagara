import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const THEME = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');
const PAIR = /--([\w-]+):\s*light-dark\((#[0-9a-f]{3,8}),\s*(#[0-9a-f]{3,8})\)/gi;
const COLORS = Object.fromEntries(
  [...THEME.matchAll(PAIR)].map((match) => [match[1], { light: match[2], dark: match[3] }]),
);

const EXPECTED = [
  'ink',
  'text-2',
  'text-3',
  'canvas',
  'paper',
  'fill',
  'fill-strong',
  'hair',
  'hair-strong',
  'wall',
  'partition',
  'fixture',
  'radiator',
  'wire',
  'on',
  'heat',
  'heat-strong',
  'heat-tint',
  'cool',
  'cool-strong',
  'cool-tint',
  'warn',
  'fault',
];

/** Body text keeps 4.5:1. Status colors keep a 3:1 floor, except the stronger heat and cold. */
const TEXT = { ink: 4.5, 'text-2': 4.5, 'text-3': 4.5, warn: 4.5, fault: 4.5, wire: 4.5 };
const STATUS = { on: 3, heat: 3, 'heat-strong': 4.5, cool: 3, 'cool-strong': 4.5 };
const SLACK = 0.05;
const SRGB = 0.04045;
const LINEAR = 12.92;
const GAMMA = 2.4;
const OFFSET = 0.055;
const SCALE = 1.055;
const RADIX = 16;

function channel(value: number): number {
  const n = value / 255;
  return n <= SRGB ? n / LINEAR : ((n + OFFSET) / SCALE) ** GAMMA;
}

function luminance(hex: string): number {
  const digits = hex.slice(1);
  const r = channel(Number.parseInt(digits.slice(0, 2), RADIX));
  const g = channel(Number.parseInt(digits.slice(2, 4), RADIX));
  const b = channel(Number.parseInt(digits.slice(4, 6), RADIX));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const left = luminance(a);
  const right = luminance(b);
  const hi = Math.max(left, right);
  const lo = Math.min(left, right);
  return (hi + 0.05) / (lo + 0.05);
}

test('every color has a light and a dark value', () => {
  expect(Object.keys(COLORS).sort()).toEqual([...EXPECTED].sort());
  expect(THEME).toContain(':root[data-theme="light"]');
  expect(THEME).toContain(':root[data-theme="dark"]');
});

test.each(['light', 'dark'] as const)('%s text meets its contrast floor on paper', (scheme) => {
  const paper = COLORS.paper?.[scheme];
  if (!paper) throw new Error('theme.css has no --paper');
  for (const [token, floor] of Object.entries({ ...TEXT, ...STATUS })) {
    const color = COLORS[token]?.[scheme];
    if (!color) throw new Error(`theme.css has no --${token}`);
    expect(contrast(color, paper) + SLACK).toBeGreaterThanOrEqual(floor);
  }
});
