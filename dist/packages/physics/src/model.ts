import { type Area, type Emitter, type House, houses, type Radiator } from '@niagara/house';
import { radiatorOutput } from './emitters/radiator.ts';
import { warmFloorOutput } from './emitters/warmFloor.ts';
import { type Climate, calibrationFactor } from './envelope/calibrate.ts';
import { type HeatPath, heatPaths } from './envelope/heatPaths.ts';
import { gainsByArea } from './gains.ts';
import { buildNetwork, doorId, type Network } from './solve/network.ts';
import type { HeatSource } from './solve/sources.ts';
import { type SteadyState, steadyState, type Target } from './solve/steady.ts';
import { HOUSE_TRAITS, type Traits, traitValue } from './traits.ts';

/** A house made ready to ask questions of. Building one takes a moment; each question after that is quick. */
export type HeatModel = {
  house: House;
  /** Calibrated heat paths. */
  paths: HeatPath[];
  network: Network;
  gains: Map<string, number>;
  traits: Traits;
  /** The same house before any traits: what a radiator nobody has measured is sized by. */
  untuned: HeatModel | null;
};

export function heatModel(house: House, calibration: number): HeatModel {
  const paths = heatPaths(house).map((path) => ({ ...path, ua: path.ua * calibration }));
  const network = buildNetwork(house, paths);
  return { house, paths, network, gains: gainsByArea(house), traits: {}, untuned: null };
}

/** The house as its readings say it is. Tuning a tuned model starts again from the untuned one. */
export function tuned(model: HeatModel, traits: Traits): HeatModel {
  const untuned = model.untuned ?? model;
  const { house } = untuned;
  const loss = traitValue(traits, HOUSE_TRAITS.heatLoss);
  const people = traitValue(traits, HOUSE_TRAITS.gains);
  const paths = untuned.paths.map((path) => ({ ...path, ua: path.ua * loss }));
  const gains = new Map([...untuned.gains].map(([area, btuh]) => [area, btuh * people]));
  return { house, paths, network: buildNetwork(house, paths), gains, traits, untuned };
}

/** What the one measured house says about all of them: every what-if is a change to the house as it was measured. */
function baseCalibration(): number {
  const measured = houses().find((house) => house.reading);
  if (!measured) throw new Error('No house has an energy reading to calibrate by');
  return calibrationFactor(measured);
}
/** Worked out the first time it is wanted: loading this file must not be able to fail. */
let calibration: number | undefined;

export function calibratedModel(house: House, traits: Traits = {}): HeatModel {
  calibration ??= baseCalibration();
  const model = heatModel(house, calibration);
  return Object.keys(traits).length ? tuned(model, traits) : model;
}

/** Mean water in an emitter on the design day. */
export function designWaterF({ plant, areas }: House, emitter: Emitter): number {
  const kind = emitter.kind === 'floor' ? 'mixing' : 'direct';
  const valve = areas
    .flatMap((a) => a.thermostat?.valves ?? [])
    .find((v) => v.id === emitter.valve);
  const circuit =
    plant.circuits.find((c) => c.id === valve?.circuit) ??
    plant.circuits.find((c) => (c.mixing ? 'mixing' : 'direct') === kind);
  if (!circuit) throw new Error(`${emitter.id} is on no circuit`);
  return circuit.supplyF - circuit.dropF / 2;
}

/** Btu/h from everything in an area at the design water temperature; null when something there is unmeasured. */
export function designOutput(house: House, area: Area): number | null {
  const outputs = area.emitters.map((emitter) => {
    const water = designWaterF(house, emitter);
    return emitter.kind === 'floor'
      ? warmFloorOutput(emitter, water, house.site.indoorF)
      : radiatorOutput(emitter, water, house.site.indoorF);
  });
  return outputs.reduce<number | null>(
    (sum, btuh) => (sum === null || btuh === null ? null : sum + btuh),
    0,
  );
}

export const alongWall = ({ wall, at: [x, d], size }: Radiator): [number, number] => {
  const middle = wall === 'front' || wall === 'back' ? x : d;
  return [middle - size.length / 2, middle + size.length / 2];
};

/** Where an area's emitters put their heat. Radiators share it by output, or by length until all are measured. */
export function heatSource(house: House, area: Area): HeatSource {
  const radiators = area.emitters.filter((e) => e.kind === 'radiator');
  const outputs = radiators.map((r) =>
    radiatorOutput(r, designWaterF(house, r), house.site.indoorF),
  );
  const measured = outputs.every((btuh) => btuh !== null);
  return {
    radiators: radiators.map((r, i) => ({
      side: r.wall,
      span: alongWall(r),
      share: (measured ? outputs[i] : null) ?? r.size.length,
    })),
    panels: area.emitters.flatMap((e) => (e.kind === 'floor' ? e.panels : [])),
  };
}

export const usuallyShut = ({ doors }: House): Set<string> =>
  new Set(doors.filter((d) => d.usually === 'closed').map((d) => doorId(d.between)));

export const designClimate = ({ site }: House): Climate => ({
  outdoorF: site.designOutdoorF,
  groundF: site.groundF,
});

/** Every heated area held at the indoor design temperature on the coldest day. */
export function coldestDay(
  model: HeatModel,
  climate = designClimate(model.house),
  shut: ReadonlySet<string> = usuallyShut(model.house),
): SteadyState {
  const { house, network, gains } = model;
  const targets = house.areas
    .filter((area) => area.emitters.length > 0)
    .map(
      (area): Target => ({
        area: area.id,
        temperatureF: house.site.indoorF,
        at: area.thermostat?.at ?? null,
        source: heatSource(house, area),
      }),
    );
  return steadyState(network, { targets, climate, gains, shut });
}

/** One thermostat's word on its area. */
export type Reading = { area: string; temperatureF: number; heating: boolean };

/** The house as its thermostats read it now. An area that is not calling is held up by the heat stored in it. */
export function houseNow(
  model: HeatModel,
  readings: Reading[],
  climate: Climate,
  shut: ReadonlySet<string> = usuallyShut(model.house),
): SteadyState {
  const { house, network, gains } = model;
  const targets = readings.flatMap((reading): Target[] => {
    const area = house.areas.find((a) => a.id === reading.area);
    if (!area) return [];
    return [
      {
        area: area.id,
        temperatureF: reading.temperatureF,
        at: area.thermostat?.at ?? null,
        source: reading.heating ? heatSource(house, area) : {},
      },
    ];
  });
  return steadyState(network, { targets, climate, gains, shut });
}
