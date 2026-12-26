import type { Area } from '@niagara/house';
import { areaSignals } from '@niagara/telemetry';
import { controlOf, type Readings, useHistory } from '../../data/readings.ts';
import { degrees, roomDegrees } from '../../format.ts';
import { Chart } from '../../ui/Chart.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { OnOff, Row, Rows, Section, StatusMark } from '../../ui/index.tsx';
import styles from './home.module.css';

const CHART_HOURS = 24;

function LastDay({ area }: { area: Area }) {
  const { temperature, setpoint } = areaSignals(area.id);
  const history = useHistory([temperature, setpoint], CHART_HOURS);
  return (
    <Section title="Last 24 hours">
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

/** One area: its thermostat and valves as the single control they are, its day, and what heats it. */
export function AreaPanel({
  area,
  readings,
  onClose,
}: {
  area: Area;
  readings: Readings;
  onClose: () => void;
}) {
  const control = controlOf(area, readings);
  const close = (
    <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
      <Icon name="close" />
    </button>
  );
  return (
    <>
      <Section title={area.name} action={close}>
        {area.thermostat ? (
          <Rows>
            <Row label="Temperature">
              <StatusMark status={control.status} /> {roomDegrees(control.temperature)}
            </Row>
            <Row label="Set">{degrees(control.setpoint)}</Row>
            <Row label="Call">
              <OnOff kind="call" on={control.calling} />
            </Row>
            <Row label={area.thermostat.valves.length > 1 ? 'Valves' : 'Valve'}>
              <OnOff kind="valve" on={control.open} />
            </Row>
          </Rows>
        ) : (
          <Rows>
            <Row label="Thermostat">None</Row>
          </Rows>
        )}
      </Section>
      {area.thermostat ? <LastDay area={area} /> : null}
      {area.emitters.length ? (
        <Section title="Emitters">
          <Rows>
            {area.emitters.map((emitter) => (
              <Row key={emitter.id} label={emitter.name}>
                {emitter.kind === 'floor' ? 'Floor' : 'Radiator'}
              </Row>
            ))}
          </Rows>
        </Section>
      ) : null}
    </>
  );
}
