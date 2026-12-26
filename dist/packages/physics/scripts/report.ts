import { sum } from '@niagara/basics';
// The coldest day, area by area: npm run report
import { houses } from '@niagara/house';
import { calibratedModel, coldestDay } from '../src/index.ts';

const NAME_WIDTH = 26;
const line = (name: string, value: string | number) =>
  console.log(`  ${name.padEnd(NAME_WIDTH)}${value}`);

for (const model of houses().map((house) => calibratedModel(house))) {
  const { heat, temperatures } = coldestDay(model);
  const { house } = model;
  console.log(`\n${house.name}: ${house.site.designOutdoorF} °F outside, Btu/h`);
  for (const area of house.areas) {
    const btuh = heat.get(area.id);
    const settled = `${temperatures.get(area.id)?.toFixed(1)} °F`;
    line(area.name, btuh === undefined ? settled : Math.round(btuh));
  }
  const total = sum(heat.values());
  line('Total', Math.round(total));
}
