import type { Plant } from '../../schema/plant.ts';

export const plant: Plant = {
  boiler: { id: 'boiler', name: 'Vitodens 100-W', model: 'B1HE-120' },
  separator: { id: 'separator', name: 'Caleffi SEP4' },
  filters: [
    { id: 'dirt_separator', name: 'Discal DirtMag' },
    { id: 'strainer', name: 'Y-strainer' },
  ],
  circuits: [
    {
      id: 'cast_iron',
      name: 'Cast iron',
      pump: { id: 'cast_iron_pump', name: 'Grundfos ALPHA 15' },
      meter: { id: 'cast_iron_meter', name: 'Ultrasonic meter', model: 'TM1' },
      supplyF: 160,
      dropF: 20,
    },
    {
      id: 'underfloor',
      name: 'Underfloor',
      pump: { id: 'underfloor_pump', name: 'Taco RMB-1 pump' },
      mixing: { id: 'mixing_block', name: 'Taco RMB-1' },
      meter: { id: 'underfloor_meter', name: 'Ultrasonic meter', model: 'TM1' },
      supplyF: 120,
      dropF: 10,
    },
  ],
};
