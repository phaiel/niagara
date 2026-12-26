import { type House, houses } from '@niagara/house';
import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { type Appearance, type Scheme, useAppearance } from './appearance.ts';
import { useRemembered } from './remember.ts';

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
};
const AppContext = createContext<AppState | null>(null);

/** Which house, which data and which appearance the whole app is showing. */
export function AppProvider({ children }: { children: ReactNode }) {
  const [id, pickHouse] = useRemembered('niagara.house', HOUSE_IDS, 'today');
  const [mode, pickMode] = useRemembered('niagara.mode', MODES, 'live');
  const { appearance, pickAppearance, scheme } = useAppearance();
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
    };
  }, [id, pickHouse, mode, pickMode, appearance, pickAppearance, scheme]);
  return <AppContext value={state}>{children}</AppContext>;
}

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error('useApp needs an AppProvider above it');
  return state;
}
