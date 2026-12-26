import type { Area, Radiator, Rect, WarmFloor } from '@niagara/house';
import styles from './FloorPlan.module.css';

const TUBE_SPACING_FT = 1;

function RadiatorMark({ radiator, on }: { radiator: Radiator; on: boolean }) {
  const { wall, at, size } = radiator;
  const alongX = wall === 'front' || wall === 'back';
  const [width, height] = alongX ? [size.length, size.depth] : [size.depth, size.length];
  return (
    <rect
      className={on ? styles.radiatorOn : styles.radiator}
      x={at[0] - width / 2}
      y={-at[1] - height / 2}
      width={width}
      height={height}
    />
  );
}

/** Tubes as evenly spaced lines along the way they run. */
function tubesIn([x0, d0, x1, d1]: Rect, along: WarmFloor['tubesAlong']) {
  const [start, end] = along === 'depth' ? [x0, x1] : [d0, d1];
  const first = Math.ceil(start / TUBE_SPACING_FT) * TUBE_SPACING_FT;
  const count = Math.max(0, Math.ceil((end - first) / TUBE_SPACING_FT));
  return Array.from({ length: count }, (_, i) => {
    const line = first + i * TUBE_SPACING_FT;
    return along === 'depth'
      ? { x1: line, x2: line, y1: -d0, y2: -d1 }
      : { x1: x0, x2: x1, y1: -line, y2: -line };
  });
}

function FloorMark({ floor, on }: { floor: WarmFloor; on: boolean }) {
  return (
    <g className={on ? styles.tubesOn : styles.tubes}>
      {floor.panels
        .flatMap((panel) => tubesIn(panel, floor.tubesAlong))
        .map((tube) => (
          <line key={Object.values(tube).join()} {...tube} />
        ))}
    </g>
  );
}

export function Emitters({ areas, heating }: { areas: Area[]; heating: ReadonlySet<string> }) {
  return areas.flatMap((area) =>
    area.emitters.map((emitter) =>
      emitter.kind === 'radiator' ? (
        <RadiatorMark key={emitter.id} radiator={emitter} on={heating.has(area.id)} />
      ) : (
        <FloorMark key={emitter.id} floor={emitter} on={heating.has(area.id)} />
      ),
    ),
  );
}
