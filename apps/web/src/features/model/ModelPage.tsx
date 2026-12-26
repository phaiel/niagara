import { traitsOf } from '@niagara/physics';
import type { Trial, Tuning } from '@niagara/telemetry';
import { useApp } from '../../data/app.tsx';
import { useTuning } from '../../data/tuning.ts';
import { day, NONE, share, shareRange, within, withinShare } from '../../format.ts';
import { Page, Readout } from '../../shell/Shell.tsx';
import { Card, Section, Table } from '../../ui/index.tsx';
import styles from './model.module.css';
import { Range } from './Range.tsx';

/** Each thing readings can teach, beside what they have taught so far. */
function Traits({ current }: { current: Trial | null }) {
  const { house } = useApp();
  const learned = new Map((current?.traits ?? []).map((t) => [t.id, t]));
  return (
    <Table columns={['Part', 'Of described', 'Range', '']}>
      {traitsOf(house).map(({ id, label }) => {
        const trait = learned.get(id);
        return (
          <tr key={id}>
            <td>{label}</td>
            <td>{share(trait?.value)}</td>
            <td>{trait ? shareRange(trait) : NONE}</td>
            <td>{trait ? <Range {...trait} /> : null}</td>
          </tr>
        );
      })}
    </Table>
  );
}

const Nights = ({ trials }: { trials: Trial[] }) => (
  <Table columns={['Tested', 'Rooms', 'Heat', 'Result']}>
    {trials.map(({ testedTo, after, adopted }) => (
      <tr key={testedTo}>
        <td>{day(testedTo)}</td>
        <td>{within(after.roomsF)}</td>
        <td>{withinShare(after.heat)}</td>
        <td>{adopted ? 'Adopted' : 'Kept old'}</td>
      </tr>
    ))}
  </Table>
);

/** How the model in use did on the newest days, whichever model that is. */
function accuracyNow({ trials }: Tuning) {
  const [newest] = trials;
  return newest && (newest.adopted ? newest.after : newest.before);
}

export function ModelPage() {
  const { data, isError, failureCount } = useTuning();
  const accuracy = data && accuracyNow(data);
  const days = data?.days;
  // A failed try is enough: React Query keeps isError false while it retries.
  const reachable = data !== undefined || (!isError && failureCount === 0);
  return (
    <Page
      bar={
        <>
          <h1>Model</h1>
          <Readout label="Rooms">{within(accuracy?.roomsF)}</Readout>
          <Readout label="Heat">{withinShare(accuracy?.heat)}</Readout>
          {data && !data.trials.length ? (
            <Readout label="Days of readings">
              {days ? `${days.usable} / ${days.needed}` : NONE}
            </Readout>
          ) : null}
          {reachable ? null : <Readout label="Server">Not reachable</Readout>}
        </>
      }
    >
      <div className={styles.columns}>
        <Card>
          <Section title="Learned">
            <Traits current={data?.current ?? null} />
          </Section>
        </Card>
        <Card>
          <Section title="Nights">
            <Nights trials={data?.trials ?? []} />
          </Section>
        </Card>
      </div>
    </Page>
  );
}
