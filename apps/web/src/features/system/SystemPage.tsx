import type { House } from '@niagara/house';
import { areaSignals, BOILER, circuitSignals } from '@niagara/telemetry';
import { useApp } from '../../data/app.tsx';
import { type Readings, useReadings } from '../../data/readings.ts';
import { degrees, heat, NONE, quantity, roomDegrees } from '../../format.ts';
import { Page } from '../../shell/Shell.tsx';
import { Card, OnOff, Row, Rows, Section, StatusMark, Table } from '../../ui/index.tsx';
import { Schematic } from './Schematic.tsx';
import styles from './system.module.css';

function Boiler({ house, readings }: { house: House; readings: Readings }) {
  const { boiler } = house.plant;
  return (
    <Section title={boiler.name}>
      <Rows>
        <Row label="Model">{boiler.model ?? NONE}</Row>
        <Row label="Burner">
          <OnOff kind="burner" on={readings.isOn(BOILER.burning)} />
          <StatusMark status={readings.status(BOILER.burning)} />
        </Row>
        <Row label="Modulation">{quantity(readings.value(BOILER.modulation), '%')}</Row>
        <Row label="Burner hours">{quantity(readings.value(BOILER.hours), 'h')}</Row>
        <Row label="Burner starts">{quantity(readings.value(BOILER.starts), 'starts')}</Row>
        <Row label="Outside">{degrees(readings.value(BOILER.outdoor))}</Row>
      </Rows>
    </Section>
  );
}

/** How many of a circuit's thermostats are asking for heat. */
function callsOn({ areas }: House, circuit: string, readings: Readings): string {
  const calls = areas
    .filter((a) => a.thermostat?.valves.some((v) => v.circuit === circuit))
    .map((a) => readings.isOn(areaSignals(a.id).call));
  const known = calls.filter((call) => call !== null);
  return known.length ? `${known.filter(Boolean).length} / ${calls.length}` : NONE;
}

function Circuits({ house, readings }: { house: House; readings: Readings }) {
  return (
    <Table columns={['Circuit', 'Btu/h', 'ΔT', 'Calls']}>
      {house.plant.circuits.map(({ id, name }) => {
        const ids = circuitSignals(id);
        const [supply, back] = [readings.value(ids.supply), readings.value(ids.return)];
        return (
          <tr key={id}>
            <td>{name}</td>
            <td>{heat(readings.value(ids.heat))}</td>
            <td>{roomDegrees(supply === null || back === null ? null : supply - back)}</td>
            <td>{callsOn(house, id, readings)}</td>
          </tr>
        );
      })}
    </Table>
  );
}

export function SystemPage() {
  const { house } = useApp();
  const readings = useReadings();
  const { filters, separator, circuits } = house.plant;
  const devices = [
    separator,
    ...filters,
    ...circuits.flatMap((c) => [c.pump, ...(c.mixing ? [c.mixing] : []), c.meter]),
  ];
  return (
    <Page
      bar={<h1>System</h1>}
      panel={
        <>
          <Boiler house={house} readings={readings} />
          <Circuits house={house} readings={readings} />
          <Section title="Devices">
            <Rows>
              {devices.map((device) => (
                <Row key={device.id} label={device.name}>
                  {device.model ?? ''}
                </Row>
              ))}
            </Rows>
          </Section>
        </>
      }
    >
      <Card className={styles.card ?? ''}>
        <Schematic readings={readings} />
      </Card>
    </Page>
  );
}
