import { describe, expect, test } from 'vitest';
import { knownShare, preferring, type Recording, type Samples, trackOf } from './recording.ts';

const recordingOf = (samples: Samples): Recording => ({
  startMs: 0,
  days: 1,
  samples: new Map([['it', samples]]),
});
const every = { signal: 'it', everySeconds: 120 };

test('a temperature is on its way between two readings; a valve stays where it was', () => {
  const recording = recordingOf({ at: [0, 4], values: [60, 64] });
  const at2 = (between: 'moves' | 'stays') => trackOf(recording, { ...every, between })?.values[2];
  expect(at2('moves')).toBe(62);
  expect(at2('stays')).toBe(60);
});

describe('a silent source', () => {
  const recording = recordingOf({ at: [100, 102, 200], values: [1, 0, 1] });
  const known = (between: 'moves' | 'stays', minute: number) =>
    trackOf(recording, { ...every, between })?.known[minute];

  test('is known until it has missed five reports, then not until it speaks again', () => {
    expect(known('stays', 112)).toBe(1);
    expect(known('stays', 113)).toBe(0);
    expect(known('stays', 200)).toBe(1);
  });

  test('tells nothing about a long gap, even though both its ends are known', () => {
    expect(known('moves', 101)).toBe(1);
    expect(known('moves', 105)).toBe(0);
  });

  test('is not known before it first spoke', () => {
    expect(known('stays', 99)).toBe(0);
    expect(known('moves', 99)).toBe(0);
  });
});

test('a signal that never reported is nothing, not zeros', () => {
  expect(trackOf(recordingOf({ at: [], values: [] }), { ...every, between: 'moves' })).toBeNull();
});

test('a second source fills in only what the first does not know', () => {
  const track = (values: number[], known: number[]) => ({
    values: Float64Array.from(values),
    known: Uint8Array.from(known),
  });
  const both = preferring(track([1, 2, 3], [1, 0, 0]), track([7, 8, 9], [1, 1, 0]));
  expect([...(both?.values ?? [])]).toEqual([1, 8, 3]);
  expect(knownShare(both, 0, 3)).toBeCloseTo(2 / 3);
});
