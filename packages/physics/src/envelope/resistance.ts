import type { Construction, Layer } from '@niagara/house';

/** Resistance of one layer, its studs and cavities side by side. */
export const layerR = (layer: Layer): number =>
  'r' in layer ? layer.r : 1 / (layer.framing / layer.studR + (1 - layer.framing) / layer.cavityR);

const isFramed = (layer: Layer) => 'cavityR' in layer;

/** Resistance of a stack along one path: through the studs, or through the cavities between them. */
const alongPath = (layers: Layer[], path: 'studR' | 'cavityR') =>
  layers.reduce((sum, layer) => sum + ('r' in layer ? layer.r : layer[path]), 0);

/**
 * U-value by parallel paths (ASHRAE Handbook of Fundamentals, ch. 27): heat takes the studs over their share of the
 * area and the cavities over the rest.
 */
function throughStack(layers: Layer[], filmsR: number): number {
  const framed = layers.find(isFramed);
  const share = framed && 'framing' in framed ? framed.framing : 0;
  return (
    share / (filmsR + alongPath(layers, 'studR')) +
    (1 - share) / (filmsR + alongPath(layers, 'cavityR'))
  );
}

/** Btu/h·ft²·°F, air films included. */
export const uValue = (construction: Construction): number =>
  'u' in construction
    ? construction.u
    : throughStack(construction.layers, construction.filmsR) * construction.measuredShare;

/** h·ft²·°F/Btu, without air films. */
export const resistance = (layers: Layer[]): number => 1 / throughStack(layers, 0);
