import { ASSUMPTIONS, type Assumptions } from '@niagara/house';
import { btuh, heat } from '../../format.ts';
import { Row, Rows, Section, Select } from '../../ui/index.tsx';
import styles from './heat.module.css';
import type { HeatPicture } from './useHeat.ts';

const QUESTIONS: Record<keyof Assumptions, string> = {
  windows: 'Windows',
  woodWalls: 'Wood walls',
  atticInsulation: 'Attic',
  basementInsulation: 'Basement walls',
  foundation: 'Foundation',
  basementDepth: 'Basement depth',
};
const OPTIONS: Record<Assumptions[keyof Assumptions], string> = {
  double_clear: 'Double',
  single: 'Single',
  single_with_storm: 'Single and storm',
  double_low_e: 'Double, low-E',
  empty: 'Empty',
  partial_fill: 'Part filled',
  r11_batt: 'R-11',
  dense_pack: 'Dense pack',
  none: 'Bare',
  r19: 'R-19',
  r30: 'R-30',
  r38: 'R-38',
  r49: 'R-49',
  foam_2in: '2 in foam',
  foam_2in_and_batts: '2 in foam, batts',
  block: 'Block',
  concrete: 'Concrete',
  brick: 'Brick',
  shallow: '3 ft',
  full: '4¾ ft',
};

type Choose = (choice: Partial<Assumptions>) => void;

function WhatIfs({ choice, onChoose }: { choice: Partial<Assumptions>; onChoose: Choose }) {
  const names = Object.keys(ASSUMPTIONS) as (keyof Assumptions)[];
  return (
    <Section title="What if">
      <Rows>
        {names.map((name) => {
          const options = ASSUMPTIONS[name].map((value) => ({ value, label: OPTIONS[value] }));
          return (
            <Row key={name} label={QUESTIONS[name]}>
              <Select
                label={QUESTIONS[name]}
                options={options}
                value={choice[name] ?? ASSUMPTIONS[name][0]}
                onChange={(value) => onChoose({ ...choice, [name]: value })}
              />
            </Row>
          );
        })}
      </Rows>
    </Section>
  );
}

/** The whole house: what it takes to hold it, room by room, and what nobody has measured yet. */
export function HouseHeat({
  picture,
  choice,
  onChoose,
  onSelect,
}: {
  picture: HeatPicture | null;
  choice: Partial<Assumptions>;
  onChoose: Choose;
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
              {heat(amount)}
            </Row>
          ))}
          <Row label={<b>House</b>}>{btuh(picture ? total : null)}</Row>
        </Rows>
      </Section>
      <WhatIfs choice={choice} onChoose={onChoose} />
    </>
  );
}
