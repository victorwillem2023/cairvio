import type { Example } from '../shared/types';
import { fromPlan, type Caser } from './behave';

/** The practice project counts its loops here. The change gives a city five, and quietly calls a loop of exactly 25 km long. */
const LOOPS = (most: string, long: string) => `const MOST = 3;${most ? '\nconst MOST_IN_CITY = 5;' : ''}\n\nexport const shown = (place: { city: boolean }, loops: number): number => Math.min(loops, ${most}MOST);\n\nexport const lengthOf = (km: number): string => (km ${long} 25 ? 'Long' : 'Short');\n\nexport const home = (): string => process.env.HOME_PLACE ?? 'Bruges';\n`;
export const LOOPS_FILE = 'src/routes/loops.ts';
export const LOOPS_WAS = LOOPS('', '>'), LOOPS_NOW = LOOPS('place.city ? MOST_IN_CITY : ', '>=');
/** After the person had the 25 km put back. */
export const LOOPS_PUT_BACK = LOOPS('place.city ? MOST_IN_CITY : ', '>');

/** The practice examples are really run, like those of a real project. */
export const practiceCaser = (pace = 900): Caser => async ({ promises = [] }, agreed) => {
  await new Promise((r) => setTimeout(r, pace));
  const promise = (say: string) => { const p = promises.find((x) => x.say === say); return p ? { promise: p.id } : {}; };
  const gives = (value: number, quote: string) => (fromPlan(value, quote, agreed) ? { expect: { value, agreed: quote } } : {});
  const shown = (city: boolean, loops: number) => ({ topic: '', file: LOOPS_FILE, fn: 'shown', args: JSON.stringify([{ city }, loops]), of: 'routes' });
  const length = (km: number) => ({ topic: '', file: LOOPS_FILE, fn: 'lengthOf', args: `[${km}]` });
  return [
    { input: 'Bruges, with 12 loops', ...shown(true, 12), ...promise('A city shows five routes'), ...gives(5, 'five in a city') },
    { input: 'A village, with 12 loops', ...shown(false, 12), ...promise('Outside a city you still get three'), ...gives(3, 'keep three everywhere else') },
    { input: 'A loop of 24.9 km', ...length(24.9), limit: 'under', same: true },
    { input: 'A loop of exactly 25 km', ...length(25), limit: 'on', same: true },
    { input: 'A loop of 25.1 km', ...length(25.1), limit: 'over', same: true },
    { input: 'The place it opens with', topic: '', file: LOOPS_FILE, fn: 'home', args: '[]', same: true },
  ] satisfies Example[];
};
