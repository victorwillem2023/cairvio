import { randomUUID } from 'node:crypto';
import { copyFileSync } from 'node:fs';
import { markOf as lineOf } from '../engine/ink';
import { isHue, partsIn } from '../shared/colours';
import type { MapHelpers } from '../engine/mapink';
import { readPieces } from '../engine/rounds';
import { isPhoto } from '../engine/storm';
import { readKept, saveFile } from '../engine/save';
import { MOST_ASKED, MOST_INK, MOST_WORDS, type Busy, type Called, type InkChange, type MapInk, type MapMark, type NewMark, type Suggested, type Word } from '../shared/mapink';
import { here, isHelper, type Helper, type Team } from '../shared/roles';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, most: number) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
const texts = (v: unknown, most: number) => (Array.isArray(v) ? v : []).flatMap((x) => text(x, 80) || []).slice(0, most);

const wordOf = (v: unknown): Word[] => { if (!isObject(v)) return []; const said = text(v.text, MOST_WORDS), ask = texts(v.ask, 4); return said && (v.by === 'you' || isHelper(v.by)) ? [{ by: v.by, text: said, ...(ask.length ? { ask } : {}) }] : []; };
const offerOf = (v: unknown): Suggested | null => (isObject(v) && isHelper(v.by) && text(v.name, 80) ? { by: v.by, kind: text(v.kind, 60), name: text(v.name, 80), is: text(v.is, 300), uses: texts(v.uses, 20) } : null);
/** Only what has the right shape comes through, so a damaged file or window never breaks the map. */
function markOf(v: unknown): MapMark | null {
  if (!isObject(v)) return null;
  const at = Array.isArray(v.at) && v.at.length === 2 && v.at.every((n) => typeof n === 'number' && Math.abs(n) < 1e6) ? [Math.round(v.at[0] as number), Math.round(v.at[1] as number)] as [number, number] : null;
  if (!at) return null;
  const line = lineOf({ line: v.line })?.line, offer = offerOf(v.offer), made = text(v.made, 60), name = text(v.name, 60), of = text(v.of, 60), parts = partsIn(v.parts, (line?.length ?? 0) / 2);
  return { id: text(v.id, 60) || randomUUID(), ...(isHelper(v.by) ? { by: v.by } : {}), on: texts(v.on, 60), layer: text(v.layer, 60), at, near: texts(v.near, 4), ...(line ? { line } : {}), ...(name ? { name } : {}), ...(isHue(v.hue) ? { hue: v.hue } : {}), ...(parts.length ? { parts } : {}), ...(v.ring === true ? { ring: true as const } : {}), ...(v.whole === true ? { whole: true as const } : {}), said: (Array.isArray(v.said) ? v.said : []).flatMap(wordOf).slice(-40), ...(offer ? { offer } : {}), no: texts(v.no, 20), ...(made ? { made } : {}), ...(of ? { of } : {}) };
}

/** What was marked on the map of each project. It is Cairvio's own: nothing of it stands in the project until a part is kept. */
class InkShelf {
  constructor(private readonly file: string) {}
  private all(): Loose {
    const kept = readKept(this.file);
    if (kept === null) return {};
    try { const all: unknown = JSON.parse(kept); if (isObject(all)) return all; } catch { /* the next save would write over it */ }
    copyFileSync(this.file, `${this.file}.broken`);
    return {};
  }
  of(project: string): MapMark[] { const all = this.all(); return (Object.hasOwn(all, project) && Array.isArray(all[project]) ? all[project] as unknown[] : []).flatMap((m) => markOf(m) ?? []); }
  save(project: string, marks: MapMark[]) { saveFile(this.file, JSON.stringify({ ...this.all(), [project]: marks })); }
  forget(project: string) { const { [project]: gone, ...all } = this.all(); if (gone !== undefined) saveFile(this.file, JSON.stringify(all)); }
}

/** Somebody who was called, and the drawing they get to see. */
interface Turn { id: string; by: Helper; seen: unknown }
interface Now { /** Who still has to come, the first one first. */ turns: Turn[]; running: number; busy: Record<string, Busy>; failed: Record<string, string>; looking: boolean; stop: AbortController }
interface Needs { file: string; known: (project: string) => string; kinds: (project: string) => Promise<{ game: boolean; kinds: [string, string][] }>; helpers: MapHelpers; /** Who can be called here. */ team: (project: string) => Team; /** A drawing was changed on the map. */ laid?: (project: string, m: MapMark) => void; tell: (now: { project: string; ink: MapInk }) => void }
/** So many answer at the same time; the others wait. */
const AT_ONCE = 3;

/** What is marked and what is underway, for every project that is open. */
function inkOf(file: string, tell: Needs['tell']) {
  const shelf = new InkShelf(file), open = new Map<string, Now>();
  const now = (project: string) => { let n = open.get(project); if (!n) open.set(project, n = { turns: [], running: 0, busy: {}, failed: {}, looking: false, stop: new AbortController() }); return n; };
  const ink = (project: string): MapInk => { const { busy, failed, looking } = now(project); return { marks: shelf.of(project), busy: { ...busy }, failed: { ...failed }, looking }; };
  const say = (project: string) => tell({ project, ink: ink(project) });
  const without = <T>(all: Record<string, T>, id: string) => { const { [id]: _, ...rest } = all; return rest; };
  const edit = (project: string, id: string, how: (m: MapMark) => MapMark | null) => { shelf.save(project, shelf.of(project).flatMap((m) => (m.id === id ? how(m) ?? [] : [m]))); };
  const add = (project: string, marks: (Omit<MapMark, 'id' | 'no'> & { no?: string[] })[]) => {
    const had = shelf.of(project), fresh = marks.flatMap((m) => markOf({ no: [], ...m, id: randomUUID() }) ?? []);
    if (had.length + fresh.length > MOST_INK) throw Error(`There are ${had.length} marks on this map. Take some away first.`);
    shelf.save(project, [...had, ...fresh]);
    return fresh[0]?.id ?? '';
  };
  const lay = (project: string, m: MapMark) => { const had = shelf.of(project); if (had.some((x) => x.id === m.id)) edit(project, m.id, () => m); else { if (had.length >= MOST_INK) throw Error(`There are ${had.length} marks on this map. Take some away first.`); shelf.save(project, [...had, m]); } return m.id; };
  const halt = (project: string) => { const n = open.get(project); if (!n) return; n.stop.abort(); Object.assign(n, { stop: new AbortController(), turns: [], running: 0, busy: {}, looking: false }); };
  return { shelf, open, now, ink, say, without, edit, add, lay, halt };
}

/** One thing the person did on the map. Gives the id of a new mark. */
function changed({ add, lay, edit, now, without }: ReturnType<typeof inkOf>, project: string, c: InkChange): string {
  let id = '';
  if ('put' in c) { const { on, layer, at, near, line, ring, whole, name, hue, parts } = c.put as NewMark; id = add(project, [{ on, layer, at, near, said: [], ...(name ? { name } : {}), ...(hue ? { hue } : {}), ...(parts ? { parts } : {}), ...(whole ? { whole } : {}), ...(line ? { line } : {}), ...(ring ? { ring } : {}) }]); }
  else if ('lay' in c) { const m = markOf(c.lay); if (!m) throw Error('That mark can’t be put back.'); id = lay(project, m); }
  else if ('drop' in c) { edit(project, c.drop, () => null); const n = now(project); n.failed = without(n.failed, c.drop); }
  else if ('say' in c) {
    const words = text(c.say, MOST_WORDS);
    if (!words) throw Error('Write something first.');
    edit(project, c.on, (m) => ({ ...m, said: [...m.said, { by: 'you', text: words }] }));
  } else if ('refuse' in c) edit(project, c.refuse, ({ offer, ...m }) => ({ ...m, no: offer ? [...m.no, offer.name] : m.no }));
  else if ('kept' in c) edit(project, c.kept, ({ offer: _, ...m }) => ({ ...m, made: c.as }));
  else if ('again' in c) edit(project, c.again, ({ made: _, ...m }) => ({ ...m, offer: c.offer }));
  return id;
}

const sure = (team: Team, by: unknown) => { const m = here(team).find((x) => x.id === by); if (!m) throw Error('Nobody in your team has that name.'); if (m.paused) throw Error('That agent is paused. Wake it on the Team tab first.'); };
/** What somebody is called for: some parts, or the whole map. */
function calledMark(project: string, { words, on, layer = '' }: Called): Omit<MapMark, 'id' | 'no'> {
  const { pieces } = readPieces(project), parts = texts(on, 12).filter((k) => pieces.some((p) => p.key === k)), said = text(words, MOST_WORDS);
  if (Array.isArray(on) && on.length && !parts.length) throw Error('That part isn’t there anymore.');
  return { on: parts, layer, at: [0, 0], near: [], ...(parts.length ? {} : { whole: true as const }), ...(parts.length > 1 ? { ring: true as const } : {}), said: said ? [{ by: 'you', text: said }] : [] };
}

/** Who answers when. All the asking on a map comes through this one line. */
function askingOf({ shelf, now, say, without, edit }: ReturnType<typeof inkOf>, { kinds, helpers, team }: Pick<Needs, 'kinds' | 'helpers' | 'team'>) {
  async function one(project: string, id: string, by: Helper, seen: unknown, signal: AbortSignal) {
    const n = now(project);
    try {
      const marks = shelf.of(project), mark = marks.find((m) => m.id === id);
      if (!mark) return;
      const { pieces } = readPieces(project), a = await helpers.answer({ project, by, team: team(project), pieces, ...await kinds(project), mark, others: marks.filter((m) => m !== mark), ...(isPhoto(seen) ? { jpg: new Uint8Array(Buffer.from(seen.slice(seen.indexOf(',') + 1), 'base64')) } : {}) }, signal);
      if (signal.aborted) return;
      // what the person said meanwhile stays the last, so it still waits for an answer
      edit(project, id, (m) => ({ ...m, said: [...m.said.slice(0, mark.said.length), ...a.said, ...m.said.slice(mark.said.length)], ...(a.offer ? { offer: { ...a.offer, by } } : {}) }));
    } catch (e) {
      if (!signal.aborted) n.failed = { ...n.failed, [id]: e instanceof Error ? e.message : String(e) };
    }
  }
  const ask = (project: string, ids: string[], by: Helper, seen?: Record<string, string>) => {
    sure(team(project), by);
    const n = now(project), there = shelf.of(project), todo = [...new Set(ids)].filter((id) => there.some((m) => m.id === id) && n.busy[id]?.by !== by && !n.turns.some((t) => t.id === id && t.by === by)).slice(0, MOST_ASKED);
    n.turns.push(...todo.map((id) => ({ id, by, seen: seen?.[id] })));
    n.failed = Object.fromEntries(Object.entries(n.failed).filter(([id]) => !todo.includes(id)));
    go(project);
  };
  /** Lets the next ones begin, as far as there is room. On one mark they come one after the other, so each reads what the one before said. */
  function go(project: string) {
    const n = now(project), { signal } = n.stop;
    for (const t of [...n.turns]) {
      if (n.busy[t.id]?.runs) continue;
      if (n.running >= AT_ONCE) { n.busy = { ...n.busy, [t.id]: n.busy[t.id] ?? { by: t.by } }; continue; }
      n.turns.splice(n.turns.indexOf(t), 1);
      n.running += 1;
      n.busy = { ...n.busy, [t.id]: { by: t.by, runs: true } };
      void one(project, t.id, t.by, t.seen, signal).catch((e: unknown) => console.warn('Cairvio could not keep an answer:', e)).finally(() => { if (signal.aborted) return; n.running -= 1; n.busy = without(n.busy, t.id); go(project); });
    }
    say(project);
  }
  return ask;
}

/** The marks on the map, and the agents that answer on them. Only a press of the person asks them something. */
export function handleMapInk(handle: Handle, { file, known, kinds, helpers, team, laid, tell }: Needs) {
  const all = inkOf(file, tell), { shelf, open, now, ink, say, add, halt } = all, ask = askingOf(all, { kinds, helpers, team });

  handle('map-ink-get', (project: string) => ink(known(project)));
  handle('map-ink-change', (project: string, c: InkChange): string => {
    known(project);
    const id = changed(all, project, c), m = 'lay' in c && shelf.of(project).find((x) => x.id === id);
    if (m) laid?.(project, m);
    say(project);
    return id;
  });

  handle('map-ink-ask', (project: string, ids: string[], by: Helper, seen?: Record<string, string>) => ask(known(project), ids, by, seen));
  handle('map-ink-call', (project: string, asked: Called) => { sure(team(known(project)), asked.role); const id = add(known(project), [calledMark(project, asked)]); ask(project, [id], asked.role); return id; });
  handle('map-ink-look', async (project: string) => {
    const n = now(known(project)), { signal } = n.stop;
    if (n.looking) return;
    n.looking = true;
    say(project);
    try {
      const found = await helpers.look({ project, pieces: readPieces(project).pieces, ...await kinds(project), others: shelf.of(project) }, signal);
      if (signal.aborted) return;
      if (!found.length) throw Error('The maker looked, and has nothing to add now.');
      add(project, found.map((f) => ({ by: 'maker' as const, ring: true as const, on: f.on, layer: '', at: [0, 0], near: [], said: f.said, ...(f.offer ? { offer: { ...f.offer, by: 'maker' as const } } : {}) })));
    } catch (e) { if (!signal.aborted) throw e; } finally { if (!signal.aborted) n.looking = false; say(project); }
  });
  handle('map-ink-stop', (project: string) => { halt(known(project)); say(project); });
  return { forget(project: string) { halt(project); open.delete(project); shelf.forget(project); } };
}
