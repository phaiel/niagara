import { type House, houses } from '@niagara/house';
import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';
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
  /** What the simulated house is living through. */
  scenario: Scenario;
  pickScenario: (scenario: Scenario) => void;
};
const AppContext = createContext<AppState | null>(null);

/** Which house and which data the whole app is showing. */
export function AppProvider({ children }: { children: ReactNode }) {
  const [id, pickHouse] = useRemembered('niagara.house', HOUSE_IDS, 'today');
  const [mode, pickMode] = useRemembered('niagara.mode', MODES, 'live');
  const [scenario, pickScenario] = useState(USUAL);
  const state = useMemo(() => {
    const house = HOUSES.find((h) => h.id === id);
    if (!house) throw new Error(`No house called ${id}`);
    return { houses: HOUSES, house, pickHouse, mode, pickMode, scenario, pickScenario };
  }, [id, pickHouse, mode, pickMode, scenario]);
  return <AppContext value={state}>{children}</AppContext>;
}

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error('useApp needs an AppProvider above it');
  return state;
}
