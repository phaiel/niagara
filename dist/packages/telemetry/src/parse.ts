// Turns what a source sends into a number, or null when it cannot be one. On/off points become 1 and 0.
import type { Unit } from './signals.ts';

const ON = new Set(['on', 'true', '1', 'open', 'heating']);
const OFF = new Set(['off', 'false', '0', 'closed', 'idle']);

const FREEZING_F = 32;
const F_PER_C = 1.8;
export const celsiusToF = (c: number) => c * F_PER_C + FREEZING_F;

function onOff(raw: unknown): number | null {
  const word = String(raw).trim().toLowerCase();
  if (ON.has(word)) return 1;
  return OFF.has(word) ? 0 : null;
}

function finite(raw: unknown): number | null {
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export const parseValue = (unit: Unit | null, raw: unknown): number | null =>
  unit === null ? onOff(raw) : finite(raw);
