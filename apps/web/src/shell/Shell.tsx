import { type ReactNode, useEffect, useRef } from 'react';
import { Link, useRoute } from 'wouter';
import { type Mode, useApp } from '../data/app.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Select } from '../ui/index.tsx';
import styles from './Shell.module.css';

const PAGES: { path: string; label: string; icon: IconName; live: boolean }[] = [
  { path: '/', label: 'Home', icon: 'home', live: true },
  { path: '/system', label: 'System', icon: 'system', live: true },
  { path: '/history', label: 'History', icon: 'history', live: true },
  { path: '/heat', label: 'Plan', icon: 'heat', live: false },
  { path: '/model', label: 'Model', icon: 'model', live: true },
  { path: '/settings', label: 'Settings', icon: 'settings', live: false },
];
const MODES: { value: Mode; label: string }[] = [
  { value: 'live', label: 'Live' },
  { value: 'simulation', label: 'Simulation' },
];
const NARROW = '(width < 900px)';

function PageLink({ path, label, icon }: { path: string; label: string; icon: IconName }) {
  const [active] = useRoute(path);
  return (
    <Link href={path} className={styles.link} {...(active ? { 'aria-current': 'page' } : {})}>
      <Icon name={icon} size={18} />
      <span>{label}</span>
    </Link>
  );
}

/** The sidebar and the page beside it. A planned house has no live pages. */
export function Shell({ children }: { children: ReactNode }) {
  const { house, houses, pickHouse, mode, pickMode } = useApp();
  return (
    <div className={styles.shell}>
      <div className={styles.brand}>
        <span className={styles.logo}>
          <Icon name="logo" size={22} />
        </span>
        <Select
          label="House"
          options={houses.map((h) => ({ value: h.id, label: h.name }))}
          value={house.id}
          onChange={pickHouse}
        />
      </div>
      <nav className={styles.side} aria-label="Pages">
        {PAGES.filter((page) => house.built || !page.live).map((page) => (
          <PageLink key={page.path} {...page} />
        ))}
      </nav>
      {house.built ? (
        <div className={styles.mode}>
          <Select label="Data" options={MODES} value={mode} onChange={pickMode} />
        </div>
      ) : (
        <div className={styles.mode} />
      )}
      <main className={styles.main}>{children}</main>
    </div>
  );
}

/** A page: a bar of controls or readouts, what it is about, and a panel of detail beside it. */
export function Page({
  bar,
  children,
  panel,
  panelKey,
}: {
  bar: ReactNode;
  children: ReactNode;
  panel?: ReactNode;
  /** Changes when the panel is about a different thing, so a phone can bring it into view. */
  panelKey?: string | null;
}) {
  const detail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!panelKey || typeof matchMedia !== 'function') return;
    if (matchMedia(NARROW).matches) detail.current?.scrollIntoView({ block: 'start' });
  }, [panelKey]);
  return (
    <div className={panel === undefined ? styles.single : styles.split}>
      <div className={styles.column}>
        <header className={styles.bar}>{bar}</header>
        <div className={styles.body}>{children}</div>
      </div>
      {panel === undefined ? null : (
        <aside ref={detail} className={styles.panel}>
          {panel}
        </aside>
      )}
    </div>
  );
}

/** One figure in the bar. */
export const Readout = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className={styles.readout}>
    <span>{label}</span>
    <b>{children}</b>
  </div>
);
