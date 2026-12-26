import type { House } from '@niagara/house';
import { useApp } from '../../data/app.tsx';
import { type Readings, useReadings } from '../../data/readings.ts';
import { clock, day, NONE } from '../../format.ts';
import { Page } from '../../shell/Shell.tsx';
import { Card, Light, Row, Rows, Section, Segments } from '../../ui/index.tsx';
import styles from './settings.module.css';

const SOURCES = { viessmann: 'Viessmann', mqtt: 'Sensors', weather: 'Weather' } as const;
const APPEARANCE = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

function Sources({ readings }: { readings: Readings }) {
  const { mode } = useApp();
  if (mode === 'simulation')
    return (
      <Rows>
        <Row label="Data">Simulation</Row>
      </Rows>
    );
  if (readings.pending)
    return (
      <Rows>
        <Row label="Server">{NONE}</Row>
      </Rows>
    );
  if (!readings.reachable)
    return (
      <Rows>
        <Row label="Server">Not reachable</Row>
      </Rows>
    );
  return (
    <Rows>
      {readings.sources.map(({ source, connected, problem, lastReadingAt }) => (
        <Row key={source} label={SOURCES[source]}>
          {connected && lastReadingAt ? `${day(lastReadingAt)}, ${clock(lastReadingAt)} ` : problem}{' '}
          <Light on={connected} />
        </Row>
      ))}
    </Rows>
  );
}

/** Facts about the house that nobody has given yet. The model works without them, less exactly. */
function missingFrom({ areas }: House): { key: string; what: string; area: string }[] {
  return areas.flatMap(({ id, name, emitters, thermostat }) => [
    ...emitters.flatMap((e) => [
      ...(e.kind === 'radiator' && !e.rating
        ? [{ key: `${e.id}-size`, what: 'Radiator size', area: name }]
        : []),
      ...(e.valve ? [] : [{ key: `${e.id}-valve`, what: 'Zone valve', area: name }]),
    ]),
    ...(thermostat && !thermostat.at
      ? [{ key: `${id}-place`, what: 'Thermostat place', area: name }]
      : []),
  ]);
}

export function SettingsPage() {
  const { house, appearance, pickAppearance } = useApp();
  const readings = useReadings();
  const missing = missingFrom(house);
  return (
    <Page bar={<h1>Settings</h1>}>
      <div className={styles.columns}>
        <Card>
          <Section title="Appearance">
            <Segments
              label="Appearance"
              options={APPEARANCE}
              value={appearance}
              onChange={pickAppearance}
            />
          </Section>
          <Section title="Data sources">
            {house.built ? <Sources readings={readings} /> : NONE}
          </Section>
          {house.reading ? (
            <Section title="Calibration">
              <Rows>
                <Row label="Gas reading">{house.reading.date}</Row>
                <Row label="Hours">{house.reading.hours}</Row>
              </Rows>
            </Section>
          ) : null}
        </Card>
        <Card>
          <Section title="Still to measure">
            <Rows>
              {missing.map(({ key, what, area }) => (
                <Row key={key} label={area}>
                  {what}
                </Row>
              ))}
            </Rows>
          </Section>
        </Card>
      </div>
    </Page>
  );
}
