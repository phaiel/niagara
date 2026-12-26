import type { House } from '@niagara/house';
import { areaSignals, BOILER, circuitSignals, valveSignal } from '@niagara/telemetry';
import { useMemo } from 'react';
import { useApp } from '../../data/app.tsx';
import { type Readings, useEvents } from '../../data/readings.ts';
import { SCENARIO_CHOICES, timingQuestions } from '../../data/scenario.ts';
import { btuh, clock, degrees, type StateKind } from '../../format.ts';
import { OnOff, Row, Rows, Section, Select, StatusMark } from '../../ui/index.tsx';
import styles from './home.module.css';

const RECENT = 8;
const POINT_WORDS: Record<StateKind, string> = { burner: 'Burner', call: 'Call', valve: 'Valve' };

/** What each on/off signal is called: its area and what kind of point it is. */
function pointNames({ areas }: House): Map<string, { name: string; kind: StateKind }> {
  const names = new Map<string, { name: string; kind: StateKind }>([
    [BOILER.burning, { name: 'Boiler', kind: 'burner' }],
  ]);
  for (const { id, name, thermostat } of areas) {
    if (!thermostat) continue;
    names.set(areaSignals(id).call, { name, kind: 'call' });
    for (const valve of thermostat.valves)
      names.set(valveSignal(valve.id), { name, kind: 'valve' });
  }
  return names;
}

function RecentEvents() {
  const { house } = useApp();
  const events = useEvents() ?? [];
  const names = useMemo(() => pointNames(house), [house]);
  return (
    <Section title="Recent">
      <ul>
        {events.slice(0, RECENT).map(({ at, signal, on }) => {
          const point = names.get(signal);
          return point ? (
            <li key={at + signal} className={styles.event}>
              <time dateTime={at}>{clock(at)}</time>
              <span>{point.name}</span>
              <span>{POINT_WORDS[point.kind]}</span>
              <OnOff kind={point.kind} on={on} />
            </li>
          ) : null;
        })}
      </ul>
    </Section>
  );
}

const pickers = [
  { key: 'weather', label: 'Outside' },
  { key: 'sky', label: 'Sky' },
  { key: 'setback', label: 'Night setback' },
  { key: 'doors', label: 'Doors' },
] as const;

/** What the simulated house is given to live through. */
function ScenarioPicker() {
  const { house, scenario, pickScenario } = useApp();
  const { answers } = scenario;
  return (
    <Section title="Simulation">
      <Rows>
        {pickers.map(({ key, label }) => (
          <Row key={key} label={label}>
            <Select
              label={label}
              options={SCENARIO_CHOICES[key]}
              value={scenario[key]}
              onChange={(value: string) => pickScenario({ ...scenario, [key]: value })}
            />
          </Row>
        ))}
        {timingQuestions(house).map(({ id, label, options }) => (
          <Row key={id} label={label}>
            <Select
              label={label}
              options={options.map((o) => ({ value: o.id, label: o.label }))}
              value={answers[id] ?? options[0]?.id ?? ''}
              onChange={(value) =>
                pickScenario({ ...scenario, answers: { ...answers, [id]: value } })
              }
            />
          </Row>
        ))}
      </Rows>
    </Section>
  );
}

export function HousePanel({ readings }: { readings: Readings }) {
  const { house, mode } = useApp();
  return (
    <>
      {mode === 'simulation' ? <ScenarioPicker /> : null}
      <Section title="Heat source">
        <Rows>
          <Row label="Boiler">
            <OnOff kind="burner" on={readings.isOn(BOILER.burning)} />
            <StatusMark status={readings.status(BOILER.burning)} />
          </Row>
          {house.plant.circuits.map(({ id, name }) => {
            const ids = circuitSignals(id);
            return (
              <Row key={id} label={name}>
                {degrees(readings.value(ids.supply))} → {degrees(readings.value(ids.return))}
              </Row>
            );
          })}
          {house.plant.circuits.map(({ id, name }) => (
            <Row key={id} label={`${name} heat`}>
              {btuh(readings.value(circuitSignals(id).heat))}
            </Row>
          ))}
        </Rows>
      </Section>
      <RecentEvents />
    </>
  );
}
