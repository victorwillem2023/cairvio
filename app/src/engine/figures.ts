import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { BoardCard, BoardFigure, BoardLane, ChangeFigure, Lane, Mark, Moved, TroubleFigure } from '../shared/figures';
import type { ChatBlock, ChatCard } from '../shared/types';

// What a tool of the kit leaves for the window instead of a drawing in text (payload/workflow/tools/lib/inwindow.mjs). The agent never
// copies it, so it costs no words and says what the tool found. A project can hold an older kit, so whatever doesn't fit is left out.

/** The tools find the folder of the session under this name. */
export const SHOW = 'CAIRVIO_SHOW';
const LARGE = 400_000, SHOWN = 24, FILES = 40, PARTS = 200, MOST = 12;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const raw = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
const line = (v: unknown, most = 160) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most) : '');
/** Words to read whole: a cut shows. */
const words = (v: unknown, most: number) => { const all = line(v, 5000); return all.length > most ? `${all.slice(0, most - 1)}…` : all; };
const amount = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const LANES: Lane[] = ['doing', 'start', 'waits', 'later'];

export function toBoard(v: unknown): BoardFigure | null {
  const r = raw(v), cards = raw(r.cards), frees = new Map<string, number>();
  for (const l of list(r.links)) { const to = line(raw(l).to); if (to) frees.set(to, (frees.get(to) ?? 0) + 1); }
  // a reason names the other card, because its number says nothing
  const named = (says: string) => says.replace(/(?<![\w#])#(\d+)/g, (tag, no: string) => { const other = line(raw(cards[no]).title); return other ? `“${other}”` : tag; });
  const card = (id: string): BoardCard | null => {
    const c = raw(cards[id]), title = line(c.title), size = line(c.size, 20), type = line(c.type, 30), why = named(line(c.why, 240)), n = amount(c.frees) ?? frees.get(id);
    return title ? { id, title, ...(size ? { size } : {}), ...(type ? { type } : {}), ...(c.goal === true ? { goal: true as const } : {}), ...(why ? { why } : {}), ...(n ? { frees: n } : {}) } : null;
  };
  const lanes = list(r.columns).slice(0, LANES.length).map((x, i): BoardLane => {
    const c = raw(x), groups = list(c.groups).map((g) => {
      const command = line(raw(g).command, 200);
      return { ...(/^\/work [\w.# -]+$/.test(command) ? { command } : {}), cards: list(raw(g).cards).slice(0, SHOWN).map((id) => card(line(id))).filter((k) => k !== null) };
    }).filter((g) => g.cards.length);
    const there = list(c.groups).reduce<number>((n, g) => n + list(raw(g).cards).length, 0);
    return { lane: LANES[i]!, n: Math.max(there, typeof c.n === 'number' && Number.isFinite(c.n) ? c.n : 0), sub: line(c.sub), groups };
  });
  const goal = line(r.goal);
  return lanes.length === LANES.length && lanes.some((l) => l.groups.length) ? { ...(goal ? { goal } : {}), lanes, together: list(r.offers).slice(0, MOST).map((o) => named(words(o, 300))).filter(Boolean) } : null;
}

const MARKS: Mark[] = ['changed', 'new', 'removed'];
export function toChange(v: unknown): ChangeFigure | null {
  const r = raw(v), verdict = raw(r.verdict), says = line(verdict.text, 240), word = line(verdict.word, 20), headline = line(r.headline);
  const every = list(r.parts).map((x) => {
    const p = raw(x), files = list(p.files).map((f) => ({ title: line(raw(f).title, 120), mark: MARKS.find((m) => m === raw(f).st), ...(raw(f).unplanned === true ? { unplanned: true as const } : {}) })).filter((f): f is { title: string; mark: Mark; unplanned?: true } => Boolean(f.title && f.mark));
    return { name: line(p.name, 60), n: files.length, files: files.slice(0, FILES) };
  }).filter((p) => p.name && p.n), parts = every.slice(0, PARTS);
  const still = list(r.untouched).map((p) => line(p, 60)).filter(Boolean);
  const way = list(r.line).slice(0, 12).map((x) => { const s = raw(x), does = line(s.sub, 80); return { name: line(s.title, 60), ...(does ? { does } : {}), ...(s.st === 'changed' ? { changes: true as const } : {}) }; }).filter((s) => s.name);
  const looks = list(r.looks).slice(0, 200).map((x) => ({ what: line(raw(x).pill, 40), says: words(raw(x).text, 900) })).filter((l) => l.says);
  const moved = list(r.moved).slice(0, 6).map((x): Moved => {
    const m = raw(x), was = line(m.was, 80), now = line(m.now, 80), why = line(m.why, 240), from = amount(m.from), to = amount(m.to);
    return { title: line(m.title, 200), lines: list(m.lines).slice(0, 12).map((l) => line(l, 240)).filter(Boolean), ...(was ? { was } : {}), ...(now ? { now } : {}), ...(from !== null && to !== null ? { from, to } : {}), ...(m.same === true ? { same: true as const } : {}), ...(why ? { why } : {}) };
  }).filter((m) => m.title && (m.now || m.lines.length));
  const told = list(r.words).slice(0, PARTS).map((x) => ({ title: line(raw(x).title, 120), before: words(raw(x).before, 400), now: words(raw(x).now, 400), ...(raw(x).unplanned === true ? { unplanned: true as const } : {}) })).filter((w) => w.title && (w.now || w.before));
  const about = list(r.about).slice(0, 4).map((a) => line(a, 200)).filter(Boolean), of = line(r.topic, 80);
  // a change of only words or tests touches no part, and still has something to tell
  if (!parts.length && !(r.built === true && (headline || told.length || moved.length || looks.length))) return null;
  return { ...(r.built === true ? { built: true as const } : {}), ...(of ? { of } : {}), n: every.length, moved, words: told, about, ...(headline ? { headline } : {}), ...(says ? (word === 'Fits' ? { fits: says } : { watch: says }) : {}), way: way.length > 1 ? way : [], parts, still: still.slice(0, 200), quiet: still.length, looks };
}

export function toTrouble(v: unknown): TroubleFigure | null {
  const r = raw(v), still = list(r.quiet).map((p) => line(p, 60)).filter(Boolean);
  const of = line(raw(r.card).number, 40), title = line(raw(r.card).title);
  const parts = list(r.parts).slice(0, 40).map((x) => {
    const p = raw(x);
    return { name: line(p.name, 60), of: amount(p.of) ?? 0,
      files: list(p.files).slice(0, 8).map((f) => ({ title: line(raw(f).title, 120), changes: amount(raw(f).changes) ?? 0, repairs: amount(raw(f).repairs) ?? 0 })).filter((f) => f.title && f.changes),
      last: list(p.last).slice(0, 6).map((l) => ({ at: line(raw(l).at, 10), says: line(raw(l).says), ...(raw(l).repair === true ? { repair: true as const } : {}) })).filter((l) => l.says) };
  }).filter((p) => p.name);
  return parts.length ? { ...(of ? { of } : {}), ...(title ? { card: title } : {}), why: list(r.why).slice(0, 6).map((w) => line(w, 300)).filter(Boolean), parts, still: still.slice(0, 200), quiet: still.length } : null;
}

const card = (title: string, block: ChatBlock): ChatCard => ({ id: createHash('sha256').update(JSON.stringify(block)).digest('hex').slice(0, 12), title, blocks: [block], button: 'shown', fresh: true });
const LEFT = /^figure-(board|change|trouble)(?:-[\w.-]*)?\.json$/, MOST_LEFT = 24;
const leftIn = (folder: string) => { try { return readdirSync(folder).filter((f) => LEFT.test(f)).sort(); } catch { return []; } };
/** Takes what the tools left in the folder of a session, so each comes by once. */
export function takeFigures(folder: string): ChatCard[] {
  const files = leftIn(folder);
  const take = <T>(kind: string, read: (v: unknown) => T | null): T[] => files.filter((f) => LEFT.exec(f)![1] === kind).slice(0, MOST_LEFT).flatMap((f) => {
    const file = join(folder, f);
    try {
      const at = lstatSync(file, { throwIfNoEntry: false });
      if (!at?.isFile()) return [];
      const text = at.size <= LARGE ? readFileSync(file, 'utf8') : '';
      rmSync(file, { force: true });
      const got = text ? read(JSON.parse(text)) : null;
      return got ? [got] : [];
    } catch { return []; }
  });
  const change = take('change', toChange), board = take('board', toBoard), trouble = take('trouble', toTrouble);
  return [
    ...trouble.map((t) => card(t.card ? `“${t.card}” lands where your code keeps changing` : 'This lands where your code keeps changing', { is: 'trouble', trouble: t })),
    // with more than one, the head says which it is
    ...change.map((c) => card(`What ${c.built ? 'changed' : 'changes'} in your app${change.length > 1 && (c.headline || c.of) ? `: ${c.headline || c.of}` : ''}`, { is: 'change', change: c })),
    ...board.map((b) => card('Your board now', { is: 'board', board: b })),
  ];
}
/** What a turn left that never came to its end is from before, so it isn't shown under a later answer. */
export function dropFigures(folder: string) { for (const f of leftIn(folder)) try { rmSync(join(folder, f), { force: true }); } catch { /* the next turn takes it */ } }
/** The board moves on, so its figure is only true until the person goes on. The others stay until the work is committed. */
export const stillShown = (c: ChatCard) => c.button !== 'shown' || !c.blocks.some((b) => b.is === 'board');
/** A new card takes the place of one about the same thing, such as a plan that is built meanwhile. */
export function replaces(now: ChatCard, old: ChatCard): boolean {
  if (now.button !== old.button) return false;
  const a = now.blocks[0], b = old.blocks[0];
  if (now.button !== 'shown' || !a || !b) return now.title === old.title || old.button === 'chosen';
  if (a.is === 'board') return b.is === 'board';
  if (a.is === 'change') return b.is === 'change' && a.change.of === b.change.of;
  if (a.is === 'trouble') return b.is === 'trouble' && a.trouble.of === b.trouble.of;
  return now.title === old.title;
}
