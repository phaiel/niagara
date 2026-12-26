import type { Answers, Area } from '@niagara/house';
import { usuallyShut } from '@niagara/physics';
import { type ReactNode, useCallback, useState } from 'react';
import { useApp } from '../../data/app.tsx';
import { useReadings } from '../../data/readings.ts';
import { useTraits } from '../../data/tuning.ts';
import { degrees } from '../../format.ts';
import { FloorPlan } from '../../plan/FloorPlan.tsx';
import { RoomReading } from '../../plan/RoomReading.tsx';
import { Page } from '../../shell/Shell.tsx';
import { Card, Segments } from '../../ui/index.tsx';
import { AreaHeat } from './AreaHeat.tsx';
import { HouseHeat } from './HouseHeat.tsx';
import styles from './heat.module.css';
import { Legend } from './Legend.tsx';
import { LAYERS, type LayerId, layerOf } from './layers.tsx';
import { TemperatureLayer } from './TemperatureLayer.tsx';
import { type Condition, type HeatPicture, useHeat, useHeatModel } from './useHeat.ts';

const CONDITIONS = [
  { value: 'now', label: 'Now' },
  { value: 'coldest', label: 'Coldest day' },
] as const;
const NOTHING: ReadonlySet<string> = new Set();
const AS_THOUGHT: Answers = {};

function LayerText({ lines: [value, unit] }: { lines: string[] }) {
  if (!value) return null;
  return (
    <>
      <text className={styles.value} y="1.6">
        {value}
      </text>
      <text className={styles.unit} y="2.7">
        {unit}
      </text>
    </>
  );
}

/** Marks an area whose temperature is a guess. */
const Estimated = ({ y }: { y: string }) => (
  <text className={styles.unit} y={y}>
    Estimated
  </text>
);

export function HeatPage() {
  const { house: shown } = useApp();
  return <HouseHeatPage key={shown.id} houseId={shown.id} built={shown.built} />;
}

function HouseHeatPage({ houseId, built }: { houseId: string; built: boolean }) {
  const readings = useReadings();
  const [answers, setAnswers] = useState(AS_THOUGHT);
  const [layer, setLayer] = useState<LayerId>('temperature');
  const [picked, setCondition] = useState<Condition>('coldest');
  const [selected, select] = useState<string | null>(null);
  const model = useHeatModel(houseId, answers, useTraits());
  const { house } = model;
  // Doors start as they usually stand; each page visit moves its own.
  const [doors, setDoors] = useState<ReadonlySet<string>>(() => usuallyShut(house));
  const onDoor = useCallback(
    (id: string) => setDoors((now) => new Set(now).symmetricDifference(new Set([id]))),
    [],
  );
  const condition = built ? picked : 'coldest';
  const picture = useHeat(model, condition, readings, doors);
  const area = house.areas.find((a) => a.id === selected);

  return (
    <Page
      bar={
        <>
          <Segments label="Layer" options={LAYERS} value={layer} onChange={setLayer} />
          {built ? (
            <Segments label="When" options={CONDITIONS} value={picked} onChange={setCondition} />
          ) : null}
          <span>{degrees(picture?.state.climate.outdoorF)} outside</span>
        </>
      }
      panel={
        area && picture ? (
          <AreaHeat area={area} picture={picture} onClose={() => select(null)} />
        ) : (
          <HouseHeat
            houseId={houseId}
            picture={picture}
            answers={answers}
            onAnswer={setAnswers}
            onSelect={select}
          />
        )
      }
      panelKey={selected}
    >
      <Card className={styles.card ?? ''}>
        <FloorPlan
          house={house}
          selected={selected}
          onSelect={select}
          heating={picture?.heating ?? NOTHING}
          shut={doors}
          onDoor={onDoor}
          {...drawing(layer, condition, picture, (a) => (
            <RoomReading area={a} readings={readings} />
          ))}
        />
        {layer === 'temperature' && picture ? <Legend targetF={picture.targetF} /> : null}
      </Card>
    </Page>
  );
}

/** What the chosen layer adds to the plan. Without a solution there are only the thermostats' own readings. */
function drawing(
  layer: LayerId,
  condition: Condition,
  picture: HeatPicture | null,
  measured: (area: Area) => ReactNode,
) {
  if (!picture) return { reading: measured };
  const buffers = new Set(
    picture.model.house.areas.filter((a) => a.kind === 'buffer').map((a) => a.id),
  );
  const of = (area: Area) => layerOf(layer, picture, buffers, area);
  const map = layer === 'temperature';
  return {
    reading:
      map && condition === 'now'
        ? (area: Area) => (picture.estimated.has(area.id) ? <Estimated y="1.2" /> : measured(area))
        : (area: Area) => (
            <>
              <LayerText lines={of(area).lines} />
              {picture.estimated.has(area.id) ? <Estimated y="3.8" /> : null}
            </>
          ),
    fill: (area: Area) => of(area).fill,
    ...(map
      ? { underlay: (level: number) => <TemperatureLayer picture={picture} level={level} /> }
      : {}),
  };
}
