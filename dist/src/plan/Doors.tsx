import { doorId } from '@niagara/physics';
import styles from './FloorPlan.module.css';
import type { PlanProps } from './FloorPlan.tsx';

const NOBODY: ReadonlySet<string> = new Set();

/** Inside doors. Where a page lets them be moved, each is a switch. */
export function Doors({
  house,
  level,
  shut = NOBODY,
  onDoor,
}: Pick<PlanProps, 'house' | 'shut' | 'onDoor'> & { level: number }) {
  return house.doors
    .filter((door) => door.level === level)
    .map(({ between, line: [[x0, d0], [x1, d1]] }) => {
      const id = doorId(between);
      const place = { x1: x0, x2: x1, y1: -d0, y2: -d1 };
      const names = between.map((area) => house.areas.find((a) => a.id === area)?.name).join(', ');
      const leaf = shut.has(id) ? <line className={styles.leaf} {...place} /> : null;
      if (!onDoor) return <g key={id}>{leaf}</g>;
      return (
        <g
          key={id}
          className={styles.doorway}
          role="switch"
          tabIndex={0}
          aria-checked={!shut.has(id)}
          aria-label={`Door: ${names}`}
          onClick={() => onDoor(id)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') onDoor(id);
          }}
        >
          <line className={styles.reach} {...place} />
          {leaf}
        </g>
      );
    });
}
