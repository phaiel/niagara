import type { Area, House } from '@niagara/house';
import {
  ageSeconds,
  areaSignals,
  type Reading,
  type Signal,
  type SourceHealth,
  type Status,
  signalsOf,
  statusOf,
  valveSignal,
} from '@niagara/telemetry';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from './api.ts';
import { useApp } from './app.tsx';
import { simulateCycles, simulateEvents, simulateHistory, simulateLatest } from './simulation.ts';
import { useTraits } from './tuning.ts';

const REFRESH_MS = 15_000;

/** The newest readings, asked by signal id. */
export type Readings = {
  value: (signal: string) => number | null;
  /** An on/off point; null when it is not known. */
  isOn: (signal: string) => boolean | null;
  status: (signal: string) => Status;
  sources: SourceHealth[];
  /** Seconds since anything last reported; null when nothing has. */
  ageSeconds: number | null;
  /** Whether the server could be reached at all. */
  reachable: boolean;
  /** Live data has not answered yet, so a missing source is not a fault. */
  pending: boolean;
};

function readingsOf(signals: Signal[], readings: Reading[], now: Date) {
  const bySignal = new Map(readings.map((r) => [r.signal, r]));
  const every = new Map(signals.map((s) => [s.id, s.everySeconds]));
  const value = (id: string) => bySignal.get(id)?.value ?? null;
  const ages = readings.map((r) => ageSeconds(r.at, now));
  return {
    value,
    isOn: (id: string) => {
      const found = value(id);
      return found === null ? null : found === 1;
    },
    status: (id: string) => statusOf(bySignal.get(id), every.get(id) ?? 0, now),
    ageSeconds: ages.length ? Math.max(0, Math.min(...ages)) : null,
  };
}

/** Whose data to ask for: the server's, or a simulated house's. Also what tells one answer from another. */
function useSource() {
  const { house, mode, scenario } = useApp();
  const traits = useTraits();
  return useMemo(
    () => (mode === 'simulation' ? { houseId: house.id, scenario, traits } : null),
    [mode, house, scenario, traits],
  );
}

export function useReadings(): Readings {
  const { house } = useApp();
  const simulated = useSource();
  const signals = useMemo(() => signalsOf(house), [house]);
  const { mode } = useApp();
  const { data, isError, failureCount, dataUpdatedAt } = useQuery({
    queryKey: ['latest', house.id, simulated],
    queryFn: () => (simulated ? simulateLatest(simulated, new Date()) : api.latest()),
    refetchInterval: REFRESH_MS,
  });
  return useMemo(
    () => ({
      ...readingsOf(signals, data?.readings ?? [], new Date(dataUpdatedAt)),
      sources: data?.sources ?? [],
      // A failed try is enough: React Query keeps isError false while it retries.
      reachable: data !== undefined || (!isError && failureCount === 0),
      pending: mode !== 'simulation' && data === undefined && failureCount === 0 && !isError,
    }),
    [signals, data, dataUpdatedAt, isError, failureCount, mode],
  );
}

export function useHistory(signals: string[], hours: number) {
  const { house } = useApp();
  const simulated = useSource();
  return useQuery({
    queryKey: ['history', house.id, simulated, signals, hours],
    queryFn: () =>
      simulated
        ? simulateHistory(simulated, signals, hours, new Date())
        : api.history(signals, hours),
  }).data;
}

export function useEvents() {
  const { house } = useApp();
  const simulated = useSource();
  return useQuery({
    queryKey: ['events', house.id, simulated],
    queryFn: () => (simulated ? simulateEvents(simulated, new Date()) : api.events()),
    refetchInterval: REFRESH_MS,
  }).data;
}

export function useCycles(hours: number) {
  const simulated = useSource();
  return useQuery({
    queryKey: ['cycles', simulated, hours],
    queryFn: () => (simulated ? simulateCycles(simulated, hours, new Date()) : api.cycles(hours)),
  }).data;
}

/** One thermostat and its valves, read together: they are two parts of one control. */
export type Control = {
  temperature: number | null;
  setpoint: number | null;
  calling: boolean | null;
  /** Open when any of its valves is. */
  open: boolean | null;
  status: Status;
};

export function controlOf({ id, thermostat }: Area, readings: Readings): Control {
  const ids = areaSignals(id);
  const valves = (thermostat?.valves ?? []).map((v) => readings.isOn(valveSignal(v.id)));
  const known = valves.filter((v) => v !== null);
  return {
    temperature: readings.value(ids.temperature),
    setpoint: readings.value(ids.setpoint),
    calling: readings.isOn(ids.call),
    open: known.length ? known.includes(true) : null,
    status: readings.status(ids.temperature),
  };
}

export const heatedAreas = ({ areas }: House) => areas.filter((a) => a.thermostat);
