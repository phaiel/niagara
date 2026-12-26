import { type House, houses } from '@niagara/house';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { type Appearance, type Scheme, useAppearance } from './appearance.ts';
import { useRemembered } from './remember.ts';
import { type Scenario, USUAL } from './scenario.ts';

export const MODES = ['live', 'simulation'] as const;
export type Mode = (typeof MODES)[number];

const HOUSES = houses();
const HOUSE_IDS = HOUSES.map((h) => h.id);

type AppState = {
  houses: House[];
  house: House;
  pickHouse: (id: string) => void;
  mode: Mode;
  pickMode: (mode: Mode) => void;
  appearance: Appearance;
  pickAppearance: (appearance: Appearance) => void;
  scheme: Scheme;
  /** What the simulated house is living through. */
  scenario: Scenario;
  pickScenario: (scenario: Scenario) => void;
};
const AppContext = createContext<AppState | null>(null);

/** Which house, which data and which appearance the whole app is showing. */
export function AppProvider({ children }: { children: ReactNode }) {
  const [id, pickHouse] = useRemembered('niagara.house', HOUSE_IDS, 'today');
  // A hosted copy has no collector. Until this browser has chosen, show the house from Simulation.
  const [mode, pickMode] = useRemembered('niagara.mode', MODES, 'simulation');
  const { appearance, pickAppearance, scheme } = useAppearance();
  const [scenario, pickScenario] = useState(USUAL);
  useEffect(() => {
    try {
      if (localStorage.getItem('niagara.mode')) return;
    } catch {
      // A private window that refuses storage still gets the probe below.
    }
    let cancelled = false;
    fetch('/api/latest')
      .then((response) => {
        if (!cancelled && response.ok) pickMode('live');
      })
      .catch(() => {
        // No server: Simulation stays.
      });
    return () => {
      cancelled = true;
    };
  }, [pickMode]);
  const state = useMemo(() => {
    const house = HOUSES.find((h) => h.id === id);
    if (!house) throw new Error(`No house called ${id}`);
    return {
      houses: HOUSES,
      house,
      pickHouse,
      mode,
      pickMode,
      appearance,
      pickAppearance,
      scheme,
      scenario,
      pickScenario,
    };
  }, [id, pickHouse, mode, pickMode, appearance, pickAppearance, scheme, scenario]);
  return <AppContext value={state}>{children}</AppContext>;
}

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error('useApp needs an AppProvider above it');
  return state;
}
