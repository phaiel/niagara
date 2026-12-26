import { type Answers, houses } from '@niagara/house';
import {
  type AreaFlows,
  calibratedModel,
  coldestDay,
  flowsByArea,
  type HeatModel,
  houseNow,
  type SteadyState,
  type Traits,
  temperatureMap,
  warmSurfaces,
} from '@niagara/physics';
import { BOILER } from '@niagara/telemetry';
import { useMemo } from 'react';
import { controlOf, heatedAreas, type Readings } from '../../data/readings.ts';

export type Condition = 'now' | 'coldest';

export type HeatPicture = {
  model: HeatModel;
  state: SteadyState;
  flows: Map<string, AreaFlows>;
  /** °F at every cell of the plan. */
  map: Float64Array;
  /** Areas whose emitters are on. */
  heating: ReadonlySet<string>;
  /** Heated areas nobody reads, whose temperature is a guess. */
  estimated: ReadonlySet<string>;
  /** The temperature the colors are centred on. */
  targetF: number;
};

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

type Solved = Pick<HeatPicture, 'state' | 'targetF' | 'heating' | 'estimated'>;

function solveNow(model: HeatModel, readings: Readings, shut: ReadonlySet<string>): Solved | null {
  const outdoorF = readings.value(BOILER.outdoor);
  const controls = heatedAreas(model.house).map((area) => ({
    area: area.id,
    ...controlOf(area, readings),
  }));
  const known = controls.flatMap(({ area, temperature, open }) =>
    temperature === null ? [] : [{ area, temperatureF: temperature, heating: open === true }],
  );
  if (outdoorF === null || !known.length) return null;
  const setpoints = controls.flatMap((c) => c.setpoint ?? []);
  // The map needs a temperature for a heated area with no thermostat of its own. It takes the others' average, which is
  // shown as an estimate; whether its emitters are on is not guessed at.
  const unread = model.house.areas
    .filter((area) => area.emitters.length && !area.thermostat)
    .map(({ id }) => ({
      area: id,
      temperatureF: mean(known.map((r) => r.temperatureF)),
      heating: false,
    }));
  return {
    state: houseNow(
      model,
      [...known, ...unread],
      { outdoorF, groundF: model.house.site.groundF },
      shut,
    ),
    targetF: setpoints.length ? mean(setpoints) : model.house.site.indoorF,
    heating: new Set(known.filter((r) => r.heating).map((r) => r.area)),
    estimated: new Set(unread.map((r) => r.area)),
  };
}

function solveColdest(model: HeatModel, shut: ReadonlySet<string>): Solved {
  const state = coldestDay(model, undefined, shut);
  return {
    state,
    targetF: model.house.site.indoorF,
    heating: new Set(state.heat.keys()),
    estimated: new Set(),
  };
}

export function useHeatModel(houseId: string, answers: Answers, traits: Traits): HeatModel {
  return useMemo(() => {
    const house = houses(answers).find((h) => h.id === houseId);
    if (!house) throw new Error(`No house called ${houseId}`);
    return calibratedModel(house, traits);
  }, [houseId, answers, traits]);
}

/** The house's temperatures and heat flows, now or on the coldest day; null while there is nothing to go on. */
export function useHeat(
  model: HeatModel,
  condition: Condition,
  readings: Readings,
  shut: ReadonlySet<string>,
): HeatPicture | null {
  return useMemo(() => {
    const solved =
      condition === 'coldest' ? solveColdest(model, shut) : solveNow(model, readings, shut);
    if (!solved) return null;
    const { state, targetF, heating, estimated } = solved;
    const warm = warmSurfaces(model.house, state, heating);
    return {
      model,
      state,
      targetF,
      heating,
      estimated,
      flows: flowsByArea(model.network, state),
      map: temperatureMap(model, state, { shut, warm }),
    };
  }, [model, condition, readings, shut]);
}
