import { type EnergyReading, type House, OUTDOORS } from '@niagara/house';
import { GROUND, type HeatPath, heatPaths } from './heatPaths.ts';

export type Climate = { outdoorF: number; groundF: number };

const total = (paths: HeatPath[]) => paths.reduce((sum, path) => sum + path.ua, 0);

/** The house's heat loss with every room at one temperature and each buffer settled between its neighbours. */
export function wholeHouseLoss(house: House, indoorF: number, climate: Climate): number {
  const paths = heatPaths(house);
  const buffers = new Set(house.areas.filter((a) => a.kind === 'buffer').map((a) => a.id));
  const leaving = (from: string, to: string) =>
    total(paths.filter((p) => p.area === from && p.beyond === to));

  const direct = total(paths.filter((p) => !buffers.has(p.area) && p.beyond === OUTDOORS));
  const throughBuffers = [...buffers].map((buffer) => {
    const inward = total(paths.filter((p) => p.beyond === buffer));
    const outward = leaving(buffer, OUTDOORS);
    const down = leaving(buffer, GROUND);
    const settled =
      (inward * indoorF + outward * climate.outdoorF + down * climate.groundF) /
      (inward + outward + down);
    return inward * (indoorF - settled);
  });
  return (
    direct * (indoorF - climate.outdoorF) + throughBuffers.reduce((sum, btuh) => sum + btuh, 0)
  );
}

const measuredLoss = (reading: EnergyReading) =>
  (reading.gasM3 * reading.btuPerM3 * reading.efficiency) / reading.hours + reading.gainsBtuh;

/**
 * What the boiler says the house loses over what the drawings add up to. Every envelope path is scaled by it, because
 * one reading cannot say which of them is off.
 */
export function calibrationFactor(house: House, groundF = house.site.groundF): number {
  const { reading } = house;
  if (!reading) throw new Error(`${house.id} has no energy reading`);
  const climate = { outdoorF: reading.outdoorF, groundF };
  return measuredLoss(reading) / wholeHouseLoss(house, reading.indoorF, climate);
}
