import { type Answers, houses } from '@niagara/house';
import {
  type AreaFlows,
  calibratedModel,
  coldestDay,
  flowsByArea,
  type HeatModel,
  houseNow,
  type SteadyState,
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
  /** The temperature the colors are centred on. */
  targetF: number;
};

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

type Solved = Pick<HeatPicture, 'state' | 'targetF' | 'heating'>;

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
  // A heated area with no thermostat of its own is taken to be as warm as the ones that have one.
  const unread = model.house.areas
    .filter((area) => area.emitters.length && !area.thermostat)
    .map(({ id }) => ({
      area: id,
      temperatureF: mean(known.map((r) => r.temperatureF)),
      heating: known.some((r) => r.heating),
    }));
  const all = [...known, ...unread];
  return {
    state: houseNow(model, all, { outdoorF, groundF: model.house.site.groundF }, shut),
    targetF: setpoints.length ? mean(setpoints) : model.house.site.indoorF,
    heating: new Set(all.filter((r) => r.heating).map((r) => r.area)),
  };
}

function solveColdest(model: HeatModel, shut: ReadonlySet<string>): Solved {
  const state = coldestDay(model, undefined, shut);
  return { state, targetF: model.house.site.indoorF, heating: new Set(state.heat.keys()) };
}

export function useHeatModel(houseId: string, answers: Answers): HeatModel {
  return useMemo(() => {
    const house = houses(answers).find((h) => h.id === houseId);
    if (!house) throw new Error(`No house called ${houseId}`);
    return calibratedModel(house);
  }, [houseId, answers]);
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
    const { state, targetF, heating } = solved;
    const warm = warmSurfaces(model.house, state, heating);
    return {
      model,
      state,
      targetF,
      heating,
      flows: flowsByArea(model.network, state),
      map: temperatureMap(model, state, { shut, warm }),
    };
  }, [model, condition, readings, shut]);
}
