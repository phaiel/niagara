import type { Traits } from '@niagara/physics';
import type { Trial } from '@niagara/telemetry';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from './api.ts';

/** It changes once a night. */
const REFRESH_MS = 600_000;

/** What the readings have taught about the house; undefined while the server has not said. */
export const useTuning = () =>
  useQuery({ queryKey: ['tuning'], queryFn: api.tuning, refetchInterval: REFRESH_MS });

export const traitsFrom = (trial: Trial | null | undefined): Traits =>
  Object.fromEntries((trial?.traits ?? []).map(({ id, value }) => [id, value]));

/** What every model in the app is corrected by. Without a server, or before anything is learned, nothing. */
export function useTraits(): Traits {
  const current = useTuning().data?.current;
  return useMemo(() => traitsFrom(current), [current]);
}
