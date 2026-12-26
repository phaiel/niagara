import type { Area, House, Opening, Wall } from '@niagara/house';
import { useMemo } from 'react';
import { cutDoors, drawnDepth, type Edge, wallEdges } from './edges.ts';
import styles from './FloorPlan.module.css';
import { polyline } from './shape.ts';

/** An outer wall as the rectangle between its inside face and its outside one, carried around its corners. */
function OuterWall({ edge }: { edge: Edge }) {
  const thick = Math.abs(edge.depth);
  const across = Math.min(edge.line, edge.line + edge.depth);
  const [from, to] = [edge.span[0] - thick, edge.span[1] + thick];
  return edge.axis === 'x' ? (
    <rect className={styles.outer} x={across} y={-to} width={thick} height={to - from} />
  ) : (
    <rect className={styles.outer} x={from} y={-across - thick} width={to - from} height={thick} />
  );
}

const Partition = ({ edge: { axis, line, span } }: { edge: Edge }) =>
  axis === 'x' ? (
    <line className={styles.partition} x1={line} x2={line} y1={-span[0]} y2={-span[1]} />
  ) : (
    <line className={styles.partition} x1={span[0]} x2={span[1]} y1={-line} y2={-line} />
  );

/** A window or outside door, drawn through the thickness of its wall. */
function OpeningMark({ wall, opening, inside }: { wall: Wall; opening: Opening; inside: number }) {
  const depth = drawnDepth(wall.line - inside);
  const [from, thick] = [Math.min(inside, inside + depth), Math.abs(depth)];
  const start = opening.at - opening.width / 2;
  const alongX = wall.side === 'front' || wall.side === 'back';
  return (
    <rect
      className={styles[opening.kind]}
      x={alongX ? start : from}
      y={alongX ? -from - thick : -start - opening.width}
      width={alongX ? opening.width : thick}
      height={alongX ? thick : opening.width}
    />
  );
}

const SIDE_INDEX = { left: 0, front: 1, right: 2, back: 3 } as const;

/** Where the outline of an area stands on one side: the inside face of that wall. */
function insideFace({ outline }: Area, { side, line }: Wall): number {
  const faces = (outline?.rects ?? []).map((rect) => rect[SIDE_INDEX[side]]);
  return faces.reduce((a, b) => (Math.abs(b - line) < Math.abs(a - line) ? b : a));
}

export function Walls({ house, level }: { house: House; level: number }) {
  const edges = useMemo(() => {
    const doors = house.doors
      .filter((d) => d.level === level)
      .map(({ line: [[x0, d0], [x1, d1]] }) =>
        x0 === x1
          ? { axis: 'x' as const, line: x0, span: [d0, d1] as [number, number] }
          : { axis: 'd' as const, line: d0, span: [x0, x1] as [number, number] },
      );
    return wallEdges(house, level).flatMap((edge) => (edge.outer ? [edge] : cutDoors(edge, doors)));
  }, [house, level]);
  const key = (e: Edge) => `${e.axis}${e.line}:${e.span[0]}`;
  const areas = house.areas.filter((a) => a.outline?.level === level);
  return (
    <g>
      {edges
        .filter((e) => !e.outer)
        .map((edge) => (
          <Partition key={key(edge)} edge={edge} />
        ))}
      {edges
        .filter((e) => e.outer)
        .map((edge) => (
          <OuterWall key={key(edge)} edge={edge} />
        ))}
      {areas.flatMap((area) =>
        area.walls.flatMap((wall) =>
          wall.openings.map((opening) => (
            <OpeningMark
              key={opening.name}
              wall={wall}
              opening={opening}
              inside={insideFace(area, wall)}
            />
          )),
        ),
      )}
    </g>
  );
}

/** Stubs of wall, counters, tubs and stair treads. */
export function Fixtures({ areas }: { areas: Area[] }) {
  return areas.map(({ id, drawing }) => (
    <g key={id}>
      {drawing.fixtures.map((points) => (
        <polyline key={points.join()} className={styles.fixture} points={polyline(points)} />
      ))}
      {drawing.walls.map((points) => (
        <polyline key={points.join()} className={styles.partition} points={polyline(points)} />
      ))}
    </g>
  ));
}
