import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { boxOf, isFindKind, isLoose, MINDS, MOST_NOTES, MOST_TOGETHER, NOTE_WORDS, triedBox, WIDE, type Goes, type Given, type LooseBoard, type Asks, type Mind, type Own, type Voice, type Remark, type Source, type Spot, type Thought } from '../shared/storm';
import type { Mark } from '../shared/ink';
import { marksOf, tiesOf, type Tie } from './ink';
import { words } from './reader';
import { readKept, saveFile, setAside } from './save';

/** What the one that thinks along knows of the app. */
export interface AppNow { /** What the app is for, in its own page. */ about: string; does: { name: string; idea: string }[]; cards: string[] }
export const WORDS = 500, MOST = 300;
const PAGE = 6000;
/** The page that says what the app is for. */
export async function aboutApp(project: string): Promise<string> {
  for (const page of ['docs/PRODUCT.md', 'README.md']) {
    const said = await readFile(join(project, page), 'utf8').catch(() => '');
    if (said.trim()) return said.slice(0, PAGE);
  }
  return '';
}

/** A concept as it is kept, with the page itself. */
export interface KeptConcept { of: string[]; at: number; name: string; say: string; html: string }
/** `gone`: what the person dropped, so it isn't thought up again. */
export interface Kept { thoughts: Thought[]; spots: Record<string, Spot>; off?: Mind[]; /** Who joined from the person's own team. */ joined?: Own[]; gone?: string[]; concept?: KeptConcept; marks?: Mark[]; ties?: Tie[]; /** Whether it is about a game, read in what the person threw in. `of`: the thought it goes by, and without that one it is read again. */ play?: { is: boolean; of: string } }
const GOES: Goes[] = ['try', 'real', 'keep'];
const near = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6;
export const spotOf = (v: unknown): Spot | null => { const s = v as Partial<Spot> | null; return s && near(s.x) && near(s.y) ? { x: Math.round(s.x), y: Math.round(s.y) } : null; };
const mindOf = (v: unknown) => MINDS.find((m) => m === v), ownOf = (v: unknown) => (typeof v === 'string' && /^own-[a-z0-9-]{1,40}$/.test(v) ? v as Own : undefined), voiceOf = (v: unknown): Voice | undefined => mindOf(v) ?? ownOf(v);
const HEX = /^#[\da-f]{6}$/i;
/** The largest picture that stands on the board itself. */
export const ART = 600_000;
export const isPhoto = (v: unknown): v is string => typeof v === 'string' && v.length < ART && /^data:image\/jpeg;base64,[\w+/=]+$/.test(v);
const isArt = (v: unknown): v is string => isPhoto(v) || (typeof v === 'string' && v.length < ART && v.startsWith('<svg'));
const texts = (v: unknown, most: number, n = 60) => (Array.isArray(v) ? v : []).flatMap((x) => { const t = words(x, most); return t ? [t] : []; }).slice(-n);
const remarks = (v: unknown): Remark[] => (Array.isArray(v) ? v : []).flatMap((n: unknown) => { const x = (n ?? {}) as Partial<Record<keyof Remark, unknown>>, by = x.by === 'you' ? 'you' as const : voiceOf(x.by), text = words(x.text, by === 'you' ? NOTE_WORDS : 140); return by && text ? [{ by, text }] : []; }).slice(-MOST_NOTES);
const conceptOf = (v: unknown): KeptConcept | undefined => {
  const c = (v ?? {}) as Partial<Record<keyof KeptConcept, unknown>>, name = words(c.name, 80);
  return name && typeof c.html === 'string' && c.html && typeof c.at === 'number' ? { of: texts(c.of, 60, MOST), at: c.at, name, say: words(c.say), html: c.html } : undefined;
};
function asksOf(v: unknown): Pick<Thought, 'asks'> {
  const a = (v ?? {}) as Partial<Record<keyof Asks, unknown>>, answers = texts(a.answers, 60, 3);
  return answers.length > 1 ? { asks: { answers, ...(answers.includes(a.given as string) ? { given: a.given as string } : {}) } } : {};
}
/** Only what is a thought; the rest of a file from another version is left out. */
const many = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
function sourceOf(v: unknown): Pick<Thought, 'source'> {
  const s = (v ?? {}) as Partial<Record<keyof Source, unknown>>, name = words(s.name, 60), link = words(s.link, 300);
  // it becomes something to press, so nothing but a page of Steam gets through
  return name && /^https:\/\/(?:store\.steampowered|steamcommunity)\.com\/app\/\d+\//.test(link) ? { source: { name, link, side: s.side === 'complaint' ? 'complaint' : 'praise', said: many(s.said), of: many(s.of) } } : {};
}
export function toKept(raw: unknown): Kept {
  const all = (raw ?? {}) as { thoughts?: unknown; spots?: unknown; off?: unknown; joined?: unknown; gone?: unknown; concept?: unknown; marks?: unknown; ties?: unknown; play?: unknown };
  const ids = new Set<string>();
  const looks = (t: Partial<Record<keyof Thought, unknown>>): Partial<Thought> => {
    const mind = voiceOf(t.mind), notes = remarks(t.notes), colours = texts(t.colours, 7, 6).filter((c) => HEX.test(c));
    return { ...(mind ? { mind } : {}), ...(t.kept === true ? { kept: true as const } : {}), ...(notes.length ? { notes } : {}), ...(isArt(t.art) ? { art: t.art } : {}), ...(isFindKind(t.find) ? { find: t.find } : {}), ...(colours.length ? { colours } : {}), ...sourceOf(t.source), ...(t.topic === 'look' ? { topic: 'look' as const } : {}), ...asksOf(t.asks) };
  };
  const thoughts = (Array.isArray(all.thoughts) ? all.thoughts : []).flatMap((v: unknown): Thought[] => {
    const t = (v ?? {}) as Partial<Record<keyof Thought, unknown>>, at = spotOf(v), said = words(t.text, WORDS), id = words(t.id, 60);
    if (!at || !said || !id || ids.has(id)) return [];
    ids.add(id);
    const went = (t.went ?? {}) as { as?: unknown; session?: unknown }, as = GOES.find((g) => g === went.as);
    return [{
      id, text: said, by: t.by === 'claude' ? 'claude' : 'you', from: Array.isArray(t.from) ? t.from.filter((f): f is string => typeof f === 'string').slice(0, MOST_TOGETHER) : [], ...at, at: typeof t.at === 'number' ? t.at : 0,
      ...(words(t.more) ? { more: words(t.more) } : {}), ...looks(t), ...(typeof t.drawing === 'string' ? { drawing: t.drawing } : {}), ...(as && typeof went.session === 'string' ? { went: { as, session: went.session } } : {}),
    }];
  });
  const spots = Object.entries(typeof all.spots === 'object' && all.spots ? all.spots : {}).flatMap(([k, v]) => { const at = spotOf(v); return at ? [[k, at] as const] : []; });
  const off = (Array.isArray(all.off) ? all.off : []).flatMap((m) => mindOf(m) ?? []), joined = (Array.isArray(all.joined) ? all.joined : []).flatMap((m) => ownOf(m) ?? []), gone = texts(all.gone, WORDS), concept = conceptOf(all.concept), marks = marksOf(all.marks), ties = tiesOf(all.ties), play = (all.play ?? {}) as { is?: unknown; of?: unknown };
  return { thoughts, spots: Object.fromEntries(spots), ...(off.length ? { off } : {}), ...(joined.length ? { joined } : {}), ...(gone.length ? { gone } : {}), ...(concept ? { concept } : {}), ...(marks.length ? { marks } : {}), ...(ties.length ? { ties } : {}), ...(typeof play.is === 'boolean' && thoughts.some((t) => t.id === play.of) ? { play: { is: play.is, of: String(play.of) } } : {}) };
}

/** The ideas board of each project, in a file of its own beside the app's other notes. */
export class StormShelf {
  constructor(private readonly folder: string) {}
  private file(project: string) { return join(this.folder, `${createHash('sha256').update(project).digest('hex').slice(0, 16)}.json`); }
  get(project: string): Kept {
    const file = this.file(project);
    if (!existsSync(file)) return { thoughts: [], spots: {} };
    const raw = readFileSync(file, 'utf8');
    try { return toKept(JSON.parse(raw)); } catch {
      copyFileSync(file, `${file}.broken`); // the next thought writes over it
      return { thoughts: [], spots: {} };
    }
  }
  /** As it stands in its file: null without one, and it fails when that is damaged, so it never counts as empty. */
  read(project: string): Kept | null { const text = readKept(this.file(project)); return text === null ? null : toKept(JSON.parse(text)); }
  /** When a damaged one was last set aside. What is missing since then wasn't thrown away. */
  broken(project: string): number { return setAside(`${this.file(project)}.broken`); }
  drop(project: string) { rmSync(this.file(project), { force: true }); }
  keep(project: string, now: Kept) {
    saveFile(this.file(project), JSON.stringify(now));
  }
}

export const thoughtOf = (said: string, at: Spot, more: Partial<Thought> = {}): Thought => ({ id: randomUUID(), text: said, by: 'you', from: [], ...at, at: Date.now(), ...more });

/** What the new project takes along: everything the person threw in, kept and dropped, and the concept. A picture they brought counts as kept: they put it there because they like it. */
export function givenBy(key: string, k: Kept): Given {
  const own = k.thoughts.filter((t) => t.by === 'you' && !t.kept && !isPhoto(t.art)).sort((a, b) => a.at - b.at), concept = k.concept, name = (id: string) => k.thoughts.find((t) => t.id === id)?.text;
  const ties = (k.ties ?? []).flatMap(([a, b]): Tie[] => { const [x, y] = [name(a), name(b)]; return x && y ? [[x, y]] : []; });
  return {
    key, said: [...own.map((t) => t.text), ...k.thoughts.flatMap((t) => (t.asks?.given ? [`${t.text} ${t.asks.given}`] : []))], gone: k.gone ?? [],
    kept: k.thoughts.filter((t) => t.kept || isPhoto(t.art)).map((t) => ({ text: t.text, more: t.more ?? (isPhoto(t.art) ? 'A picture I like.' : ''), ...(t.art ? { art: t.art } : {}), ...(t.source ? { source: { name: t.source.name, link: t.source.link, side: t.source.side } } : {}) })),
    ...(ties.length ? { ties } : {}),
    ...(concept ? { concept: { name: concept.name, say: concept.say, html: concept.html } } : {}),
  };
}

/** Two boards in one: what comes in hangs beside what is there, in the order it had. */
function together(there: Kept, comes: Kept): { both: Kept; over: number } {
  const has = new Set(there.thoughts.map((t) => t.id)), fresh = comes.thoughts.filter((t) => !has.has(t.id));
  const taken = [...there.thoughts.map(boxOf), ...Object.values(there.spots).map(triedBox)];
  const over = taken.length && fresh.length ? Math.max(...taken.map((b) => b.x)) + WIDE + 120 - Math.min(...fresh.map((t) => t.x)) : 0;
  const gone = [...new Set([...(there.gone ?? []), ...(comes.gone ?? [])])], concept = there.concept ?? comes.concept, off = there.off ?? comes.off;
  // a line on a card goes where the card goes, the others move along here
  const marks = [...(there.marks ?? []), ...(comes.marks ?? []).map((m) => (m.on ? m : { ...m, line: m.line.map((n, i) => (i % 2 ? n : n + over)) }))], ties = [...(there.ties ?? []), ...(comes.ties ?? [])];
  return { over, both: { thoughts: [...there.thoughts, ...fresh.map((t) => ({ ...t, x: t.x + over }))], spots: there.spots, ...(off ? { off } : {}), ...(gone.length ? { gone } : {}), ...(concept ? { concept } : {}), ...(marks.length ? { marks } : {}), ...(ties.length ? { ties } : {}) } };
}

interface Loose { key: string; at: number; /** The new project it went into. */ start?: string }
/** The boards without a project. Once there is one, its board is that of the project. */
export class LooseBoards {
  constructor(private readonly folder: string, private readonly shelf: StormShelf) {}
  private get file() { return join(this.folder, 'loose.json'); }
  private all(): Loose[] {
    const text = readKept(this.file);
    if (text === null) return [];
    try { const all = JSON.parse(text) as unknown; return Array.isArray(all) ? all.filter((l: Partial<Loose> | null): l is Loose => typeof l?.key === 'string' && isLoose(l.key) && typeof l.at === 'number') : []; } catch { copyFileSync(this.file, `${this.file}.broken`); return []; }
  }
  private save(all: Loose[]) { saveFile(this.file, JSON.stringify(all)); }
  has(key: string) { return this.all().some((l) => l.key === key); }
  keyOf(start: string) { return this.all().find((l) => l.start === start)?.key; }
  startOf(key: string) { return this.all().find((l) => l.key === key)?.start; }
  begin(): string { const key = `idea:${randomUUID()}`; this.save([{ key, at: Date.now() }, ...this.all()]); return key; }
  /** One that holds nothing says nothing, so it isn't shown. */
  list(): LooseBoard[] {
    return this.all().flatMap(({ key, at }) => {
      const { thoughts } = this.shelf.get(key), first = thoughts.find((t) => t.by === 'you') ?? thoughts[0];
      return first ? [{ key, at, title: first.text, ideas: thoughts.filter((t) => t.by === 'claude').length, kept: thoughts.filter((t) => t.kept).length }] : [];
    });
  }
  link(key: string, start: string) { this.save(this.all().map((l) => (l.key === key ? { ...l, start } : l))); }
  away(key: string) { this.save(this.all().filter((l) => l.key !== key)); this.shelf.drop(key); }
  /** The board goes into the project that was made of it, beside what hangs there already. Gives what moved: `over` is how far to the side, `after` how many thoughts were there already. */
  settle(starts: { id: string; path?: string }[], busy: (key: string) => boolean): { key: string; path: string; over: number; after: number }[] {
    const got: { key: string; path: string; over: number; after: number }[] = [];
    if (!starts.some((s) => s.path) || !existsSync(this.file)) return got;
    for (const { key, start } of this.all()) {
      const path = start && starts.find((s) => s.id === start)?.path;
      // what is still on its way has to land first
      if (!path || busy(key)) continue;
      const there = this.shelf.get(path), { both, over } = together(there, this.shelf.get(key));
      this.shelf.keep(path, both);
      this.away(key);
      got.push({ key, path, over, after: there.thoughts.length });
    }
    return got;
  }
}
