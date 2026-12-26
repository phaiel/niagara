import type { House } from '@niagara/house';

/** Where a value comes from. */
export type Source =
  | { kind: 'mqtt'; topic: string }
  | { kind: 'viessmann'; feature: string; property: string }
  | { kind: 'weather'; variable: string }
  | { kind: 'derived' };

export type Unit = '°F' | '%' | 'h' | 'starts' | 'm³' | 'gpm' | 'Btu/h' | 'W/m²';

/** One thing the house reports. Its id is also its name in the database, so it never changes once in use. */
export type Signal = {
  id: string;
  label: string;
  /** Null for an on/off point. */
  unit: Unit | null;
  source: Source;
  /** How often a healthy source reports. */
  everySeconds: number;
};

const EVERY = {
  slow: 240,
  thermostat: 180,
  contact: 120,
  water: 60,
  derived: 60,
  weather: 3600,
} as const;

const mqtt = (path: string): Source => ({ kind: 'mqtt', topic: `niagara/${path}` });
const viessmann = (feature: string, property: string): Source => ({
  kind: 'viessmann',
  feature,
  property,
});

export const BOILER = {
  burning: 'boiler.burning',
  modulation: 'boiler.modulation',
  hours: 'boiler.hours',
  starts: 'boiler.starts',
  supply: 'boiler.supply',
  return: 'boiler.return',
  gasToday: 'boiler.gas_today',
  outdoor: 'outdoor.temperature',
} as const;

/** From a weather service, so never quite this house's own weather. Sunlight is what nothing here measures. */
export const WEATHER = {
  outdoor: 'weather.temperature',
  sunDirect: 'sun.direct',
  sunDiffuse: 'sun.diffuse',
} as const;

/** The signals of one thermostat, its valves, or one circuit, by what they say. */
export const areaSignals = (area: string) => ({
  temperature: `${area}.temperature`,
  setpoint: `${area}.setpoint`,
  call: `${area}.call`,
});
export const valveSignal = (valve: string) => `${valve}.open`;
export const circuitSignals = (circuit: string) => ({
  supply: `${circuit}.supply`,
  return: `${circuit}.return`,
  flow: `${circuit}.flow`,
  heat: `${circuit}.heat`,
});

const boilerSignals = (): Signal[] => {
  const burner = 'heating.burners.0';
  const from = (id: string, label: string, unit: Unit | null, source: Source): Signal => ({
    id,
    label,
    unit,
    source,
    everySeconds: EVERY.slow,
  });
  return [
    from(BOILER.burning, 'Burner', null, viessmann(burner, 'active')),
    from(BOILER.modulation, 'Modulation', '%', viessmann(`${burner}.modulation`, 'value')),
    from(BOILER.hours, 'Burner hours', 'h', viessmann(`${burner}.statistics`, 'hours')),
    from(BOILER.starts, 'Burner starts', 'starts', viessmann(`${burner}.statistics`, 'starts')),
    from(
      BOILER.supply,
      'Boiler supply',
      '°F',
      viessmann('heating.boiler.sensors.temperature.commonSupply', 'value'),
    ),
    from(
      BOILER.gasToday,
      'Gas today',
      'm³',
      viessmann('heating.gas.consumption.summary.heating', 'currentDay'),
    ),
    from(
      BOILER.outdoor,
      'Outdoors',
      '°F',
      viessmann('heating.sensors.temperature.outside', 'value'),
    ),
    {
      id: BOILER.return,
      label: 'Boiler return',
      unit: '°F',
      source: mqtt('boiler/return'),
      everySeconds: EVERY.water,
    },
  ];
};

function thermostatSignals({ areas }: House): Signal[] {
  return areas.flatMap(({ id, name, thermostat }): Signal[] => {
    if (!thermostat) return [];
    const ids = areaSignals(id);
    const reading = (signal: string, label: string, unit: Unit | null, everySeconds: number) => ({
      id: signal,
      label: `${name} ${label}`,
      unit,
      source: mqtt(signal.replace('.', '/')),
      everySeconds,
    });
    return [
      reading(ids.temperature, 'temperature', '°F', EVERY.thermostat),
      reading(ids.setpoint, 'setpoint', '°F', EVERY.thermostat),
      reading(ids.call, 'call', null, EVERY.contact),
      ...thermostat.valves.map((v) => reading(valveSignal(v.id), 'valve', null, EVERY.contact)),
    ];
  });
}

function waterSignals({ plant }: House): Signal[] {
  return plant.circuits.flatMap(({ id, name }): Signal[] => {
    const ids = circuitSignals(id);
    const water = (signal: string, label: string, unit: Unit): Signal => ({
      id: signal,
      label: `${name} ${label}`,
      unit,
      source: mqtt(signal.replace('.', '/')),
      everySeconds: EVERY.water,
    });
    return [
      water(ids.supply, 'supply', '°F'),
      water(ids.return, 'return', '°F'),
      water(ids.flow, 'flow', 'gpm'),
      {
        id: ids.heat,
        label: `${name} heat`,
        unit: 'Btu/h',
        source: { kind: 'derived' },
        everySeconds: EVERY.derived,
      },
    ];
  });
}

const weatherSignals = (): Signal[] => {
  const from = (id: string, label: string, unit: Unit, variable: string): Signal => ({
    id,
    label,
    unit,
    source: { kind: 'weather', variable },
    everySeconds: EVERY.weather,
  });
  return [
    from(WEATHER.outdoor, 'Outdoors, forecast', '°F', 'temperature_2m'),
    from(WEATHER.sunDirect, 'Direct sun', 'W/m²', 'direct_normal_irradiance'),
    from(WEATHER.sunDiffuse, 'Sky light', 'W/m²', 'diffuse_radiation'),
  ];
};

/** Everything a house can report, worked out from what is in it. Adding a thermostat adds its signals. */
export const signalsOf = (house: House): Signal[] => [
  ...boilerSignals(),
  ...thermostatSignals(house),
  ...waterSignals(house),
  ...weatherSignals(),
];
