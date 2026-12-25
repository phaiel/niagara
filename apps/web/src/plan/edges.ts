import { type Area, type House, OUTDOORS, type Rect, type Side } from '@niagara/house';

/** A stretch of wall between two spaces, along the plan's axes. */
export type Edge = {
  /** `x` for a wall that stands at one x and runs front to back. */
  axis: 'x' | 'd';
  line: number;
  span: [number, number];
  /** How far the wall reaches outward from the line, for an outer wall; negative toward the front or left. */
  depth: number;
  outer: boolean;
};

type Block = { rect: Rect; area: Area };

const sorted = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
const pairs = (values: number[]) => values.slice(1).map((v, i) => [values[i] ?? v, v] as const);
const middle = ([a, b]: readonly [number, number]) => (a + b) / 2;

const SIDES = { x: { low: 'left', high: 'right' }, d: { low: 'front', high: 'back' } } as const;

/** The envelope wall of an area over a stretch of one side, if there is one: anything not backed by the attic. */
const envelopeWall = (area: Area, side: Side, at: number, beyond: string) =>
  area.walls.find(
    (w) => w.side === side && w.beyond === beyond && at >= w.span[0] && at <= w.span[1],
  );

/** Where an outline runs down the middle of a wall, only half of it lies outside. Thinner than this looks like a line. */
const LEAST_FT = 0.4;
export const drawnDepth = (depth: number) =>
  Math.abs(depth) >= LEAST_FT ? depth : LEAST_FT * (Math.sign(depth) || 1);

function edgeBetween(
  axis: Edge['axis'],
  line: number,
  span: readonly [number, number],
  [low, high]: [Area | undefined, Area | undefined],
): Edge | null {
  if (low === high) return null;
  const at = middle(span);
  const wall =
    (low && envelopeWall(low, SIDES[axis].high, at, high?.id ?? OUTDOORS)) ??
    (high && envelopeWall(high, SIDES[axis].low, at, low?.id ?? OUTDOORS));
  return {
    axis,
    line,
    span: [span[0], span[1]],
    depth: wall ? drawnDepth(wall.line - line) : 0,
    outer: !!wall,
  };
}

/** Joins stretches of the same wall that touch end to end. */
function merge(edges: Edge[]): Edge[] {
  const joined: Edge[] = [];
  for (const edge of edges) {
    const last = joined.at(-1);
    const continues =
      last &&
      last.line === edge.line &&
      last.outer === edge.outer &&
      last.depth === edge.depth &&
      last.span[1] === edge.span[0];
    if (continues) last.span[1] = edge.span[1];
    else joined.push(edge);
  }
  return joined;
}

/** Every wall of one floor, worked out from where the areas' outlines meet each other and the outdoors. */
export function wallEdges(house: House, level: number): Edge[] {
  const blocks = house.areas.flatMap((area): Block[] =>
    area.outline?.level === level ? area.outline.rects.map((rect) => ({ rect, area })) : [],
  );
  const xs = sorted(blocks.flatMap(({ rect: [x0, , x1] }) => [x0, x1]));
  const ds = sorted(blocks.flatMap(({ rect: [, d0, , d1] }) => [d0, d1]));
  const areaAt = (x: number, d: number) =>
    blocks.find(({ rect: [x0, d0, x1, d1] }) => x > x0 && x < x1 && d > d0 && d < d1)?.area;

  const near = 0.001;
  const alongD = xs.flatMap((x) =>
    pairs(ds).map((span) =>
      edgeBetween('x', x, span, [areaAt(x - near, middle(span)), areaAt(x + near, middle(span))]),
    ),
  );
  const alongX = ds.flatMap((d) =>
    pairs(xs).map((span) =>
      edgeBetween('d', d, span, [areaAt(middle(span), d - near), areaAt(middle(span), d + near)]),
    ),
  );
  return [...merge(alongD.filter((e) => e !== null)), ...merge(alongX.filter((e) => e !== null))];
}

/** What is left of a wall once its doorways are cut out. */
export function cutDoors(
  edge: Edge,
  doors: { axis: Edge['axis']; line: number; span: [number, number] }[],
): Edge[] {
  const cuts = doors
    .filter((d) => d.axis === edge.axis && Math.abs(d.line - edge.line) < 1 / 10)
    .sort((a, b) => a.span[0] - b.span[0]);
  let from = edge.span[0];
  const pieces: Edge[] = [];
  for (const { span } of [...cuts, { span: [edge.span[1], edge.span[1]] }]) {
    const to = Math.min(span[0] ?? from, edge.span[1]);
    if (to > from) pieces.push({ ...edge, span: [from, to] });
    from = Math.max(from, span[1] ?? from);
  }
  return pieces;
}
