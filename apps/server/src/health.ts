import type { SourceHealth } from '@niagara/telemetry';

type Source = SourceHealth['source'];

/** Whether each source is answering, kept in memory: after a restart it is unknown until the source is tried. */
export type Health = {
  ok: (source: Source, at?: Date) => void;
  down: (source: Source, problem: string) => void;
  all: () => SourceHealth[];
};

export function createHealth(): Health {
  const states = new Map<Source, SourceHealth>(
    (['viessmann', 'mqtt', 'weather'] as const).map((source) => [
      source,
      { source, connected: false, lastReadingAt: null, problem: 'Not set up' },
    ]),
  );
  const change = (source: Source, next: Partial<SourceHealth>) => {
    const state = states.get(source);
    if (state) states.set(source, { ...state, ...next });
  };
  return {
    ok: (source, at) =>
      change(source, {
        connected: true,
        problem: null,
        ...(at ? { lastReadingAt: at.toISOString() } : {}),
      }),
    down: (source, problem) => change(source, { connected: false, problem }),
    all: () => [...states.values()],
  };
}
