import { type Answers, questionsOf } from '@niagara/house';
import { btuh, heat } from '../../format.ts';
import { Row, Rows, Section, Select } from '../../ui/index.tsx';
import styles from './heat.module.css';
import type { HeatPicture } from './useHeat.ts';

type OnAnswer = (answers: Answers) => void;

function WhatIfs({
  houseId,
  answers,
  onAnswer,
}: {
  houseId: string;
  answers: Answers;
  onAnswer: OnAnswer;
}) {
  return (
    <Section title="What if">
      <Rows>
        {questionsOf(houseId)
          .filter((question) => question.about === 'heat')
          .map(({ id, label, options }) => (
            <Row key={id} label={label}>
              <Select
                label={label}
                options={options.map((o) => ({ value: o.id, label: o.label }))}
                value={answers[id] ?? options[0]?.id ?? ''}
                onChange={(answer) => onAnswer({ ...answers, [id]: answer })}
              />
            </Row>
          ))}
      </Rows>
    </Section>
  );
}

/** The whole house: what it takes to hold it, room by room, and what nobody has measured yet. */
export function HouseHeat({
  picture,
  houseId,
  answers,
  onAnswer,
  onSelect,
}: {
  picture: HeatPicture | null;
  houseId: string;
  answers: Answers;
  onAnswer: OnAnswer;
  onSelect: (area: string) => void;
}) {
  const needed = [...(picture?.state.heat ?? [])].sort((a, b) => b[1] - a[1]);
  const total = needed.reduce((sum, [, amount]) => sum + amount, 0);
  const names = new Map(picture?.model.house.areas.map((a) => [a.id, a.name]));
  return (
    <>
      <Section title="Heat needed, Btu/h">
        <Rows>
          {needed.map(([id, amount]) => (
            <Row
              key={id}
              label={
                <button type="button" className={styles.pick} onClick={() => onSelect(id)}>
                  {names.get(id)}
                </button>
              }
            >
              {picture?.estimated.has(id) ? `About ${heat(amount)}` : heat(amount)}
            </Row>
          ))}
          <Row label={<b>House</b>}>{btuh(picture ? total : null)}</Row>
        </Rows>
      </Section>
      <WhatIfs houseId={houseId} answers={answers} onAnswer={onAnswer} />
    </>
  );
}
