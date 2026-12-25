// What a game is filled with: items, enemies, quests, shops. A script reads it from the game's own data files each time, with what names what,
// so the systems can stand beside each other. Nothing here is written down by Cairvio, and no agent is asked.
import { NOWHERE, type World } from './world';

/** How one thing names another. `names`: the file doesn't say what for. */
export const TIES = ['gives', 'sells', 'needs', 'names'] as const;
export type TieHow = (typeof TIES)[number];
/** Things of one sort that stand together in the files. `path`: the folder or file they are in. */
export interface Shelf { name: string; path: string; many: number }
export interface Thing {
  id: number; shelf: number; /** How other files name it. */ key: string; name: string; file: string;
  /** Its own numbers, as the file calls them. */
  nums: [name: string, value: number][];
  /** What it costs, when its file says so. */
  price?: number;
  /** The code or a level names it too. Left out for a bare number: that stands everywhere. */
  elsewhere?: boolean;
  /** Another data file, or another line of its own, has its name too. */
  said?: true;
  /** A picture of the game that is made for it. */
  picture?: string;
}
export interface Tie { from: number; to: number; how: TieHow; /** What the file calls it. */ field: string; many?: number; price?: number; /** From 0 to 1, or in hundreds: as the file has it. */ chance?: number; /** How strong it is there. */ level?: number }
/** A name in a file that nothing has. `like`: where the others of that sort stand. */
export interface Gone { from: number; field: string; value: string; like: number }
export interface Content { shelves: Shelf[]; things: Thing[]; ties: Tie[]; gone: Gone[]; /** What couldn't be read, in words. */ odd: string[]; /** Where they stand. */ world: World; /** What it was read from. */ mark: string }
export const NOTHING: Content = { shelves: [], things: [], ties: [], gone: [], odd: [], world: NOWHERE, mark: '' };

/** The ties of each thing, looked up once. */
export interface Tied { out: Tie[][]; in: Tie[][] }
export function tiedOf(c: Content): Tied {
  const out: Tie[][] = c.things.map(() => []), into: Tie[][] = c.things.map(() => []);
  for (const t of c.ties) { out[t.from]!.push(t); into[t.to]!.push(t); }
  return { out, in: into };
}
/** How many ties run between every two shelves. The lowest number stands first. */
export function between(c: Content): Map<string, number> {
  const n = new Map<string, number>();
  for (const t of c.ties) { const [a, b] = [c.things[t.from]!.shelf, c.things[t.to]!.shelf].sort((x, y) => x - y); if (a !== b) n.set(`${a} ${b}`, (n.get(`${a} ${b}`) ?? 0) + 1); }
  return n;
}
/** The shelves that meet others, those with most ties first. The rest stands alone: music, or pictures. */
export function meeting(c: Content): { meet: number[]; alone: number[] } {
  const n = c.shelves.map(() => 0);
  for (const [k, many] of between(c)) for (const s of k.split(' ')) n[Number(s)]! += many;
  // what is given, sold and needed is what somebody plays with; what only names something is often how it is built
  for (const t of c.ties) if (t.how !== 'names') for (const id of [t.from, t.to]) n[c.things[id]!.shelf]! += 1e5;
  const all = c.shelves.map((_, i) => i);
  return { meet: all.filter((i) => n[i]).sort((a, b) => n[b]! - n[a]!), alone: all.filter((i) => !n[i]) };
}

/** Names it the same when the files are read again, and the numbers inside have moved. */
export const markOf = (t: Pick<Thing, 'file' | 'key'>) => `${t.file}\n${t.key}`;
/** What two things do, said about the one that stands in the list. `out`: that one names the other. */
export function tieWords(t: Tie, out: boolean): string {
  const many = t.many !== undefined && t.many !== 1 ? ` ${t.many}` : '', price = t.price !== undefined ? ` for ${t.price}` : '';
  if (t.how === 'names') { const field = t.field.split(', ').at(-1)!; return out ? `names it under “${field}”` : `is its “${field}”`; }
  return out ? { gives: `gives${many || ' it'}`, sells: `sells it${price}`, needs: `needs${many || ' it'}` }[t.how] : { gives: `comes from it${many && `,${many} at a time`}`, sells: `is sold there${price}`, needs: `is needed for it${many && `,${many} of them`}` }[t.how];
}

/** Why a thing stands on top of its shelf when another one is picked. `by`: the thing between the two, when they don't name each other. */
export interface Near { says: string; by?: number }
/** All that is tied to one thing, and behind that what is tied to those, but only on shelves that hold nothing nearer. */
export function nearOf(c: Content, tied: Tied, id: number): Map<number, Near> {
  const near = new Map<number, Near>(), step = (at: number, by?: number) => {
    for (const [l, out] of [[tied.in[at]!, true], [tied.out[at]!, false]] as const) for (const t of l) { const to = out ? t.from : t.to; if (to !== id && !near.has(to)) near.set(to, { says: tieWords(t, out), ...(by !== undefined ? { by } : {}) }); }
  };
  step(id);
  const first = [...near.keys()], full = new Set([id, ...first].map((x) => c.things[x]!.shelf));
  for (const x of first) step(x, x);
  for (const [x, n] of near) if (n.by !== undefined && full.has(c.things[x]!.shelf)) near.delete(x);
  return near;
}

export type FindKind = 'gone' | 'never' | 'circle' | 'profit' | 'prices' | 'loose';
/** Something a script counted that a person may want to look at. It never says that it is wrong. `print`: what it depends on, so "It's meant so" holds until that changes. */
export interface Find { id: string; print: string; kind: FindKind; /** The things it is about; the first one is shown when it is pressed. */ of: number[]; title: string; why: string }
/** Less than this share of a shelf named by others, and not being named is normal there. */
const NAMED = 0.5;
/** Prices this far apart are worth a look. A guess. */
const APART = 2;
export const list = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)!}` : l[0] ?? '');
/** Three by name, and how many more. */
export const few = (l: string[]) => (l.length > 4 ? `${l.slice(0, 3).join(', ')} and ${l.length - 3} more` : list(l));

export function findsOf(c: Content, tied: Tied = tiedOf(c)): Find[] {
  const all = countedIn(c, tied);
  return all.map((f): Find => { const key = f.kind === 'loose' ? c.shelves[c.things[f.of[0]!]!.shelf]!.path : f.kind === 'prices' ? '' : c.things[f.of[0]!]!.key; return { ...f, id: `${f.kind} ${key} ${f.kind === 'gone' ? f.title : ''}`.trim().slice(0, 110), print: `${f.of.length} ${f.title}`.slice(0, 200) }; });
}
function countedIn(c: Content, tied: Tied): Omit<Find, 'id' | 'print'>[] {
  const out: Omit<Find, 'id' | 'print'>[] = [], apart: { id: number; says: string }[] = [], name = (id: number) => c.things[id]!.name, shelf = (i: number) => c.shelves[i]!.name;
  for (const g of c.gone) out.push({ kind: 'gone', of: [g.from], title: `${name(g.from)} names “${g.value}”, and nothing has that name`, why: `The other names there stand in ${shelf(g.like)}. It stands under “${g.field}”.` });
  const gets = (id: number) => tied.in[id]!.some((t) => t.how === 'gives' || t.how === 'sells');
  // only where the files do say how somebody gets things of that sort
  const got = new Set(c.things.filter((t) => gets(t.id)).map((t) => t.shelf));
  for (const t of c.things) {
    const by = tied.in[t.id]!.filter((x) => x.how === 'needs' && x.from !== t.id);
    if (by.length && got.has(t.shelf) && !gets(t.id) && t.elsewhere === false) out.push({ kind: 'never', of: [t.id, ...by.map((x) => x.from)], title: `${t.name} is needed, and nothing gives it`, why: `${few([...new Set(by.map((x) => name(x.from)))])} ${by.length > 1 ? 'need' : 'needs'} it. No file gives or sells it, and the code doesn’t name it.` });
  }
  for (const round of circles(c, tied)) out.push({ kind: 'circle', of: round, title: `${list(round.map(name))} wait for each other`, why: 'Each of them needs another one first, so nobody can begin.' });
  for (const t of c.things) {
    const its = tied.out[t.id]!, worth = (how: TieHow) => { const l = its.filter((x) => x.how === how); return l.length && l.every((x) => c.things[x.to]!.price !== undefined) ? l.reduce((n, x) => n + c.things[x.to]!.price! * (x.many ?? 1), 0) : null; };
    const costs = worth('needs'), gives = worth('gives');
    if (costs !== null && gives !== null && gives > costs) out.push({ kind: 'profit', of: [t.id], title: `${t.name} takes ${costs} and gives ${gives}`, why: 'Counted with the prices in your files. When somebody can do this again and again, money stops meaning anything.' });
    const prices = [...new Set([...(t.price ? [t.price] : []), ...tied.in[t.id]!.flatMap((x) => (x.how === 'sells' && x.price) || [])])].sort((a, b) => a - b);
    if (prices.length > 1 && prices.at(-1)! >= prices[0]! * APART) apart.push({ id: t.id, says: `${t.name}: ${list(prices.map(String))}` });
  }
  if (apart.length) out.push({ kind: 'prices', of: apart.map((x) => x.id), title: apart.length > 1 ? `${apart.length} things have prices far apart` : `${name(apart[0]!.id)} has prices far apart`, why: `${few(apart.map((x) => x.says))}. If somebody can reach both, buying low and selling high is free money.` });
  const { meet } = meeting(c);
  c.shelves.forEach((s, i) => {
    if (!meet.includes(i)) return;
    const all = c.things.filter((t) => t.shelf === i), loose = all.filter((t) => t.elsewhere === false && !t.said && !tied.in[t.id]!.some((x) => x.from !== t.id));
    if (loose.length && loose.length <= all.length * (1 - NAMED)) out.push({ kind: 'loose', of: loose.map((t) => t.id), title: `${loose.length} of ${all.length} in ${s.name} ${loose.length === 1 ? 'is' : 'are'} named nowhere else`, why: `${few(loose.map((t) => t.name))}. Unless your code makes their names out of pieces, nobody meets them in the game.` });
  });
  return out;
}
/** Things of one shelf that need each other in a round. Each round comes once. */
function circles(c: Content, tied: Tied): number[][] {
  const found: number[][] = [], state = new Uint8Array(c.things.length);
  for (const { id: start } of c.things) {
    if (state[start]) continue;
    const way: { id: number; next: number[] }[] = [], open = (id: number) => { state[id] = 1; way.push({ id, next: tied.out[id]!.filter((t) => t.how === 'needs' && c.things[t.to]!.shelf === c.things[id]!.shelf).map((t) => t.to) }); };
    open(start);
    while (way.length) {
      const at = way.at(-1)!, to = at.next.pop();
      if (to === undefined) { state[at.id] = 2; way.pop(); } else if (!state[to]) open(to); else if (state[to] === 1 && to !== at.id) found.push(way.slice(way.findIndex((w) => w.id === to)).map((w) => w.id));
    }
  }
  return found;
}
