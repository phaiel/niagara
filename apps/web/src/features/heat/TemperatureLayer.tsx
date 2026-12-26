import type { House } from '@niagara/house';
import { PLAN_CELL_FT, type PlanGrid, STEP } from '@niagara/physics';
import { useId, useMemo } from 'react';
import { useApp } from '../../data/app.tsx';
import { outlinePath } from '../../plan/shape.ts';
import { colorOf, type Rgb, type Scale, themeScale } from './colors.ts';
import type { HeatPicture } from './useHeat.ts';

/** Colors reach this many cells past the walls, so that smoothing never blends a room with nothing. */
const BLEED_CELLS = 3;
const RGBA = 4;
const OPAQUE = 255;

type Pixels = Map<number, Rgb>;

/** Gives each empty pixel beside a colored one that pixel's color. */
function bleed(pixels: Pixels, { columns, rows }: PlanGrid): Pixels {
  const grown = new Map(pixels);
  for (const [p, color] of pixels)
    for (const [di, dj] of Object.values(STEP)) {
      const [i, j] = [(p % columns) + di, Math.floor(p / columns) + dj];
      const inside = i >= 0 && i < columns && j >= 0 && j < rows;
      if (inside) grown.set(j * columns + i, pixels.get(j * columns + i) ?? color);
    }
  return grown;
}

/** One floor as an image, a pixel for each cell, back wall first. */
function draw({ model, map, targetF }: HeatPicture, level: number, scale: Scale): string {
  const { grid } = model.network;
  const own: Pixels = new Map();
  for (const [k, cell] of grid.cells.entries())
    if (cell.level === level)
      own.set(cell.j * grid.columns + cell.i, colorOf((map[k] ?? targetF) - targetF, scale));
  const pixels = Array.from({ length: BLEED_CELLS }).reduce<Pixels>((now) => bleed(now, grid), own);

  const canvas = document.createElement('canvas');
  canvas.width = grid.columns;
  canvas.height = grid.rows;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const image = context.createImageData(grid.columns, grid.rows);
  for (const [p, color] of pixels) {
    const row = grid.rows - 1 - Math.floor(p / grid.columns);
    image.data.set([...color, OPAQUE], (row * grid.columns + (p % grid.columns)) * RGBA);
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

const onLevel = ({ areas }: House, level: number) =>
  areas.filter((a) => a.outline?.level === level);

/** The temperature map of one floor, under its walls. */
export function TemperatureLayer({ picture, level }: { picture: HeatPicture; level: number }) {
  const clip = useId();
  const { scheme } = useApp();
  const scale = useMemo(() => themeScale(scheme), [scheme]);
  const href = useMemo(() => draw(picture, level, scale), [picture, level, scale]);
  const { house, network } = picture.model;
  const { origin, columns, rows } = network.grid;
  return (
    <g>
      <clipPath id={clip}>
        <path d={onLevel(house, level).map(outlinePath).join('')} />
      </clipPath>
      <image
        href={href}
        clipPath={`url(#${clip})`}
        x={origin[0]}
        y={-origin[1] - rows * PLAN_CELL_FT}
        width={columns * PLAN_CELL_FT}
        height={rows * PLAN_CELL_FT}
        preserveAspectRatio="none"
      />
    </g>
  );
}
