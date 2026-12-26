import { areaSignals, BOILER, type Cycle } from '@niagara/telemetry';
import { useState } from 'react';
import { useApp } from '../../data/app.tsx';
import { heatedAreas, useCycles, useHistory, useReadings } from '../../data/readings.ts';
import { clock, day, degrees, NONE, quantity, roomDegrees, span } from '../../format.ts';
import { Page, Readout } from '../../shell/Shell.tsx';
import { Chart } from '../../ui/Chart.tsx';
import { Card, Section, Segments, Table } from '../../ui/index.tsx';
import styles from './history.module.css';

const HOURS = { day: 24, week: 168, month: 744 } as const;
type Window = keyof typeof HOURS;
const WINDOWS: { value: Window; label: string }[] = [
  { value: 'day', label: '24 h' },
  { value: 'week', label: '7 d' },
  { value: 'month', label: '31 d' },
];
/** Shorter burns than this waste gas on starting and stopping. */
const SHORT_MINUTES = 10;
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const SHOWN_CYCLES = 20;

const minutesOf = ({ startedAt, stoppedAt }: Cycle) =>
  stoppedAt ? (Date.parse(stoppedAt) - Date.parse(startedAt)) / MS_PER_MINUTE : null;

function Burns({ cycles }: { cycles: Cycle[] }) {
  return (
    <Table columns={['Start', 'Day', 'Length']}>
      {cycles
        .slice(-SHOWN_CYCLES)
        .reverse()
        .map((cycle) => {
          const minutes = minutesOf(cycle);
          return (
            <tr key={cycle.startedAt}>
              <td>{clock(cycle.startedAt)}</td>
              <td>{day(cycle.startedAt)}</td>
              <td>{cycle.complete && minutes !== null ? `${Math.round(minutes)} min` : NONE}</td>
            </tr>
          );
        })}
    </Table>
  );
}

function Water({ hours }: { hours: number }) {
  const { house } = useApp();
  const signals = [BOILER.supply, BOILER.outdoor];
  const history = useHistory(signals, hours);
  return (
    <Card>
      <Section title="Boiler and outdoors">
        <Chart
          write={degrees}
          lines={[
            { label: 'Supply', tone: 'heat', points: history?.[BOILER.supply] ?? [] },
            { label: 'Outside', tone: 'cool', points: history?.[BOILER.outdoor] ?? [] },
          ]}
        />
      </Section>
      {heatedAreas(house).map(({ id, name }) => (
        <RoomHistory key={id} area={id} name={name} hours={hours} />
      ))}
    </Card>
  );
}

function RoomHistory({ area, name, hours }: { area: string; name: string; hours: number }) {
  const { temperature, setpoint } = areaSignals(area);
  const history = useHistory([temperature, setpoint], hours);
  return (
    <Section title={name}>
      <Chart
        write={roomDegrees}
        lines={[
          { label: 'Set', tone: 'quiet', points: history?.[setpoint] ?? [] },
          { label: 'Room', tone: 'ink', points: history?.[temperature] ?? [] },
        ]}
      />
    </Section>
  );
}

export function HistoryPage() {
  const [window, setWindow] = useState<Window>('day');
  const readings = useReadings();
  const cycles = useCycles(HOURS[window]) ?? [];
  const whole = cycles.filter((c) => c.complete).flatMap((c) => minutesOf(c) ?? []);
  const average = whole.length ? whole.reduce((sum, m) => sum + m, 0) / whole.length : null;
  const short = whole.filter((m) => m < SHORT_MINUTES).length;
  return (
    <Page
      bar={
        <>
          <Segments label="Window" options={WINDOWS} value={window} onChange={setWindow} />
          <Readout label="Burns">{cycles.length || NONE}</Readout>
          <Readout label="Average">
            {average === null ? NONE : span(average * MINUTES_PER_HOUR)}
          </Readout>
          <Readout label={`Under ${SHORT_MINUTES} min`}>{whole.length ? short : NONE}</Readout>
          <Readout label="Gas today">{quantity(readings.value(BOILER.gasToday), 'm³')}</Readout>
        </>
      }
    >
      <div className={styles.columns}>
        <Water hours={HOURS[window]} />
        <Card>
          <Section title="Burner">
            <Burns cycles={cycles} />
          </Section>
        </Card>
      </div>
    </Page>
  );
}
