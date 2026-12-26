import type { Layer } from '@niagara/house';
import { layerR } from '../envelope/resistance.ts';

// Anything solid that heat crosses: a wall, a ceiling, a floor. It is a chain of layers, each holding heat at its middle.
// A slab touches only the two places at its ends, so within one step its layers can be worked out of the balance and put
// back afterwards. The rooms are then the only temperatures solved for together.

/** Indexes into the list of places: see `placesOf`. */
export type Ends = { from: number; to: number };

export type Slab = Ends & {
  /** Btu/h·°F: into the first layer, between layers, out of the last. */
  links: number[];
  /** Btu/°F of each layer. */
  capacities: number[];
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

export function slabOf(ends: Ends, { layers, innerFilmR, outerFilmR, ft2, ua }: Stack): Slab {
  const halves = layers.map((layer) => layerR(layer) / 2);
  const steps = [...halves, outerFilmR].map((r, i) => r + (halves[i - 1] ?? innerFilmR));
  const total = steps.reduce((sum, r) => sum + r, 0);
  return {
    ...ends,
    links: steps.map((r) => (ua * total) / r),
    capacities: layers.map((layer) => layer.capacity * ft2),
  };
}

/** A slab made ready for steps of one length. `near` and `far` are what each layer takes from a degree at either end. */
export type ReadySlab = Slab & {
  stored: number[];
  pivots: number[];
  near: number[];
  far: number[];
};

/** Solves the chain for heat put into each layer (Thomas's algorithm, its pivots worked out once). */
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
  const oneAt = (layer: number, amount = 0) =>
    alongChain(
      links,
      pivots,
      capacities.map((_, i) => (i === layer ? amount : 0)),
    );
  return {
    ...slab,
    stored,
    pivots,
    near: oneAt(0, links[0]),
    far: oneAt(last, links[last + 1]),
  };
}

/** Where the layers would be after a step on the heat they hold alone, with both ends at zero. */
export const onTheirOwn = ({ links, pivots, stored }: ReadySlab, layers: number[]): number[] =>
  alongChain(
    links,
    pivots,
    stored.map((s, i) => s * (layers[i] ?? 0)),
  );

/** The layers' temperatures once both ends have been the same for a long time. */
export function settledLayers({ links }: Slab, fromF: number, toF: number): number[] {
  const total = links.reduce((sum, g) => sum + 1 / g, 0);
  let passed = 0;
  return links.slice(0, -1).map((g) => {
    passed += 1 / g;
    return fromF + ((toF - fromF) * passed) / total;
  });
}
