import type { HistoryPoint } from '@niagara/telemetry';
import { useState } from 'react';
import { clock, day } from '../format.ts';
import styles from './Chart.module.css';

export type Line = {
  label: string;
  tone: 'ink' | 'heat' | 'cool' | 'quiet';
  points: HistoryPoint[];
};
type Frame = { from: number; to: number; low: number; high: number };

const SIZE = { width: 600, height: 160 };
const TICKS = 4;
const DAY_MS = 86_400_000;
/** The least the scale spans, so a steady room does not look restless. */
const MIN_SPAN = 4;

function frameOf(lines: Line[]): Frame | null {
  const points = lines.flatMap((l) => l.points);
  if (points.length < 2) return null;
  const times = points.map((p) => Date.parse(p.at));
  const values = points.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const pad = Math.max(0, MIN_SPAN - (high - low)) / 2;
  return {
    from: Math.min(...times),
    to: Math.max(...times),
    low: Math.floor(low - pad),
    high: Math.ceil(high + pad),
  };
}

const xOf = (f: Frame, at: string) => ((Date.parse(at) - f.from) / (f.to - f.from)) * SIZE.width;
const yOf = (f: Frame, value: number) =>
  SIZE.height - ((value - f.low) / (f.high - f.low)) * SIZE.height;

const pathOf = (f: Frame, points: HistoryPoint[]) =>
  points
    .map((p, i) => `${i ? 'L' : 'M'}${xOf(f, p.at).toFixed(1)} ${yOf(f, p.value).toFixed(1)}`)
    .join('');

const nearest = (points: HistoryPoint[], at: number) =>
  points.reduce<HistoryPoint | undefined>(
    (best, p) =>
      best && Math.abs(Date.parse(best.at) - at) <= Math.abs(Date.parse(p.at) - at) ? best : p,
    undefined,
  );

/** Lines over time. Pointing at it reads every line at that moment. */
export function Chart({ lines, write }: { lines: Line[]; write: (value: number) => string }) {
  const [pointed, setPointed] = useState<number | null>(null);
  const frame = frameOf(lines);
  if (!frame) return <p className={styles.empty}>No readings</p>;

  const span = frame.to - frame.from;
  const at = frame.from + (pointed ?? 1) * span;
  const mark = pointed === null ? null : pointed * SIZE.width;
  const when = (time: number) => {
    const iso = new Date(time).toISOString();
    return span > 2 * DAY_MS ? day(iso) : clock(iso);
  };
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.legend}>
        {lines.map((line) => (
          <span key={line.label}>
            <i className={`${styles.key} ${styles[line.tone]}`} />
            {line.label} <b>{write(nearest(line.points, at)?.value ?? Number.NaN)}</b>
          </span>
        ))}
        <span className={styles.when}>{pointed === null ? '' : when(at)}</span>
      </figcaption>
      <div className={styles.plot}>
        <svg
          viewBox={`0 0 ${SIZE.width} ${SIZE.height}`}
          preserveAspectRatio="none"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setPointed(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
          }}
          onPointerLeave={() => setPointed(null)}
        >
          <title>{lines.map((line) => line.label).join(', ')}</title>
          {lines.map((line) => (
            <path
              key={line.label}
              className={`${styles.line} ${styles[line.tone]}`}
              d={pathOf(frame, line.points)}
            />
          ))}
          {mark === null ? null : (
            <line className={styles.mark} x1={mark} x2={mark} y1={0} y2={SIZE.height} />
          )}
        </svg>
        <span className={styles.high}>{write(frame.high)}</span>
        <span className={styles.low}>{write(frame.low)}</span>
      </div>
      <div className={styles.axis}>
        {Array.from({ length: TICKS + 1 }, (_, i) => frame.from + (i / TICKS) * span).map(
          (time) => (
            <span key={time}>{when(time)}</span>
          ),
        )}
      </div>
    </figure>
  );
}
