import type { Area } from '@niagara/house';
import type { Part } from '@niagara/physics';
import { btuh, degrees, heat, roomDegrees } from '../../format.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Row, Rows, Section } from '../../ui/index.tsx';
import styles from './heat.module.css';
import { PART_NAMES, supplyOf } from './layers.tsx';
import type { HeatPicture } from './useHeat.ts';

/** Flows smaller than this say nothing. */
const SHOWN_BTUH = 10;

const largestFirst = <K,>(flows: Map<K, number>) =>
  [...flows].filter(([, amount]) => Math.abs(amount) >= SHOWN_BTUH).sort((a, b) => b[1] - a[1]);

/** Where one area's heat comes from and where it goes. */
export function AreaHeat({
  area,
  picture,
  onClose,
}: {
  area: Area;
  picture: HeatPicture;
  onClose: () => void;
}) {
  const { model, state, flows, heating, estimated } = picture;
  const { house, gains } = model;
  const own = flows.get(area.id);
  const supply = supplyOf(picture, area);
  const names = new Map(house.areas.map((a) => [a.id, a.name]));
  const between = largestFirst(own?.areas ?? new Map<string, number>());
  const incoming = between.filter(([, amount]) => amount < 0).reverse();
  const outgoing = between.filter(([, amount]) => amount > 0);
  const f = state.temperatures.get(area.id);
  const guessed = estimated.has(area.id);
  return (
    <>
      <Section
        title={area.name}
        action={
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        }
      >
        <Rows>
          <Row label="Temperature">
            {supply && !guessed ? roomDegrees(f) : `About ${degrees(f)}`}
          </Row>
          {supply ? <Row label="Heat needed">{btuh(supply.needed)}</Row> : null}
          {supply ? <Row label="Emitters give">{btuh(supply.available)}</Row> : null}
        </Rows>
      </Section>
      <Section title="In, Btu/h">
        <Rows>
          {supply ? (
            <Row label={heating.has(area.id) || guessed ? 'Emitters' : 'Stored heat'}>
              {heat(supply.needed)}
            </Row>
          ) : null}
          <Row label="People and appliances">{heat(gains.get(area.id) ?? 0)}</Row>
          {incoming.map(([id, amount]) => (
            <Row key={id} label={names.get(id)}>
              {heat(-amount)}
            </Row>
          ))}
        </Rows>
      </Section>
      <Section title="Out, Btu/h">
        <Rows>
          {largestFirst(own?.outdoors ?? new Map<Part, number>()).map(([part, amount]) => (
            <Row key={part} label={PART_NAMES[part]}>
              {heat(amount)}
            </Row>
          ))}
          {outgoing.map(([id, amount]) => (
            <Row key={id} label={names.get(id)}>
              {heat(amount)}
            </Row>
          ))}
        </Rows>
      </Section>
    </>
  );
}
