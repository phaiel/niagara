import { HOURS_PER_DAY, sum } from '@niagara/basics';
import type { Layer } from '@niagara/house';
import { layerR } from '../envelope/resistance.ts';
import { PIECE_DEPTH } from './settings.ts';

// Anything solid that heat crosses: a wall, a ceiling, a floor. It is a chain of pieces, each holding heat at its middle.
// A thin layer is one piece and a thick one several. A slab touches only the two places at its ends, so within one step
// its pieces can be worked out of the balance and put back afterwards. The rooms are then the only temperatures solved for together.

/** Indexes into the list of places: see `placesOf`. */
export type Ends = { from: number; to: number };

export type Slab = Ends & {
  /** Btu/h·°F: into the first piece, between pieces, out of the last. */
  links: number[];
  /** Btu/°F of each piece. */
  capacities: number[];
  ft2: number;
};

export type Stack = {
  /** From the room at `from` outward. */
  layers: Layer[];
  innerFilmR: number;
  outerFilmR: number;
  ft2: number;
  /** What the slab passes in steady weather, Btu/h·°F. Its links are scaled to it. */
  ua: number;
};

/** A layer cut thin enough to follow a day's swing: by its depth against how far a day's swing reaches into it. */
function piecesOf(layer: Layer): { r: number; capacity: number }[] {
  const r = layerR(layer);
  const depth = Math.sqrt((Math.PI * r * layer.capacity) / HOURS_PER_DAY);
  const count = Math.max(1, Math.ceil(depth / PIECE_DEPTH));
  return new Array(count).fill({ r: r / count, capacity: layer.capacity / count });
}

export function slabOf(ends: Ends, { layers, innerFilmR, outerFilmR, ft2, ua }: Stack): Slab {
  const pieces = layers.flatMap(piecesOf);
  const halves = pieces.map(({ r }) => r / 2);
  const steps = [...halves, outerFilmR].map((r, i) => r + (halves[i - 1] ?? innerFilmR));
  const total = sum(steps);
  return {
    ...ends,
    links: steps.map((r) => (ua * total) / r),
    capacities: pieces.map(({ capacity }) => capacity * ft2),
    ft2,
  };
}

/** A slab made ready for steps of one length. `near` and `far` are what each piece takes from a degree at either end. */
export type ReadySlab = Slab & {
  stored: number[];
  pivots: number[];
  near: number[];
  far: number[];
};

/** Solves the chain for heat put into each piece (Thomas's algorithm, its pivots worked out once). */
function alongChain(links: number[], pivots: number[], heat: number[]): number[] {
  const x = [...heat];
  for (let i = 1; i < x.length; i++)
    x[i] = (x[i] ?? 0) + ((links[i] ?? 0) / (pivots[i - 1] ?? 1)) * (x[i - 1] ?? 0);
  for (let i = x.length - 1; i >= 0; i--)
    x[i] = ((x[i] ?? 0) + (links[i + 1] ?? 0) * (x[i + 1] ?? 0)) / (pivots[i] ?? 1);
  return x;
}

export function readySlab(slab: Slab, hours: number): ReadySlab {
  const { links, capacities } = slab;
  const last = capacities.length - 1;
  const stored = capacities.map((c) => c / hours);
  const pivots: number[] = [];
  for (const [i, s] of stored.entries()) {
    const own = s + (links[i] ?? 0) + (links[i + 1] ?? 0);
    pivots.push(i === 0 ? own : own - (links[i] ?? 0) ** 2 / (pivots[i - 1] ?? 1));
  }
  const oneAt = (piece: number, amount = 0) =>
    alongChain(
      links,
      pivots,
      capacities.map((_, i) => (i === piece ? amount : 0)),
    );
  return {
    ...slab,
    stored,
    pivots,
    near: oneAt(0, links[0]),
    far: oneAt(last, links[last + 1]),
  };
}

/**
 * Where the pieces would be after a step on what they hold and what falls on them, with both ends at zero. `falling` is
 * Btu/h into the first piece and into the last.
 */
export function onTheirOwn(
  { links, pivots, stored }: ReadySlab,
  pieces: number[],
  falling: readonly [number, number],
): number[] {
  const heat = stored.map((s, i) => s * (pieces[i] ?? 0));
  const last = heat.length - 1;
  heat[0] = (heat[0] ?? 0) + falling[0];
  heat[last] = (heat[last] ?? 0) + falling[1];
  return alongChain(links, pivots, heat);
}

/** The pieces' temperatures once both ends have been the same for a long time. */
export function settledPieces({ links }: Slab, fromF: number, toF: number): number[] {
  const total = links.reduce((sum, g) => sum + 1 / g, 0);
  let passed = 0;
  return links.slice(0, -1).map((g) => {
    passed += 1 / g;
    return fromF + ((toF - fromF) * passed) / total;
  });
}
