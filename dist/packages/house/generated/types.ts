// Written by `npm run house` from nickel/. Do not edit.
// 2f83a65b7b4dbd3fa4e1329e3fcb5c8ff834a1b7e0015f8a9b8620ca82409725

export type Emitter = WarmFloor | Radiator;
/**
 * @minItems 4
 * @maxItems 4
 */
export type Rect = [number, number, number, number];
/**
 * @minItems 2
 * @maxItems 2
 */
export type Point = [number, number];
export type Rating =
  | {
      /**
       * I=B=R: 180 °F water, 65 °F air.
       */
      btuhPerFt: number;
      exponent: number;
      lengthFt: number;
      type: 'per_foot';
    }
  | {
      /**
       * Columns or tubes across one section.
       */
      count: number;
      heightIn: number;
      pattern: 'column' | 'tube';
      sections: number;
      type: 'sections';
    }
  | {
      exponent: number;
      type: 'watts';
      /**
       * EN 442: 70 °C mean water, 20 °C room.
       */
      wattsAtDt50: number;
    };
export type Side = 'front' | 'back' | 'left' | 'right';
export type Layer =
  | {
      /**
       * Btu/ft²·°F: the heat it holds for each degree.
       */
      capacity: number;
      cavityR: number;
      /**
       * Share of the area that is wood.
       */
      framing: number;
      name: string;
      studR: number;
    }
  | {
      /**
       * Btu/ft²·°F: the heat it holds for each degree.
       */
      capacity: number;
      name: string;
      r: number;
    };
export type Construction =
  | {
      /**
       * Both air films together.
       */
      filmsR: number;
      /**
       * From the far side to the room.
       */
      layers: Layer[];
      /**
       * Measured loss over calculated loss, where walls like this have been measured.
       */
      measuredShare: number;
      name: string;
      /**
       * Share of the sun on its outer face that it takes in.
       */
      sunAbsorbed?: number;
    }
  | {
      /**
       * Btu/ft²·°F: the heat it holds for each degree.
       */
      capacity: number;
      name: string;
      /**
       * Share of the sun on glass and frame that ends up indoors (SHGC).
       */
      sunAdmitted?: number;
      u: number;
    };

export interface ExportedHouse {
  house: House;
  questions: Question[];
}
export interface House {
  /**
   * Whole-house air changes per hour on the design day.
   */
  airChanges: number;
  areas: Area[];
  /**
   * True for the house that stands today; a planned house has no live readings.
   */
  built: boolean;
  constructions: {
    [k: string]: Construction;
  };
  doors: Door[];
  floors: Floor[];
  gains: {
    /**
     * People, cooking, lights and appliances.
     */
    btuh: number;
    /**
     * By area; the rest goes by floor area.
     */
    shares: {
      [k: string]: number;
    };
  };
  id: string;
  /**
   * What stands between two rooms, and between two storeys.
   */
  inside: {
    floor: string;
    wall: string;
  };
  name: string;
  plant: Plant;
  /**
   * What the boiler burned over a known stretch of weather: the check on everything calculated.
   */
  reading: EnergyReading | null;
  site: {
    designOutdoorF: number;
    /**
     * Compass bearing the street side faces.
     */
    frontAzimuth: number;
    /**
     * Deep ground: about the year's average air temperature.
     */
    groundF: number;
    /**
     * Share of the sun that the ground outside throws back.
     */
    groundReflects: number;
    indoorF: number;
    /**
     * Two decimals, about a kilometre: enough for the sun and the weather, and no address.
     */
    latitude: number;
    /**
     * East is positive.
     */
    longitude: number;
  };
  /**
   * Air climbs through a stairwell; `width` is the opening's.
   */
  stairwell: {
    from: string;
    to: string;
    width: number;
  } | null;
}
export interface Area {
  /**
   * Outdoor air, when not the house's own rate.
   */
  airCfm?: number;
  drawing: {
    fixtures: [number, number][][];
    /**
     * Stubs of wall inside the area.
     */
    walls: [[number, number], [number, number]][];
  };
  emitters: Emitter[];
  ground?: GroundContact;
  id: string;
  /**
   * Interior areas share the house's air leakage and people; buffers (basement, attic, sunroom) do not.
   */
  kind: 'interior' | 'buffer';
  name: string;
  /**
   * Its floor on the plan. Areas nobody walks through give a volume instead.
   */
  outline: {
    level: number;
    rects: Rect[];
  } | null;
  /**
   * Labels on the plan. They hold nothing else.
   */
  rooms: {
    at: Point;
    id: string;
    level: number;
    name: string;
  }[];
  surfaces: Surface[];
  thermostat?: Thermostat;
  use: 'living' | 'sleeping' | 'storage' | 'passage';
  volumeFt3?: number;
  walls: Wall[];
}
export interface WarmFloor {
  build: 'warmboard' | 'mortar_bed';
  id: string;
  kind: 'floor';
  name: string;
  /**
   * The part nothing stands on; all of it when left out.
   */
  open?: Rect[];
  panels: Rect[];
  tubesAlong: 'width' | 'depth';
  /**
   * The zone valve that feeds it; null while nobody knows.
   */
  valve: string | null;
}
export interface Radiator {
  /**
   * Middle of the radiator.
   */
  at: Point;
  /**
   * Null until someone looks it up.
   */
  holds: Holding | null;
  id: string;
  kind: 'radiator';
  name: string;
  /**
   * Null until someone measures it.
   */
  rating: Rating | null;
  size: {
    depth: number;
    height: number;
    length: number;
  };
  /**
   * The zone valve that feeds it; null while nobody knows.
   */
  valve: string | null;
  wall: Side;
}
export interface Holding {
  metalLb: number;
  waterGal: number;
}
export interface GroundContact {
  depthFt: number;
  floor: Layer[];
  floorFt2: number;
  perimeterFt: number;
  wall: Layer[];
  wallThicknessFt: number;
}
export interface Surface {
  beyond: string;
  construction: string;
  /**
   * Spans the outline when left out.
   */
  ft2?: number;
  id: string;
  kind: 'ceiling' | 'floor' | 'wall' | 'window';
}
export interface Thermostat {
  /**
   * Where it hangs, once someone has placed it.
   */
  at: Point | null;
  id: string;
  name: string;
  valves: {
    circuit: string;
    id: string;
  }[];
}
export interface Wall {
  /**
   * Another area's id, or `outdoors`.
   */
  beyond: string;
  construction: string;
  /**
   * Average, where a roof cuts the wall.
   */
  height: number;
  id: string;
  /**
   * Where the wall stands: d for front and back walls, x for left and right ones.
   */
  line: number;
  openings: Opening[];
  side: Side;
  /**
   * @minItems 2
   * @maxItems 2
   */
  span: [number, number];
}
export interface Opening {
  /**
   * Middle, along the wall.
   */
  at: number;
  construction: string;
  height: number;
  id: string;
  kind: 'window' | 'door';
  name: string;
  width: number;
}
export interface Door {
  /**
   * @minItems 2
   * @maxItems 2
   */
  between: [string, string];
  id: string;
  level: number;
  /**
   * @minItems 2
   * @maxItems 2
   */
  line: [[number, number], [number, number]];
  usually: 'open' | 'closed';
}
export interface Floor {
  ceilingFt: number;
  id: string;
  /**
   * Areas must cover this exactly.
   */
  inside: Rect[];
  level: number;
  name: string;
}
export interface Plant {
  boiler: Boiler;
  circuits: Circuit[];
  /**
   * On the return, in order from the separator to the boiler.
   */
  filters: Device[];
  /**
   * What an old radiator holds for each square foot EDR, where nobody has looked it up.
   */
  perEdr: Holding;
  /**
   * Water in the mains and the separator.
   */
  pipesGal: number;
  separator: Device;
}
export interface Boiler {
  /**
   * Degrees over its target, added up by the minute, at which the burner stops.
   */
  cutoffFMin: number;
  id: string;
  maxBtuh: number;
  /**
   * Lowest and highest steady output.
   */
  minBtuh: number;
  model?: string;
  name: string;
  waterGal: number;
}
export interface Circuit {
  /**
   * Design drop across the emitters.
   */
  dropF: number;
  id: string;
  meter: Device;
  /**
   * Blends the water down for floors.
   */
  mixing?: Device;
  name: string;
  pump: Device;
  /**
   * Design supply temperature.
   */
  supplyF: number;
}
export interface Device {
  id: string;
  model?: string;
  name: string;
}
export interface EnergyReading {
  btuPerM3: number;
  date: string;
  efficiency: number;
  /**
   * People, appliances and sun over the same hours.
   */
  gainsBtuh: number;
  gasM3: number;
  hours: number;
  indoorF: number;
  outdoorF: number;
}
export interface Question {
  /**
   * Whether it changes how much heat the house needs, or only how fast things happen.
   */
  about: 'heat' | 'time';
  id: string;
  label: string;
  options: {
    changes: {
      path: (string | number)[];
      value: unknown;
    }[];
    id: string;
    label: string;
  }[];
}
