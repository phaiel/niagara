const PATHS = {
  logo: 'M8.35 21.27A7.6 7.6 0 0 1 4.4 14.6C4.4 11.82 6.22 10.13 8.35 8.21ZM13.6 22.03A7.6 7.6 0 0 1 10.2 21.98V6.49C11.48 5.23 12.72 3.75 13.6 1.8ZM15.45 21.37V5.91C17.22 8.4 19.6 10.95 19.6 14.6A7.6 7.6 0 0 1 15.45 21.37Z',
  home: 'M4 10.5 12 4l8 6.5V20H4zM10 20v-5.5h4V20',
  system: 'M2 9h5v6H2zM17 2h5v6h-5zM17 16h5v6h-5zM7 12h5V5h5M12 12v7h5',
  history: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.5 2',
  heat: 'M4 4h16v16H4zM12 4v5M12 13v7M4 13h4.5M16 13h4',
  model: 'M4 20V4M4 20h16M7.5 16.5c3-.5 4-8 11-9M15 6l3.5 1.5L17 11',
  settings:
    'M4 8h8M18 8h2M4 16h2M12 16h8M15 5.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2M9 13.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  stale: 'M12 3l10 18H2zM12 9v5m0 3h.01',
  fault: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v6m0 3.5h.01',
  flame: 'M12 9c2 3 3 4 0 6-3-2-2-3 0-6z',
} as const;

export type IconName = keyof typeof PATHS;

/** Decoration beside a word. An icon that stands alone needs a label on its button. */
export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'logo' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'logo' ? '0.5' : '1.8'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
