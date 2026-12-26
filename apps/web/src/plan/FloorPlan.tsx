import { HALF_TURN } from '@niagara/basics';
import type { Area, Floor, House } from '@niagara/house';
import type { ReactNode } from 'react';
import { Doors } from './Doors.tsx';
import { Emitters } from './Emitters.tsx';
import { outlineEdges } from './edges.ts';
import styles from './FloorPlan.module.css';
import { boundsOf, outlinePath } from './shape.ts';
import { Fixtures, Walls } from './Walls.tsx';

export type PlanProps = {
  house: House;
  selected: string | null;
  onSelect: (area: string | null) => void;
  /** Areas whose heat is on: their emitters are drawn warm. */
  heating: ReadonlySet<string>;
  /** Doors drawn shut. */
  shut?: ReadonlySet<string>;
  onDoor?: (id: string) => void;
  /** What is written in an area under its room's name. */
  reading: (area: Area) => ReactNode;
  /** A fill for each area, or an image under everything. */
  fill?: (area: Area) => string | undefined;
  underlay?: (level: number) => ReactNode;
};

function Outline({
  area,
  selected,
  onSelect,
  fill,
}: { area: Area } & Pick<PlanProps, 'selected' | 'onSelect' | 'fill'>) {
  const chosen = area.id === selected;
  const color = fill?.(area);
  return (
    // biome-ignore lint/a11y/useSemanticElements: an SVG shape cannot be a <button>
    <path
      className={styles.area}
      d={outlinePath(area)}
      {...(color ? { fill: color } : {})}
      role="button"
      tabIndex={0}
      aria-label={area.name}
      aria-pressed={chosen}
      onClick={() => onSelect(chosen ? null : area.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onSelect(chosen ? null : area.id);
      }}
    />
  );
}

function OneFloor({ floor, ...plan }: { floor: Floor } & PlanProps) {
  const { house, underlay, reading, heating } = plan;
  const areas = house.areas.filter((a) => a.outline?.level === floor.level);
  const { x, y, width, height } = boundsOf(house);
  return (
    <figure className={styles.floor}>
      <figcaption>{floor.name}</figcaption>
      <svg viewBox={`${x} ${y} ${width} ${height}`}>
        <title>{floor.name}</title>
        {underlay?.(floor.level)}
        {areas.map((area) => (
          <Outline key={area.id} area={area} {...plan} />
        ))}
        <Fixtures areas={areas} />
        <Emitters areas={areas} heating={heating} />
        <Walls house={house} level={floor.level} />
        <Selection area={areas.find((a) => a.id === plan.selected)} />
        <Doors {...plan} level={floor.level} />
        {house.areas.map((area) => (
          <Labels key={area.id} area={area} level={floor.level} reading={reading(area)} />
        ))}
      </svg>
    </figure>
  );
}

function Selection({ area }: { area: Area | undefined }) {
  const lines = outlineEdges(area?.outline?.rects ?? []).map(({ axis, line, span: [from, to] }) =>
    axis === 'x' ? `M${line} ${-from}V${-to}` : `M${from} ${-line}H${to}`,
  );
  return <path className={styles.chosen} d={lines.join('')} />;
}

/** Room names, with the area's reading under the first of them. */
function Labels({ area, level, reading }: { area: Area; level: number; reading: ReactNode }) {
  return area.rooms.map((room, i) =>
    room.level === level ? (
      <g
        key={room.name}
        className={styles.label}
        transform={`translate(${room.at[0]} ${-room.at[1]})`}
      >
        <text className={styles.name}>{room.name}</text>
        {i === 0 ? reading : null}
      </g>
    ) : null,
  );
}

/** The street, which is at the bottom, and the way to north. */
function Bearings({ frontAzimuth }: { frontAzimuth: number }) {
  return (
    <div className={styles.bearings}>
      <span>Street</span>
      <span className={styles.north}>
        N
        <svg width="26" height="26" viewBox="-13 -13 26 26">
          <title>North</title>
          <path d="M0 11V-11M-5 -6 0 -11 5 -6" transform={`rotate(${HALF_TURN - frontAzimuth})`} />
        </svg>
      </span>
    </div>
  );
}

/** Every floor side by side, the street at the bottom. */
export function FloorPlan(props: PlanProps) {
  return (
    <div className={styles.plan}>
      <div className={styles.floors}>
        {props.house.floors.map((floor) => (
          <OneFloor key={floor.level} floor={floor} {...props} />
        ))}
      </div>
      <Bearings frontAzimuth={props.house.site.frontAzimuth} />
    </div>
  );
}
