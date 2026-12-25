import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { BoardCard, BoardFigure, BoardLane, ChangeFigure, Lane, Mark } from '../shared/figures';
import type { ChatBlock, ChatCard } from '../shared/types';

// What a tool of the kit leaves for the window instead of a drawing in text (payload/workflow/tools/lib/inwindow.mjs). The agent never
// copies it, so it costs no words and says what the tool found. A project can hold an older kit, so whatever doesn't fit is left out.

/** The tools find the folder of the session under this name. */
export const SHOW = 'CAIRVIO_SHOW';
const LARGE = 400_000, SHOWN = 24, FILES = 40, PARTS = 40;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const raw = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
const line = (v: unknown, most = 160) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most) : '');
const LANES: Lane[] = ['doing', 'start', 'waits', 'later'];

export function toBoard(v: unknown): BoardFigure | null {
  const r = raw(v), cards = raw(r.cards), frees = new Map<string, number>();
  for (const l of list(r.links)) { const to = line(raw(l).to); if (to) frees.set(to, (frees.get(to) ?? 0) + 1); }
  // a reason names the other card, because its number says nothing
  const card = (id: string): BoardCard | null => {
    const c = raw(cards[id]), title = line(c.title), size = line(c.size, 20), type = line(c.type, 30), why = line(c.why, 240).replace(/(?<![\w#])#(\d+)/g, (tag, no: string) => { const other = line(raw(cards[no]).title); return other ? `“${other}”` : tag; }), n = frees.get(id);
    return title ? { id, title, ...(size ? { size } : {}), ...(type ? { type } : {}), ...(c.goal === true ? { goal: true as const } : {}), ...(why ? { why } : {}), ...(n ? { frees: n } : {}) } : null;
  };
  const lanes = list(r.columns).slice(0, LANES.length).map((x, i): BoardLane => {
    const c = raw(x), groups = list(c.groups).map((g) => {
      const command = line(raw(g).command, 200);
      return { ...(/^\/work [\w.# -]+$/.test(command) ? { command } : {}), cards: list(raw(g).cards).slice(0, SHOWN).map((id) => card(line(id))).filter((k) => k !== null) };
    }).filter((g) => g.cards.length);
    const there = groups.reduce((n, g) => n + g.cards.length, 0);
    return { lane: LANES[i]!, n: Math.max(there, typeof c.n === 'number' && Number.isFinite(c.n) ? c.n : 0), sub: line(c.sub), groups };
  });
  const goal = line(r.goal);
  return lanes.length === LANES.length && lanes.some((l) => l.groups.length) ? { ...(goal ? { goal } : {}), lanes } : null;
}

const MARKS: Mark[] = ['changed', 'new', 'removed'];
export function toChange(v: unknown): ChangeFigure | null {
  const r = raw(v), verdict = raw(r.verdict), says = line(verdict.text, 240), word = line(verdict.word, 20), headline = line(r.headline);
  const parts = list(r.parts).slice(0, PARTS).map((x) => {
    const p = raw(x), files = list(p.files).map((f) => ({ title: line(raw(f).title, 120), mark: MARKS.find((m) => m === raw(f).st) })).filter((f): f is { title: string; mark: Mark } => Boolean(f.title && f.mark));
    return { name: line(p.name, 60), n: files.length, files: files.slice(0, FILES) };
  }).filter((p) => p.name && p.n);
  if (!parts.length) return null;
  const still = list(r.untouched).map((p) => line(p, 60)).filter(Boolean);
  const way = list(r.line).slice(0, 12).map((x) => { const s = raw(x), does = line(s.sub, 80); return { name: line(s.title, 60), ...(does ? { does } : {}), ...(s.st === 'changed' ? { changes: true as const } : {}) }; }).filter((s) => s.name);
  const looks = list(r.looks).slice(0, 12).map((x) => ({ what: line(raw(x).pill, 40), says: line(raw(x).text, 240) })).filter((l) => l.says);
  return { ...(headline ? { headline } : {}), ...(says ? (word === 'Fits' ? { fits: says } : { watch: says }) : {}), way: way.length > 1 ? way : [], parts, still: still.slice(0, 200), quiet: still.length, looks };
}

const card = (title: string, block: ChatBlock): ChatCard => ({ id: createHash('sha256').update(JSON.stringify(block)).digest('hex').slice(0, 12), title, blocks: [block], button: 'shown', fresh: true });
/** Takes what the tools left in the folder of a session, so each comes by once. */
export function takeFigures(folder: string): ChatCard[] {
  const take = <T>(kind: string, read: (v: unknown) => T | null): T | null => {
    const file = join(folder, `figure-${kind}.json`);
    try {
      const at = lstatSync(file, { throwIfNoEntry: false });
      if (!at?.isFile()) return null;
      const text = at.size <= LARGE ? readFileSync(file, 'utf8') : '';
      rmSync(file, { force: true });
      return text ? read(JSON.parse(text)) : null;
    } catch { return null; }
  };
  const change = take('change', toChange), board = take('board', toBoard);
  return [...(change ? [card('What changes in your app', { is: 'change', change })] : []), ...(board ? [card('Your board now', { is: 'board', board })] : [])];
}
/** The board moves on, so its figure is only true until the person goes on. The one of a plan stays until the work is committed. */
export const stillShown = (c: ChatCard) => c.button !== 'shown' || c.blocks.some((b) => b.is === 'change');
