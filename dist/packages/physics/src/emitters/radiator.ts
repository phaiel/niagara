import type { Radiator, Rating } from '@niagara/house';
import { EDR_PER_SECTION } from './sectionTable.ts';

// Every radiator follows output = Q_ref × (ΔT / ΔT_ref)^n, where ΔT is mean water less room temperature
// (ASHRAE Handbook, HVAC Systems and Equipment, ch. 36; EN 442-2 for panels).

type Reference = { btuh: number; deltaF: number; exponent: number };

const BTUH_PER_WATT = 3.412;
/** EN 442 rates at 70 °C mean water in a 20 °C room. */
const DT50_F = 90;
/** I=B=R baseboard: 180 °F water, 65 °F air, and a 15% "heating effect" the water never gives up. */
const PER_FOOT = { deltaF: 115, heatingEffect: 1.15 };
/** One square foot EDR: 150 Btu/h from 170 °F mean water in a 70 °F room. */
const EDR = { btuh: 150, deltaF: 100, exponent: 1.3 };

function reference(rating: Rating): Reference {
  switch (rating.type) {
    case 'watts':
      return {
        btuh: rating.wattsAtDt50 * BTUH_PER_WATT,
        deltaF: DT50_F,
        exponent: rating.exponent,
      };
    case 'per_foot':
      return {
        btuh: (rating.btuhPerFt / PER_FOOT.heatingEffect) * rating.lengthFt,
        deltaF: PER_FOOT.deltaF,
        exponent: rating.exponent,
      };
    case 'sections': {
      const perSection = EDR_PER_SECTION[rating.pattern][rating.count]?.[rating.heightIn];
      if (!perSection)
        throw new Error(`No table entry: ${rating.count}-${rating.pattern}, ${rating.heightIn} in`);
      return { ...EDR, btuh: perSection * rating.sections * EDR.btuh };
    }
  }
}

/** Square feet EDR: the size old radiators are listed by. */
export function radiatorEdr(rating: Rating): number {
  const { btuh, deltaF, exponent } = reference(rating);
  return (btuh * (EDR.deltaF / deltaF) ** exponent) / EDR.btuh;
}

/** A rating for a radiator that gives this much heat at this drop. */
export const ratingFor = (btuh: number, deltaF: number): Rating => ({
  type: 'watts',
  wattsAtDt50: (btuh / BTUH_PER_WATT) * (DT50_F / deltaF) ** EDR.exponent,
  exponent: EDR.exponent,
});

/** Btu/h at a mean water and room temperature; null for a radiator nobody has measured. */
export function radiatorOutput({ rating }: Radiator, meanWaterF: number, roomF: number) {
  if (!rating) return null;
  const { btuh, deltaF, exponent } = reference(rating);
  return btuh * (Math.max(0, meanWaterF - roomF) / deltaF) ** exponent;
}
