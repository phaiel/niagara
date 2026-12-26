// Where everything on the schematic stands, worked out from the plant: a lane for each circuit, a branch for each valve.
import type { Area, Circuit, House } from '@niagara/house';

export type Branch = { x: number; area: Area; valve: string };
export type Lane = {
  circuit: Circuit;
  supplyY: number;
  returnY: number;
  branches: Branch[];
};

export const SIZE = { width: 1000, laneHeight: 250 };
export const X = {
  boiler: 60,
  filters: 160,
  separator: 270,
  riser: 330,
  pump: 400,
  meter: 480,
  header: 550,
};
const HEADER_END = SIZE.width - 40;
const SUPPLY_FROM_TOP = 50;
const RETURN_FROM_TOP = 190;

function branchesOf({ areas }: House, circuit: string): Branch[] {
  const fed = areas.flatMap((area) =>
    (area.thermostat?.valves ?? [])
      .filter((v) => v.circuit === circuit)
      .map((v) => ({ area, valve: v.id })),
  );
  const pitch = (HEADER_END - X.header) / fed.length;
  return fed.map((branch, i) => ({ ...branch, x: X.header + (i + 1 / 2) * pitch }));
}

export function layOut(house: House) {
  const lanes = house.plant.circuits.map(
    (circuit, i): Lane => ({
      circuit,
      supplyY: i * SIZE.laneHeight + SUPPLY_FROM_TOP,
      returnY: i * SIZE.laneHeight + RETURN_FROM_TOP,
      branches: branchesOf(house, circuit.id),
    }),
  );
  const height = lanes.length * SIZE.laneHeight;
  const HALF_GAP = 45;
  return {
    lanes,
    height,
    headerEnd: HEADER_END,
    primary: { supplyY: height / 2 - HALF_GAP, returnY: height / 2 + HALF_GAP },
  };
}
