import type { Area } from '@niagara/house';
import { controlOf, type Readings } from '../data/readings.ts';
import { degrees, roomDegrees } from '../format.ts';
import styles from './RoomReading.module.css';

/** A thermostat's temperature and setpoint, written on the plan. Areas without one show nothing. */
export function RoomReading({ area, readings }: { area: Area; readings: Readings }) {
  if (!area.thermostat) return null;
  const { temperature, setpoint } = controlOf(area, readings);
  return (
    <>
      <text className={styles.temperature} y="1.75">
        {roomDegrees(temperature)}
      </text>
      <text className={styles.setpoint} y="3">
        Set {degrees(setpoint)}
      </text>
    </>
  );
}
