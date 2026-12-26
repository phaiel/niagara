// How the app writes every quantity and state. Screens call these; none formats a number or words a state itself.
import type { Status, TunedTrait, Unit } from '@niagara/telemetry';

/** Shown when there is nothing to show. */
export const NONE = '–';
const MINUS = '\u2212';

type Style = { suffix: string; decimals: number; step?: number };

const STYLES: Record<Unit, Style> = {
  '°F': { suffix: '°', decimals: 0 },
  '%': { suffix: '%', decimals: 0 },
  h: { suffix: ' h', decimals: 0 },
  starts: { suffix: '', decimals: 0 },
  'm³': { suffix: ' m³', decimals: 1 },
  gpm: { suffix: ' gpm', decimals: 1 },
  'Btu/h': { suffix: ' Btu/h', decimals: 0, step: 10 },
  'W/m²': { suffix: ' W/m²', decimals: 0 },
};

function write(value: number | null | undefined, { suffix, decimals, step = 1 }: Style): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NONE;
  const rounded = step > 1 ? Math.round(value / step) * step : value;
  const text = Math.abs(rounded).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const isZero = Number(text.replaceAll(',', '')) === 0;
  return `${rounded < 0 && !isZero ? MINUS : ''}${text}${suffix}`;
}

type Value = number | null | undefined;

export const quantity = (value: Value, unit: Unit) => write(value, STYLES[unit]);
/** Water, setpoints and outdoors, to a degree. */
export const degrees = (value: Value) => write(value, STYLES['°F']);
/** Rooms and temperature differences, to a tenth. */
export const roomDegrees = (value: Value) => write(value, { suffix: '°', decimals: 1 });
export const btuh = (value: Value) => write(value, STYLES['Btu/h']);
/** The same heat where a heading already gives the unit. */
export const heat = (value: Value) => write(value, { ...STYLES['Btu/h'], suffix: '' });

const PERCENT = 100;
const percent = (value: Value) => (typeof value === 'number' ? value * PERCENT : null);
/** A share of something, as a percentage. */
export const share = (value: Value) => write(percent(value), STYLES['%']);
export const shareRange = ({ low, high }: Pick<TunedTrait, 'low' | 'high'>) =>
  `${write(percent(low), { ...STYLES['%'], suffix: '' })}–${share(high)}`;
/** How far off a model usually is. */
const eitherWay = (text: string) => (text === NONE ? NONE : `±${text}`);
export const within = (value: Value) => eitherWay(roomDegrees(value));
export const withinShare = (value: Value) => eitherWay(share(value));

/** What each kind of on/off point is called when it is on and off. */
const STATES = { burner: ['On', 'Off'], call: ['On', 'Off'], valve: ['Open', 'Closed'] } as const;
export type StateKind = keyof typeof STATES;
export function stateWord(kind: StateKind, on: boolean | null): string {
  if (on === null) return NONE;
  return STATES[kind][on ? 0 : 1];
}

export const STATUS_WORDS: Record<Status, string> = {
  ok: 'OK',
  stale: 'Stale',
  fault: 'Fault',
  unknown: 'Unknown',
};

export const clock = (at: string) =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const day = (at: string) =>
  new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;
/** A stretch of time in its largest sensible unit. */
export function span(seconds: number): string {
  if (seconds < MINUTE) return 'Now';
  if (seconds < HOUR) return `${Math.round(seconds / MINUTE)} min`;
  if (seconds < 2 * DAY) return `${Math.round(seconds / HOUR)} h`;
  return `${Math.round(seconds / DAY)} d`;
}
