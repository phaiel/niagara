import { MINUTES_PER_HOUR } from '@niagara/basics';
import type { Area, Circuit, Emitter, House, Radiator } from '@niagara/house';
import { AIR_BTU_PER_FT3_F } from '../constants.ts';
import { radiatorEdr, radiatorOutput, ratingFor } from '../emitters/radiator.ts';
import { warmFloorCapacity, warmFloorOutput } from '../emitters/warmFloor.ts';
import { coldestDay, designWaterF, type HeatModel } from '../model.ts';
import { areaVolume } from '../plan/size.ts';
import type { Doorway } from '../solve/network.ts';
import { HOUSE_TRAITS, outputFactor, traitValue } from '../traits.ts';
import { type Fabric, fabricOf, placesOf, WATER } from './fabric.ts';
import { CONTENTS, IRON, STEP_MIN, WATER_LB_PER_GAL } from './settings.ts';
import { type Sunfall, sunfallOf } from './sunshine.ts';

// Everything about a house that does not change while it runs. The state holds everything that does.

/** One thing that asks for heat: a thermostat, or an area whose emitter has no known valve and is given its own. */
export type Control = { area: string; room: number; circuits: ReadonlySet<number> };

export type WorldEmitter = {
  id: string;
  room: number;
  control: number;
  circuit: number;
  /** Btu/°F of water and metal. */
  capacity: number;
  /** Btu/h it takes from the water for each degree the supply is warmer than it. */
  flowUa: number;
  /** Btu/h at a mean water and room temperature. */
  output: (waterF: number, roomF: number) => number;
};

export type World = {
  house: House;
  places: string[];
  /** The boiler water's place among them. */
  water: number;
  fabric: Fabric;
  sunfall: Sunfall;
  doorways: (Doorway & { from: number; to: number })[];
  /** By area. */
  capacities: number[];
  gains: number[];
  controls: Control[];
  emitters: WorldEmitter[];
  circuits: Circuit[];
  /** How long one step is, in minutes and in hours. */
  stepMin: number;
  stepH: number;
  /** Btu/°F of the boiler, the separator and the mains. */
  waterCapacity: number;
};

/** Air and furniture; under the house and over it, air alone. */
function capacityOf(house: House, area: Area): number {
  const { floorFt2, ft3 } = areaVolume(house, area);
  return Math.max(floorFt2 * CONTENTS, ft3 * AIR_BTU_PER_FT3_F);
}

/** Radiators nobody has measured are taken to be the size that holds their area on the coldest day, by length. */
function ratedRadiators(house: House, area: Area, needed: number): Map<string, Radiator> {
  const radiators = area.emitters.filter((e) => e.kind === 'radiator');
  const drop = (r: Radiator) => designWaterF(house, r) - house.site.indoorF;
  const given = (r: Radiator) => radiatorOutput(r, designWaterF(house, r), house.site.indoorF) ?? 0;
  const left = needed - radiators.reduce((sum, r) => sum + given(r), 0);
  const length = radiators.reduce((sum, r) => sum + (r.rating ? 0 : r.size.length), 0);
  return new Map(
    radiators.map((r) => {
      const share = (Math.max(0, left) * r.size.length) / length;
      return [r.id, r.rating ? r : { ...r, rating: ratingFor(share, drop(r)) }];
    }),
  );
}

function radiatorCapacity({ plant }: House, { holds, rating }: Radiator): number {
  const edr = rating ? radiatorEdr(rating) : 0;
  const { waterGal, metalLb } = holds ?? {
    waterGal: plant.perEdr.waterGal * edr,
    metalLb: plant.perEdr.metalLb * edr,
  };
  return waterGal * WATER_LB_PER_GAL + metalLb * IRON;
}

type Placed = { room: number; control: number; circuit: number; factor: number };

function worldEmitter(house: House, emitter: Emitter, { factor, ...placed }: Placed) {
  const floor = emitter.kind === 'floor';
  const output = (waterF: number, roomF: number) =>
    floor ? warmFloorOutput(emitter, waterF, roomF) : (radiatorOutput(emitter, waterF, roomF) ?? 0);
  const design = factor * output(designWaterF(house, emitter), house.site.indoorF);
  const dropF = house.plant.circuits[placed.circuit]?.dropF ?? 1;
  return {
    id: emitter.id,
    ...placed,
    capacity: floor ? warmFloorCapacity(emitter) : radiatorCapacity(house, emitter),
    // The supply is half the drop above the mean water, which is the emitter's own temperature here.
    flowUa: (2 * design) / dropF,
    output: (waterF: number, roomF: number) => factor * output(waterF, roomF),
  };
}

/** The circuit an emitter is on: its valve's, or for an unknown valve the one of its kind. */
function circuitOf({ areas, plant }: House, emitter: Emitter): number {
  const valves = areas.flatMap((a) => a.thermostat?.valves ?? []);
  const known = valves.find((v) => v.id === emitter.valve)?.circuit;
  return plant.circuits.findIndex((c) =>
    known ? c.id === known : (c.mixing !== undefined) === (emitter.kind === 'floor'),
  );
}

/** What each area takes on the coldest day, by the house as described. */
const sizing = new WeakMap<HeatModel, ReadonlyMap<string, number>>();

function neededOf(model: HeatModel): ReadonlyMap<string, number> {
  const described = model.untuned ?? model;
  const needed = sizing.get(described) ?? coldestDay(described).heat;
  sizing.set(described, needed);
  return needed;
}

function equipment(model: HeatModel) {
  const { house } = model;
  const needed = neededOf(model);
  const placed = house.areas.flatMap((area, room) => {
    const rated = ratedRadiators(house, area, needed.get(area.id) ?? 0);
    return area.emitters.map((emitter) => {
      const owner = house.areas.find((a) =>
        a.thermostat?.valves.some((v) => v.id === emitter.valve),
      );
      const sized = rated.get(emitter.id) ?? emitter;
      return {
        emitter: sized,
        room,
        owner: owner?.id ?? area.id,
        factor: outputFactor(model.traits, emitter),
      };
    });
  });
  const owners = [...new Set(placed.map((p) => p.owner))];
  const emitters = placed.map(({ emitter, room, owner, factor }) =>
    worldEmitter(house, emitter, {
      factor,
      room,
      control: owners.indexOf(owner),
      circuit: circuitOf(house, emitter),
    }),
  );
  const controls = owners.map(
    (area, i): Control => ({
      area,
      room: house.areas.findIndex((a) => a.id === area),
      circuits: new Set(emitters.filter((e) => e.control === i).map((e) => e.circuit)),
    }),
  );
  return { emitters, controls };
}

export function worldOf(model: HeatModel, stepMin = STEP_MIN): World {
  const { house, gains, network, traits } = model;
  const places = placesOf(house);
  const stepH = stepMin / MINUTES_PER_HOUR;
  const { boiler, pipesGal, circuits } = house.plant;
  const fabric = fabricOf(model, stepH);
  const held = traitValue(traits, HOUSE_TRAITS.heatHeld);
  return {
    house,
    places,
    water: places.indexOf(WATER),
    fabric,
    sunfall: sunfallOf(model, fabric),
    doorways: network.doorways.map((d) => ({
      ...d,
      from: places.indexOf(d.between[0]),
      to: places.indexOf(d.between[1]),
    })),
    capacities: house.areas.map((area) => held * capacityOf(house, area)),
    gains: house.areas.map((area) => gains.get(area.id) ?? 0),
    ...equipment(model),
    circuits,
    stepMin,
    stepH,
    waterCapacity: (boiler.waterGal + pipesGal) * WATER_LB_PER_GAL,
  };
}
