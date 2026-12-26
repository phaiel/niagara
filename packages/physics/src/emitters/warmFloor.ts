import type { WarmFloor } from '@niagara/house';
import { rectsFt2 } from '../plan/size.ts';

// Output per square foot = (mean water − room) / (panel + cover + surface), up to the floor's surface limit.

/** Floor to room, h·ft²·°F/Btu: 2 Btu/h·ft²·°F, which fits Warmboard's chart. */
const SURFACE_R = 0.5;
/** What a cabinet or an appliance adds: a still air space and a plywood base, 0.9 each (ASHRAE). */
const COVERED_R = 1.8;

const BUILDS: Record<WarmFloor['build'], { r: number; maxF: number; capacity: number }> = {
  // Capacity, Btu/ft²·°F: 1⅛ in of plywood and ¾ in of wood at 1.04 an inch; 1.5 in of mortar and tile at 2 an inch.
  // Warmboard's chart is a straight line through 70 °F, so its panel resistance is about zero; 0.5 is the wood on top.
  warmboard: { r: 0.5, maxF: 85, capacity: 1.95 },
  // Tubing in about 1.5 in of mortar, assumed 0.6, under tile at 0.1. Bathrooms tolerate a warmer floor.
  mortar_bed: { r: 0.7, maxF: 87, capacity: 3.7 },
};

/** Btu/h·ft² from open floor. */
function flux(build: WarmFloor['build'], meanWaterF: number, roomF: number): number {
  const { r, maxF } = BUILDS[build];
  const fromWater = (meanWaterF - roomF) / (r + SURFACE_R);
  return Math.max(0, Math.min(fromWater, (maxF - roomF) / SURFACE_R));
}

/** The open floor that would give as much heat as this one does, with part of it under cabinets. */
function effectiveFt2({ build, panels, open }: WarmFloor): number {
  const all = rectsFt2(panels);
  const clear = open ? rectsFt2(open) : all;
  const r = BUILDS[build].r + SURFACE_R;
  return clear + ((all - clear) * r) / (r + COVERED_R);
}

/** Btu/°F this floor holds. */
export const warmFloorCapacity = ({ build, panels }: WarmFloor): number =>
  BUILDS[build].capacity * rectsFt2(panels);

/** The most this floor gives, Btu/h. */
export const warmFloorOutput = (floor: WarmFloor, meanWaterF: number, roomF: number): number =>
  flux(floor.build, meanWaterF, roomF) * effectiveFt2(floor);

/** How warm the floor's surface is while it gives this much heat. */
export const warmFloorSurfaceF = (floor: WarmFloor, btuh: number, roomF: number): number =>
  roomF + (btuh / effectiveFt2(floor)) * SURFACE_R;
