import type { TunedTrait } from '@niagara/telemetry';
import styles from './model.module.css';

/** From half to double, so that half and double are equally far from as described. */
const HALF = Math.log(1 / 2);
const DOUBLE = Math.log(2);
const WIDTH = 120;
const HEIGHT = 16;
const MIDDLE = HEIGHT / 2;
const DOT = 4;

const place = (factor: number) => {
  const share = (Math.log(factor) - HALF) / (DOUBLE - HALF);
  return DOT + Math.min(1, Math.max(0, share)) * (WIDTH - 2 * DOT);
};

/** A trait's value and range against the house as described, which is the tick in the middle. */
export const Range = ({ value, low, high }: TunedTrait) => (
  <svg className={styles.range} width={WIDTH} height={HEIGHT} aria-hidden="true">
    <line className={styles.scale} x1={DOT} x2={WIDTH - DOT} y1={MIDDLE} y2={MIDDLE} />
    <line className={styles.described} x1={place(1)} x2={place(1)} y1="2" y2={HEIGHT - 2} />
    <line className={styles.within} x1={place(low)} x2={place(high)} y1={MIDDLE} y2={MIDDLE} />
    <circle cx={place(value)} cy={MIDDLE} r={DOT} />
  </svg>
);
