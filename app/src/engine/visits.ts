import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ASKS, placeIn, quietIn, WHYS, type Answers, type AskId, type Noted, type StopWhy, type Visit } from '../shared/players';
import type { Inside } from '../shared/types';
import { heldNode } from './held';
import { readInside } from './inside';
import { saveFile } from './save';

/**
 * What real people did in a game. It is about them, so it stands in Cairvio's own folder on this computer: never in the project, where it
 * would go along with a commit, and nowhere else. Until the player says yes at the end it is only in memory.
 */

/** An hour at one picture every two seconds, and after that the pictures get further apart. */
const EVERY = 2000, MOST_PICTURES = 1800, HEAVIEST = 90 << 20;
const line = (v: unknown, most: number) => { const s = String(v ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim(); return s.length > most ? `${s.slice(0, most - 1)}…` : s; };
const MOST = { note: 600, notes: 100, answer: 1200, faults: 30, places: 400, quiet: 200, name: 40 };

/** What is kept while somebody plays. All times count from its start. */
export class Watching {
  private pictures: { at: number; jpeg: Buffer }[] = [];
  private pressed: number[] = [];
  private notes: Noted[] = [];
  private faults: Noted[] = [];
  private places: Visit['places'] = [];
  private last: Visit['last'] = [];
  private weight = 0;
  private apart = EVERY;
  private ended: number | null = null;
  private held = 0;
  private heldFrom: number | null = null;
  constructor(readonly from: number) {}

  /** How long they played by now. What they spend on writing a note is no play. */
  at(now: number) { return Math.max(0, (this.ended ?? this.heldFrom ?? now) - this.from - this.held); }
  get writing() { return this.heldFrom !== null; }
  hold(now: number) { this.heldFrom ??= now; }
  goOn(now: number) { if (this.heldFrom !== null) this.held += now - this.heldFrom; this.heldFrom = null; }
  wants(now: number) { return this.ended === null && !this.writing && this.at(now) - (this.pictures.at(-1)?.at ?? -Infinity) >= this.apart; }

  picture(now: number, jpeg: Buffer) {
    this.pictures.push({ at: this.at(now), jpeg });
    this.weight += jpeg.length;
    if (this.pictures.length <= MOST_PICTURES && this.weight <= HEAVIEST) return;
    // every second one goes, never the newest
    const { length } = this.pictures;
    this.pictures = this.pictures.filter((_, i) => (length - 1 - i) % 2 === 0);
    this.weight = this.pictures.reduce((n, p) => n + p.jpeg.length, 0);
    this.apart *= 2;
  }
  press(now: number) { const at = this.at(now); if (at - (this.pressed.at(-1) ?? -1000) >= 250) this.pressed.push(at); }
  note(now: number, text: string) { const t = line(text, MOST.note); if (t && this.notes.length < MOST.notes) this.notes.push({ at: this.at(now), text: t }); }
  fault(now: number, text: string) { const t = line(text, 200); if (this.faults.length < MOST.faults && !this.faults.some((f) => f.text === t)) this.faults.push({ at: this.at(now), text: t }); }
  says(now: number, inside: Inside | null) {
    if (!inside?.state.length) return;
    this.last = factsOf(inside);
    const place = placeIn(inside.state);
    if (place && place !== this.places.at(-1)?.name && this.places.length < MOST.places) this.places.push({ at: this.at(now), name: place });
  }
  stop(now: number) { const at = this.at(now); this.goOn(now); this.held = 0; this.ended ??= this.from + at; }

  get about() { return { ms: this.at(this.ended ?? this.from), pictures: this.pictures.length }; }
  /** Now it may be kept. */
  given(answers: Answers, print: string | null): { visit: Omit<Visit, 'id' | 'name'>; jpegs: Buffer[] } {
    const { ms } = this.about, { pictures, notes, faults, places, last } = this;
    return { visit: { when: this.from, ms, from: 'here', ...(print ? { print } : {}), ...answersOf(answers.why, answers.says), notes, pictures: pictures.map((p) => p.at), quiet: quietIn(this.pressed, ms), places, last, faults }, jpegs: pictures.map((p) => p.jpeg) };
  }
}
const factsOf = (i: Inside): Visit['last'] => i.state.slice(0, 12).map((f) => ({ name: f.under ? `${f.under}, ${f.name.toLowerCase()}` : f.name, value: f.kind === 'yes' ? (f.value ? 'yes' : 'no') : f.kind === 'many' ? `${f.value} in the list` : String(f.value) }));

function answersOf(why: unknown, says: unknown): Pick<Visit, 'why' | 'says'> {
  const all = typeof says === 'object' && says ? says as Record<string, unknown> : {};
  return {
    ...(typeof why === 'string' && Object.hasOwn(WHYS, why) ? { why: why as StopWhy } : {}),
    says: Object.fromEntries((Object.keys(ASKS) as AskId[]).flatMap((k) => { const t = typeof all[k] === 'string' ? line(all[k], MOST.answer) : ''; return t ? [[k, t]] : []; })),
  };
}

/** What a player at home may send back, at most. */
export const MOST_FILE = 80 << 20;
const NOT_ONE = 'This isn’t a file from a player of your game.';
const isJpeg = (b: Buffer) => b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
/** Reads the file of a player. It comes from outside, so everything in it is looked at: only plain words, times and pictures get in. */
export function readSent(text: string): { visit: Omit<Visit, 'id' | 'name'>; jpegs: Buffer[] } {
  let f: Record<string, unknown>;
  try { f = JSON.parse(text) as Record<string, unknown>; } catch { throw Error(NOT_ONE); }
  if (typeof f !== 'object' || !f || f.cairvioPlayed !== 1) throw Error(NOT_ONE);
  const list = (v: unknown) => (Array.isArray(v) ? v as unknown[] : []), obj = (v: unknown) => (typeof v === 'object' && v ? v as Record<string, unknown> : {});
  const ms = Math.min(24 * 3_600_000, Math.max(0, Number(f.ms) || 0));
  const at = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= ms + 60_000 ? Math.round(Math.min(n, ms)) : null; };
  const noted = (v: unknown, most: number, long: number): Noted[] => list(v).slice(0, most).flatMap((x) => { const t = at(obj(x).at), s = line(obj(x).text, long); return t === null || !s ? [] : [{ at: t, text: s }]; });
  const shots: { at: number; jpeg: Buffer }[] = [];
  let last = -1;
  for (const p of list(f.pictures).slice(0, MOST_PICTURES)) {
    const t = at(obj(p).at), jpeg = typeof obj(p).jpg === 'string' ? Buffer.from(obj(p).jpg as string, 'base64') : null;
    if (t !== null && t >= last && jpeg && jpeg.length < 1 << 20 && isJpeg(jpeg)) { shots.push({ at: t, jpeg }); last = t; }
  }
  // the same careful reading as for a game beside the talk: what looks like a key or an address is hidden
  const part = (v: unknown, deep: number): unknown => (Array.isArray(v) ? { many: v.length } : typeof v === 'object' && v ? (deep ? { part: Object.entries(v).slice(0, 40).map(([k, x]) => [k.slice(0, 80), part(x, deep - 1)]) } : null) : typeof v === 'string' ? v.slice(0, 200) : v);
  const facts = (v: unknown) => readInside({ state: part(obj(v), 3) })?.state ?? [];
  const places: Visit['places'] = [];
  for (const s of list(f.states).slice(0, 5000)) { const t = at(obj(s).at), name = placeIn(facts(obj(s).state)) ?? (line(obj(s).scene, 60) && `Scene: ${line(obj(s).scene, 60)}`); if (t !== null && name && name !== places.at(-1)?.name && places.length < MOST.places) places.push({ at: t, name }); }
  const end = facts(obj(list(f.states).at(-1)).state), when = Number(f.when), version = line(f.version, 60);
  return {
    jpegs: shots.map((s) => s.jpeg),
    visit: {
      when: when > 1.6e12 && when < Date.now() + 86_400_000 ? when : Date.now(), ms, from: 'home', ...(version ? { print: version } : {}), ...answersOf(f.why, f.says),
      notes: noted(f.notes, MOST.notes, MOST.note), pictures: shots.map((s) => s.at), quiet: quietIn(list(f.pressed).slice(0, 100_000).flatMap((p) => at(p) ?? []), ms).slice(0, MOST.quiet), places,
      last: factsOf({ state: end, actions: [] }), faults: noted(f.faults, MOST.faults, 200),
    },
  };
}

const ID = /^[\da-f-]{36}$/;
/** `folder`: Cairvio's own, with one folder for each project and in it one for each play. */
export class Visits {
  constructor(private readonly folder: string) {}
  private of(project: string) { return join(this.folder, createHash('sha256').update(project).digest('hex').slice(0, 16)); }
  private at(project: string, id: string) { if (!ID.test(id)) throw Error('This player isn’t here anymore.'); return join(this.of(project), id); }

  list(project: string): Visit[] {
    const all = this.of(project);
    return (existsSync(all) ? readdirSync(all) : []).filter((id) => ID.test(id)).flatMap((id): Visit[] => {
      // one that can't be read hides only itself
      try { return [JSON.parse(readFileSync(join(all, id, 'visit.json'), 'utf8')) as Visit]; } catch { return []; }
    }).sort((a, b) => a.when - b.when);
  }
  add(project: string, visit: Omit<Visit, 'id' | 'name'>, jpegs: Buffer[]): Visit {
    const id = randomUUID(), folder = this.at(project, id), was = this.list(project);
    if (visit.from === 'home' && was.some((v) => v.from === 'home' && v.when === visit.when && v.ms === visit.ms)) throw Error('You have the file of this player already.');
    // a number is never given twice: the next one stays higher than any that is there
    const n = Math.max(was.length, ...was.map((v) => Number(/^Player (\d+)$/.exec(v.name)?.[1] ?? 0))) + 1, one: Visit = { ...visit, id, name: `Player ${n}` };
    try {
      jpegs.forEach((j, i) => saveFile(join(folder, `${i}.jpg`), j));
      saveFile(join(folder, 'visit.json'), JSON.stringify(one));
    } catch (e) { rmSync(folder, { recursive: true, force: true, maxRetries: 3 }); throw e; }
    return one;
  }
  get(project: string, id: string): Visit { const v = this.list(project).find((x) => x.id === id); if (!v) throw Error('This player isn’t here anymore.'); return v; }
  picture(project: string, id: string, n: number): Buffer | null { try { return Number.isInteger(n) && n >= 0 ? readFileSync(join(this.at(project, id), `${n}.jpg`)) : null; } catch { return null; } }
  rename(project: string, id: string, name: string) { const v = this.get(project, id), to = line(name, MOST.name); if (to) saveFile(join(this.at(project, id), 'visit.json'), JSON.stringify({ ...v, name: to })); }
  remove(project: string, id: string) { rmSync(this.at(project, id), { recursive: true, force: true, maxRetries: 3 }); }
  /** The project is thrown away. What people did in it goes too. */
  forget(project: string) { rmSync(this.of(project), { recursive: true, force: true, maxRetries: 3 }); }
}

/** Has Godot make one file for Windows that asks its player the same questions, and says where it stands. */
export async function testVersion(script: string, root: string, version: string, env: NodeJS.ProcessEnv): Promise<string> {
  const said = await heldNode([script, root, '--people', version || 'unknown'], { cwd: root, env, limit: 20 * 60_000, stop: new AbortController().signal });
  const file = /^(.+\.exe): /m.exec(said)?.[1];
  if (!file) throw Error('Godot made no file.');
  return file;
}
