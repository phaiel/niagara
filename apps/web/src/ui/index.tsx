import type { Status } from '@niagara/telemetry';
import type { ReactNode } from 'react';
import { STATUS_WORDS, type StateKind, stateWord } from '../format.ts';
import { Icon } from './Icon.tsx';
import styles from './ui.module.css';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`${styles.card} ${className}`}>{children}</section>;
}

/** A titled group of rows inside a card or panel. */
export function Section({
  title,
  action,
  children,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.section}>
      {title ? (
        <div className={styles.heading}>
          <h2>{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export const Rows = ({ children }: { children: ReactNode }) => <dl>{children}</dl>;

/** A label and its value: every one in the app is this line. */
export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Filled when on, a ring when off, so its shape says it as well as its color. */
export const Light = ({ on }: { on: boolean }) => (
  <i className={`${styles.light} ${on ? styles.lit : ''}`} aria-hidden="true" />
);

/** An on/off point: its word and its light. Unknown is a dash, never "Off". */
export function OnOff({ kind, on }: { kind: StateKind; on: boolean | null }) {
  return (
    <span className={styles.state}>
      {stateWord(kind, on)}
      {on === null ? null : <Light on={on} />}
    </span>
  );
}

/** Nothing for a good reading; an icon and a word for one that cannot be trusted. */
export function StatusMark({ status }: { status: Status }) {
  if (status === 'ok' || status === 'unknown') return null;
  return (
    <span className={`${styles.status} ${styles[status]}`}>
      <Icon name={status} />
      {STATUS_WORDS[status]}
    </span>
  );
}

type Choice<T extends string> = { value: T; label: string };
type Picker<T extends string> = {
  label: string;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
};

export function Segments<T extends string>({ label, options, value, onChange }: Picker<T>) {
  return (
    <fieldset className={styles.segments} aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

export function Select<T extends string>({ label, options, value, onChange }: Picker<T>) {
  return (
    <select
      className={styles.select}
      aria-label={label}
      value={value}
      onChange={(event) => {
        const picked = options.find((option) => option.value === event.target.value);
        if (picked) onChange(picked.value);
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Table({ columns, children }: { columns: string[]; children: ReactNode }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
