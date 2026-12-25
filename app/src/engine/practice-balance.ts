import { MOVED, type Balance, type Num, type Player, type Round, type Thing } from '../shared/balance';
import { valuesFor, type Rounds } from './balance';

const n = (key: string, name: string, value: number, min: number, max: number, step: number, more: Partial<Num> = {}): Num => ({ key, name, value, min, max, step, under: 'Boat', file: 'feel', ...more });
/** A made-up game to try the page with: a boat brings lanterns home before the storm. */
const NUMS: Num[] = [
  n('storm', 'Time until the storm', 75, 30, 240, 5, { under: 'Rules', unit: 's', file: 'balance' }),
  n('lanterns', 'Lanterns to bring home', 5, 1, 9, 1, { under: 'Rules', file: 'balance' }),
  n('rock_breaks', 'Breaks', 1, 0, 5, 1, { under: 'Dangers', row: 'Rock', unit: 'planks', file: 'balance' }), n('rock_many', 'How many', 42, 0, 90, 1, { under: 'Dangers', row: 'Rock', file: 'balance' }),
  n('crow_breaks', 'Breaks', 2, 0, 5, 1, { under: 'Dangers', row: 'Storm crow', unit: 'planks', file: 'balance' }), n('crow_many', 'How many', 3, 0, 20, 1, { under: 'Dangers', row: 'Storm crow', file: 'balance' }),
  n('speed', 'Top speed', 15, 5, 35, 1), n('turn', 'Steering', 1.5, 0.4, 4, 0.1),
];
const PLAYERS: Player[] = [{ key: 'new', name: 'New player' }, { key: 'careful', name: 'Careful player' }, { key: 'bold', name: 'Bold player' }, { key: 'practised', name: 'Practised player' }];
/** How well each one sails, and how fast. */
const SKILL: Record<string, [sinks: number, seconds: number]> = { new: [0.27, 62], careful: [0.12, 60], bold: [0.4, 35], practised: [0.01, 33] };
/** The same chance each time, so practice always looks the same. */
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const THINGS: Thing[] = (() => {
  const d = dice(7), all: Thing[] = [{ x: 0, y: 0, r: 9, name: 'Home' }];
  while (all.length < 40) { const way = d() * 6.283, far = 24 + d() * 64; all.push({ x: Math.cos(way) * far, y: Math.sin(way) * far, r: 1.6 + d() * 1.8, name: 'Rock' }); }
  return all;
})();

export function practiceRounds(): Rounds {
  const of = new Map<string, Num[]>();
  const now = (project: string): Balance => { const nums = of.get(project) ?? NUMS; return { game: '', nums, ready: true, mark: JSON.stringify(nums.map((x) => x.value)) }; };
  return {
    async read(project) { return now(project); },
    async keep(project, values, mark) {
      const b = now(project), v = valuesFor(b.nums, values);
      if (b.mark !== mark) throw Error(MOVED);
      of.set(project, b.nums.map((x) => ({ ...x, value: v[x.key] ?? x.value })));
      return now(project);
    },
    async who() { return { players: PLAYERS, things: THINGS }; },
    async play(folder, players, job, onRound, stop) {
      const d = dice(1), is = Object.fromEntries(now(folder).nums.map((x) => [x.key, x.value]));
      for (let i = 0; i < job.times; i++) {
        for (const p of players) for (const at of job.vary?.at ?? [0]) {
          const v = { ...is, ...job.values, ...(job.vary ? { [job.vary.key]: at } : {}) }, [sinks, long] = SKILL[p.key]!;
          const harm = sinks * (v.rock_breaks! * v.rock_many! / 42 * 0.7 + v.crow_breaks! * v.crow_many! / 6 * 0.3) * (v.speed! / 15), needs = long * (0.8 + d() * 0.4) * (0.4 + v.lanterns! * 0.12) * (15 / v.speed!) ** 0.5;
          const sunk = d() < Math.min(0.98, harm), end = sunk ? 'sunk' : needs > v.storm! ? 'storm' : 'won', rock = THINGS[1 + Math.floor(d() ** 2 * 39)]!;
          onRound({ by: p.key, end, seconds: Math.round((sunk ? needs * d() : Math.min(needs, v.storm!)) * 10) / 10, at: end === 'won' ? [0, 9] : [rock.x + (d() - 0.5) * 5, rock.y + (d() - 0.5) * 5], had: { lanterns: end === 'won' ? v.lanterns! : Math.floor(d() * v.lanterns!), planks: end === 'sunk' ? 0 : 1 + Math.floor(d() * 4) }, values: { ...job.values, ...(job.vary ? { [job.vary.key]: at } : {}) } } satisfies Round);
        }
        await new Promise((r) => setTimeout(r, 8));
        if (stop.aborted) return;
      }
    },
  };
}
