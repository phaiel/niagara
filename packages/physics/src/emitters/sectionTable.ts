// EDR in ft² per section, by columns or tubes across and height in inches: Columbia Heating Products' Cast Iron
// Radiator Heating Capacity Guide, after the I=B=R tables.

type Table = Record<number, Record<number, number>>;

export const EDR_PER_SECTION: Record<'column' | 'tube', Table> = {
  column: {
    1: { 20: 1.5, 23: 1.67, 26: 2, 32: 2.5, 38: 3 },
    2: { 20: 2, 23: 2.33, 26: 2.67, 32: 3.33, 38: 4, 45: 5 },
    3: { 18: 2.25, 22: 3, 26: 3.75, 32: 4.5, 38: 5, 45: 6 },
    4: { 18: 3, 22: 4, 26: 5, 32: 6.5, 38: 8, 45: 10 },
    5: { 13: 3, 16: 3.75, 18: 4.5, 20: 5, 23: 6.3, 26: 7, 32: 8.5, 38: 10 },
  },
  tube: {
    3: { 20: 1.72, 23: 2, 26: 2.33, 30: 3, 36: 3.5, 38: 3.5 },
    4: { 20: 2.25, 23: 2.5, 26: 2.75, 32: 3.5, 36: 4.25, 38: 4.25 },
    5: { 20: 2.67, 23: 3, 26: 3.5, 30: 4.33, 32: 4.33, 36: 5, 38: 6 },
    6: { 20: 3, 23: 3.5, 26: 4, 32: 5 },
    7: { 13: 2.6, 16: 3.5, 20: 4.2, 26: 4.75 },
  },
};
