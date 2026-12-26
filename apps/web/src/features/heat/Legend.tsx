import { degrees } from '../../format.ts';
import { HALF_RANGE_F } from './colors.ts';
import styles from './heat.module.css';

export function Legend({ targetF }: { targetF: number }) {
  const ticks = [-1, -1 / 2, 0, 1 / 2, 1].map((share) => targetF + share * HALF_RANGE_F);
  return (
    <div className={styles.legend}>
      <div className={styles.ramp} />
      <div className={styles.ticks}>
        {ticks.map((f) => (
          <span key={f}>{degrees(f)}</span>
        ))}
      </div>
    </div>
  );
}
