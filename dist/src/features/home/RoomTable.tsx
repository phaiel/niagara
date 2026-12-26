import { useApp } from '../../data/app.tsx';
import { controlOf, heatedAreas, type Readings } from '../../data/readings.ts';
import { degrees, roomDegrees } from '../../format.ts';
import { OnOff, StatusMark, Table } from '../../ui/index.tsx';
import styles from './home.module.css';

const COLUMNS = ['Room', 'Temperature', 'Set', 'Call', 'Valve', 'Status'];

export function RoomTable({
  readings,
  onSelect,
}: {
  readings: Readings;
  onSelect: (area: string) => void;
}) {
  const { house } = useApp();
  return (
    <Table columns={COLUMNS}>
      {heatedAreas(house).map((area) => {
        const control = controlOf(area, readings);
        return (
          <tr key={area.id}>
            <td>
              <button type="button" className={styles.name} onClick={() => onSelect(area.id)}>
                {area.name}
              </button>
            </td>
            <td>{roomDegrees(control.temperature)}</td>
            <td>{degrees(control.setpoint)}</td>
            <td>
              <OnOff kind="call" on={control.calling} />
            </td>
            <td>
              <OnOff kind="valve" on={control.open} />
            </td>
            <td>
              <StatusMark status={control.status} />
            </td>
          </tr>
        );
      })}
    </Table>
  );
}
