import { areaSignals, BOILER } from '@niagara/telemetry';
import { useState } from 'react';
import { useApp } from '../../data/app.tsx';
import { controlOf, heatedAreas, type Readings, useReadings } from '../../data/readings.ts';
import { degrees, NONE, span } from '../../format.ts';
import { FloorPlan } from '../../plan/FloorPlan.tsx';
import { RoomReading } from '../../plan/RoomReading.tsx';
import { Page, Readout } from '../../shell/Shell.tsx';
import { Card, Light, Segments } from '../../ui/index.tsx';
import { AreaPanel } from './AreaPanel.tsx';
import { HousePanel } from './HousePanel.tsx';
import styles from './home.module.css';
import { RoomTable } from './RoomTable.tsx';

/** A room this close to its setpoint is where it should be. */
const COMFORT_BAND_F = 1;

const VIEWS = [
  { value: 'plan', label: 'Plan' },
  { value: 'list', label: 'List' },
] as const;

function inRange(readings: Readings, area: Parameters<typeof controlOf>[0]): boolean {
  const { temperature, setpoint } = controlOf(area, readings);
  return temperature !== null && setpoint !== null && temperature >= setpoint - COMFORT_BAND_F;
}

function Readouts({ readings }: { readings: Readings }) {
  const { house } = useApp();
  const areas = heatedAreas(house);
  const known = areas.filter((a) => readings.value(areaSignals(a.id).temperature) !== null);
  const warm = known.filter((area) => inRange(readings, area));
  const burning = readings.isOn(BOILER.burning);
  return (
    <>
      <Readout label="Rooms in range">
        {known.length ? `${warm.length} / ${areas.length}` : NONE}
      </Readout>
      <Readout label="Heat source">
        {burning === null ? null : <Light on={burning} />}
        {degrees(readings.value(BOILER.supply))}
      </Readout>
      <Readout label="Outside">{degrees(readings.value(BOILER.outdoor))}</Readout>
      <Readout label="Data">
        {readings.ageSeconds === null ? NONE : span(readings.ageSeconds)}
      </Readout>
    </>
  );
}

export function HomePage() {
  const { house } = useApp();
  const readings = useReadings();
  const [selected, select] = useState<string | null>(null);
  const [view, setView] = useState<'plan' | 'list'>('plan');
  const area = house.areas.find((a) => a.id === selected);
  const heating = new Set(
    heatedAreas(house)
      .filter((a) => controlOf(a, readings).open)
      .map((a) => a.id),
  );
  return (
    <Page
      bar={
        <>
          <Readouts readings={readings} />
          <div className={styles.view}>
            <Segments label="View" options={VIEWS} value={view} onChange={setView} />
          </div>
        </>
      }
      panel={
        area ? (
          <AreaPanel area={area} readings={readings} onClose={() => select(null)} />
        ) : (
          <HousePanel readings={readings} />
        )
      }
      panelKey={selected}
    >
      <Card className={styles.card ?? ''}>
        {view === 'plan' ? (
          <FloorPlan
            house={house}
            selected={selected}
            onSelect={select}
            heating={heating}
            reading={(a) => <RoomReading area={a} readings={readings} />}
          />
        ) : (
          <RoomTable readings={readings} onSelect={select} />
        )}
      </Card>
    </Page>
  );
}
