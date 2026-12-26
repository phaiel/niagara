import { useEffect, useState } from 'react';
import { useRemembered } from './remember.ts';

export const APPEARANCES = ['system', 'light', 'dark'] as const;
export type Appearance = (typeof APPEARANCES)[number];
export type Scheme = 'light' | 'dark';

const KEY = 'niagara.appearance';
const DARK = '(prefers-color-scheme: dark)';

/** Puts the choice on the page. System leaves the operating system to decide. */
export function applyAppearance(choice: Appearance): void {
  if (choice === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
}

function systemScheme(): Scheme {
  return typeof matchMedia === 'function' && matchMedia(DARK).matches ? 'dark' : 'light';
}

export function schemeOf(choice: Appearance): Scheme {
  return choice === 'system' ? systemScheme() : choice;
}

/** System, light or dark, kept in this browser and applied to the page. */
export function useAppearance(): {
  appearance: Appearance;
  pickAppearance: (value: Appearance) => void;
  scheme: Scheme;
} {
  const [appearance, pickAppearance] = useRemembered(KEY, APPEARANCES, 'system');
  const [scheme, setScheme] = useState<Scheme>(() => schemeOf(appearance));
  useEffect(() => {
    applyAppearance(appearance);
    setScheme(schemeOf(appearance));
    if (appearance !== 'system' || typeof matchMedia !== 'function') return;
    const media = matchMedia(DARK);
    const onChange = () => setScheme(schemeOf('system'));
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [appearance]);
  return { appearance, pickAppearance, scheme };
}
