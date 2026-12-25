import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readSprite, writeSprite } from '../shared/sprite';
import type { Asked, Drawing, Note, OwnKind, Round, Shape, Version } from '../shared/types';
import type { Style } from '../shared/scene';
import { filesIn, readReel } from '../shared/reel';
import type { Like } from '../shared/types';
import { keepLast, TIDY } from '../shared/kinds';
import { waitsFor } from '../shared/face';
import { shortName } from '../shared/short';
import { besideIn, godotIn, type Engine } from './engine';
import { clean, MOST_OF_APP, type Drawer, type DrawWork, type Sheet, type Shot } from './draw';
import { fromGoogle, withLetters, type Get } from './letters';
import type { Given } from './examples';
import type { Film, Pressed } from './press';
import { ON_BOARD } from '../shared/feel';
import { isLive } from './own-script';
import { saveFile } from './save';

const ID = /^[\da-f-]{36}$/;
/** Why no scene can be drawn here at all, so an agent has no use for going on. */
export const NO_3D = 'This computer can’t show 3D here.';
const MOST_UNDO = 40;
const KEPT = /^a\/[\da-f]{16}\.\w+$/;
/** What can stand beside a drawing. An SVG is only ever shown as a picture, where nothing in it runs. */
export const KINDS: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac' };

/**
 * The drawings of all projects, each in a folder of the program's own. Nothing of a drawing is in the project until the person
 * says "Build this".
 */
export class Studio {
  private readonly all = new Map<string, Drawing>();
  private readonly busy = new Map<string, AbortController>();
  /** What a version was before each change by hand, as long as the program is open. */
  private readonly before = new Map<string, string[]>();

  constructor(private readonly folder: string, private readonly draw: Drawer, private readonly shots: (id: string, version: string, shape: Shape, night: boolean, own?: OwnKind) => Promise<Shot[]>, private readonly changed: (d: Drawing) => void, private readonly fonts: (project: string) => Promise<string[]> = async () => [], /** What the person likes that matters for a new drawing. */ private readonly likes: (d: Drawing, words: string) => string = () => '', /** The engine a game of this project is made in, when its first look can be a picture from it. */ private readonly engine: (project: string) => Promise<{ make: Engine; jpeg: (png: Buffer) => Buffer } | null> = async () => null, /** Fetches letters from the web. */ private readonly web: Get = fromGoogle, /** What they showed as examples for the looks of this project. */ private readonly examples: (project: string) => Promise<Given[]> = async () => [], /** Opens a version with its script running, and presses parts of it. */ private readonly presses?: (id: string, version: string, parts: string[], phone: boolean, film?: Film) => Promise<Pressed>) {
    if (!existsSync(folder)) return;
    try { for (const id of JSON.parse(readFileSync(join(folder, 'thrown.json'), 'utf8')) as string[]) this.thrown.add(id); } catch { /* none yet */ }
    for (const id of readdirSync(folder).filter((f) => ID.test(f))) {
      try {
        const d = JSON.parse(readFileSync(join(folder, id, 'drawing.json'), 'utf8')) as Drawing;
        this.thrown.delete(id); // it came back from another computer
        const { doing: _doing, ...rest } = d;
        // a round that was cut off before its first drawing goes, or it hides the earlier ones
        const rounds = d.rounds.some((r) => r.versions.length) ? d.rounds.filter((r) => r.versions.length) : d.rounds;
        this.all.set(id, { ...rest, ...(d.state === 'drawing' ? { state: 'stopped', why: 'The program closed while it was drawing.' } : {}), rounds: rounds.map((r) => ({ ...r, versions: r.versions.map(({ back: _back, ...v }) => v) })) });
      } catch { /* half written or from something else: leave it alone */ }
    }
  }

  /** Something is being drawn, in any project. */
  get working(): boolean { return this.busy.size > 0; }

  /** Thrown away here, which isn't the same as gone from its folder. Kept, so another computer hears it also when Cairvio closed first. */
  readonly thrown = new Set<string>();
  isBusy(id: string): boolean { return this.busy.has(id); }
  /** One that another computer of the person made or changed. Its files stand in its folder already. */
  arrived(d: Drawing) { this.thrown.delete(d.id); this.all.set(d.id, d); for (const r of d.rounds) for (const v of r.versions) this.before.delete(v.id); this.changed(d); }

  /** Nothing when it was thrown away meanwhile. */
  find(id: string): Drawing | undefined { return this.all.get(id); }
  list(project: string): Drawing[] { return [...this.all.values()].filter((d) => d.project === project).sort((a, b) => b.at - a.at); }

  get(id: string): Drawing {
    const d = this.all.get(id);
    if (!d) throw Error('This drawing isn’t there anymore.');
    return d;
  }
  version(id: string, version: string): Version {
    const v = this.get(id).rounds.flatMap((r) => r.versions).find((x) => x.id === version);
    if (!v) throw Error('This version isn’t there anymore.');
    return v;
  }
  /** A copy of a screen of the app, to change it here. `draw` gets the way to put its pictures and letters away. */
  async copy(project: string, draw: (keep: (bytes: Buffer, kind: string) => string) => Promise<{ name: string; html: string }>): Promise<string> {
    const id = randomUUID(), v: Version = { id: randomUUID(), letter: 'A', name: 'As it is now', idea: 'This is how it looks in your app now.', stamp: 1 };
    try {
      const { name, html } = await draw((bytes, kind) => this.keep(id, bytes, kind));
      this.write(id, `${v.id}.html`, clean(html, MOST_OF_APP));
      this.set({ id, project, name, shape: 'screen', at: Date.now(), state: 'ready', rounds: [{ id: randomUUID(), asked: 'As it is now', three: false, versions: [v] }], notes: [] });
    } catch (e) { rmSync(join(this.folder, id), { recursive: true, force: true }); throw e; }
    return id;
  }
  /** A sprite that was made somewhere else, to go on with it here. */
  take(project: string, name: string, sprite: string): string {
    const id = randomUUID(), v: Version = { id: randomUUID(), letter: 'A', name, idea: 'Made from the movement of the 3D model.', stamp: 1 };
    this.write(id, `${v.id}.json`, writeSprite(readSprite(sprite)));
    this.set({ id, project, name, shape: 'sprite', at: Date.now(), state: 'ready', rounds: [{ id: randomUUID(), asked: name, three: false, versions: [v] }], notes: [] });
    return id;
  }
  /** Puts a picture or a font beside a drawing, and gives back the address a page uses for it. */
  keep(id: string, bytes: Buffer, kind: string): string {
    const ext = Object.keys(KINDS).find((k) => KINDS[k] === kind || k === kind) ?? (/jpe?g/.test(kind) ? 'jpg' : null);
    if (!ext) throw Error('This kind of file can’t be shown here.');
    const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.${ext}`;
    mkdirSync(join(this.folder, id, 'a'), { recursive: true });
    writeFileSync(join(this.folder, id, 'a', name), bytes);
    return `a/${name}`;
  }
  /** The scene a picture from a game engine was made of, or null for any other picture. */
  sceneOf(id: string, name: string): string | null {
    this.get(id);
    const file = join(this.folder, id, 'a', `${name}.scene.json`);
    return /^[\da-f]{16}\.\w+$/.test(name) && existsSync(file) ? readFileSync(file, 'utf8') : null;
  }
  private engineFor(id: string, made: NonNullable<Awaited<ReturnType<Studio['engine']>>>, from: Sheet | undefined): NonNullable<DrawWork['engine']> {
    return {
      scenes: besideIn(from?.html ?? '').flatMap((name) => { const scene = this.sceneOf(id, name); return scene === null ? [] : [{ address: `a/${name}`, scene }]; }),
      picture: async (scene) => {
        const { png, trouble } = await made.make(scene);
        if (!this.all.has(id)) throw Error('The person stopped this.');
        const jpeg = made.jpeg(png), address = this.keep(id, jpeg, 'image/jpeg');
        this.write(id, `${address}.scene.json`, scene);
        return { address, trouble, shot: { data: jpeg.toString('base64'), mimeType: 'image/jpeg' } };
      },
    };
  }
  async kept(id: string, name: string): Promise<{ bytes: Buffer; kind: string }> {
    this.get(id);
    const ext = /^[\da-f]{16}\.(\w+)$/.exec(name)?.[1];
    if (!ext || !KINDS[ext]) throw Error('This isn’t there.');
    return { bytes: await readFile(join(this.folder, id, 'a', name)), kind: KINDS[ext] };
  }
  /** A drawing is a page; a 3D scene, a sprite, a video or music is a file of plain data. */
  private named(id: string, version: string): string { return `${version}.${TIDY[this.get(id).shape] ? 'json' : 'html'}`; }
  file(id: string, version: string): string { this.version(id, version); return join(this.folder, id, this.named(id, version)); }
  html(id: string, version: string): Promise<string> { return readFile(this.file(id, version), 'utf8'); }

  /** `looks`: the first screen of a new project, under this name. `forCard`: three ways a card can look, before it is built. */
  make(project: string, shape: Shape, words: string, looks?: string, forCard?: { session: string; name: string }, style?: Style, own?: OwnKind): string {
    const asked = words.trim();
    if (shape === 'own' && !own) throw Error('This kind isn’t in your Studio anymore.');
    if (!asked) throw Error('Say what you want to see first.');
    const d: Drawing = { id: randomUUID(), project, name: looks ?? forCard?.name ?? shortName(asked.split('\n')[0]!, 70), shape, at: Date.now(), state: 'drawing', rounds: [], notes: [], ...(looks ? { looks: true } : {}), ...(forCard ? { session: forCard.session } : {}), ...(style && shape === 'scene' ? { style } : {}), ...(own ? { own } : {}) };
    this.all.set(d.id, d);
    this.run(d.id, asked, true);
    return d.id;
  }
  /** One quick drawing of a thought, instead of three versions of something that will be built. */
  sketch(project: string, words: string): string {
    const d: Drawing = { id: randomUUID(), project, name: shortName(words.split(/[\n:]/)[0]!, 70), shape: 'screen', at: Date.now(), state: 'drawing', rounds: [], notes: [] };
    this.all.set(d.id, d);
    this.run(d.id, words, false);
    return d.id;
  }
  /** Three other looks for the same screen. */
  others(id: string, words: string) {
    if (this.busy.has(id)) throw Error('It is still drawing.');
    this.get(id);
    this.run(id, words, true);
  }
  /** They want none of the last three: three others for the same request, on the same version when there was one. `why`: what was wrong, in their words. */
  async none(id: string, why: string): Promise<void> {
    const d = this.get(id), last = d.rounds.findLast((r) => r.three && r.versions.length);
    if (this.busy.has(id)) throw Error('It is still drawing.');
    if (!last || d.looks) throw Error('There is nothing to choose from yet.');
    // what they asked then: a second time none of these goes back to the same words
    const asked = last.request ?? (last.from ? (last.said ?? []).map((a) => (a.part ? `At ${a.part}: ${a.text}` : a.text)).join('\n') || 'Three more versions of this one.' : last.asked);
    const words = `${asked}\n\nThey saw these and want none of them: ${last.versions.map((v) => `${v.name} (${v.idea})`).join('; ')}.${why ? ` What was wrong: ${why}` : ''}`;
    const more = { called: why || 'Three others', request: asked, said: last.said ?? [] };
    if (!last.from) { this.run(id, words, true, undefined, [], undefined, undefined, more); return; }
    const v = this.version(id, last.from), stop = new AbortController();
    this.busy.set(id, stop);
    let html: string;
    try { html = await this.html(id, v.id); } catch (e) { this.busy.delete(id); throw e; }
    if (stop.signal.aborted) { this.busy.delete(id); return; }
    this.run(id, words, true, { letter: v.letter, name: v.name, idea: v.idea, html }, [], v.id, stop, more);
  }

  async again(id: string, version: string, words: string, three: boolean): Promise<void> {
    const d = this.get(id);
    if (this.busy.has(id)) throw Error('It is still drawing.');
    const v = this.version(id, version);
    const notes = d.notes.filter((n) => n.version === version);
    if (!words.trim() && !notes.length && !three) throw Error('Say what should change first.');
    // its place is taken before the wait, or two quick requests would both start
    const stop = new AbortController();
    this.busy.set(id, stop);
    let html: string;
    try { html = await this.html(id, version); } catch (e) { this.busy.delete(id); throw e; }
    if (stop.signal.aborted) { this.busy.delete(id); return; }
    this.run(id, words.trim(), three, { letter: v.letter, name: v.name, idea: v.idea, html }, notes, version, stop);
  }

  /** Takes a look they picked further, by itself. `words`: what the screen is for. Null when it was done before, or can't be: the world of a game comes from its engine. */
  async better(id: string, version: string, words: string): Promise<string | null> {
    const d = this.get(id);
    if (this.busy.has(id)) throw Error('It is still drawing.');
    if (!d.rounds.some((r) => r.three && !r.from && r.versions.some((v) => v.id === version)) || d.rounds.some((r) => r.better && r.from === version && r.versions.length) || godotIn(d.project)) return null;
    const v = this.version(id, version), stop = new AbortController();
    this.busy.set(id, stop);
    let html: string;
    try { html = await this.html(id, version); } catch (e) { this.busy.delete(id); throw e; }
    if (stop.signal.aborted) { this.busy.delete(id); return null; }
    this.run(id, words, false, { letter: v.letter, name: v.name, idea: v.idea, html }, [], version, stop, { called: 'Made better', said: [], better: true });
    return this.get(id).rounds.at(-1)!.id;
  }

  /** The rounds that are being drawn, to wait for their end. */
  private readonly ends = new Map<string, Promise<void>>();
  private run(id: string, ...how: Parameters<Studio['round']> extends [string, ...infer R] ? R : never) { this.ends.set(id, this.round(id, ...how)); }
  /** They go on with one of the three while the others are still being drawn: those stop. A change that is being drawn on that one is waited for. */
  async enough(id: string, version: string): Promise<void> {
    if (!this.busy.has(id)) return;
    if (waitsFor(this.get(id), version)) throw Error('Your change is still being drawn. Wait for it, or stop it first.');
    await this.halt(id);
  }
  /** How the last round went in that stopped halfway, to draw it again. */
  private readonly cut = new Map<string, Parameters<Studio['round']>>();
  async redo(id: string): Promise<void> {
    this.get(id);
    const was = this.cut.get(id);
    if (this.busy.has(id)) return;
    if (!was) throw Error('Say again what you want to see.');
    const [, asked, three, from, notes, version, , more] = was, stop = new AbortController();
    this.busy.set(id, stop);
    let html: string | undefined;
    // by hand something can have changed in it meanwhile
    try { html = version && await this.html(id, version); } catch (e) { this.busy.delete(id); throw e; }
    this.run(id, asked, three, from && { ...from, html: html ?? from.html }, notes, version, stop, more);
  }
  /** Stops the round that is being drawn, and comes back when it is over. What was drawn of it stays. */
  async halt(id: string) { this.stop(id); await this.ends.get(id); }
  /** Comes back when nothing is being drawn, and says whether it came to its own end: nobody stopped it. */
  async rest(id: string) { const going = this.busy.get(id); await this.ends.get(id); return !going?.signal.aborted; }

  private async round(id: string, asked: string, three: boolean, from?: Sheet, notes: Note[] = [], version?: string, stop = new AbortController(), more?: { called: string; request?: string; said: Asked[]; better?: true }) {
    this.busy.set(id, stop);
    this.cut.delete(id);
    const looks = this.get(id).looks && three && !from ? this.get(id).rounds.flatMap((r) => (r.three ? r.versions.map((v) => v.name) : [])) : undefined;
    const round: Round = { id: randomUUID(), at: Date.now(), asked: looks ? (asked.includes(ON_BOARD) ? 'One design, from your board' : looks.length ? 'Three other looks' : 'Three looks') : more?.called || asked || (notes.length ? notes.map((n) => n.text).join(' · ') : 'Three more versions'), three, ...(looks && asked.includes(ON_BOARD) ? { one: true as const } : {}), ...(more?.request ? { request: more.request } : {}), ...(more?.better ? { better: true } : {}), ...(version ? { from: version, said: more?.said ?? [...notes.map((n) => ({ text: n.text, part: n.part, ...(n.like ? { shown: [n.like.take.join(', '), n.like.measured].filter(Boolean).join(': ') } : {}) })), ...(asked ? [{ text: asked }] : [])] satisfies Asked[] } : {}), versions: [] };
    const { why: _why, ...now } = this.get(id);
    this.set({ ...now, state: 'drawing', rounds: [...now.rounds, round] });
    let end: Partial<Drawing> = { state: 'ready' }, cant = '';
    try {
      const engine = now.looks && godotIn(now.project) ? await this.engine(now.project).catch(() => null) : null;
      const fonts = looks ? [] : await this.fonts(now.project).catch(() => []);
      const examples = looks ? await this.examples(now.project).catch(() => []) : [];
      await this.draw({
        ...(examples.length ? { examples } : {}),
        folder: now.project, fonts, ...(engine ? { engine: this.engineFor(id, engine, from) } : {}), shape: now.shape, ...(now.style ? { style: now.style } : {}), ...(now.own ? { own: now.own } : {}), words: asked, notes: await Promise.all(notes.map(async ({ part, at, text, like }) => ({ part, at, text, ...(like ? { like: { ...like, picture: like.file ? await this.picture(id, like.file) : null } } : {}) }))), three, stop, ...(from ? { from } : {}), ...(looks ? { looks } : {}),
        ...(more?.better && version ? { better: { seen: () => this.shots(id, version, now.shape, false, now.own) } } : {}),
        ...(this.presses && now.shape === 'screen' && (!engine || (looks && asked.includes(ON_BOARD)) || (from && isLive(from.html))) && (looks || more?.better || (from && isLive(from.html))) ? { press: (letter: string, parts: string[], phone: boolean, film?: Film) => this.presses!(id, this.get(id).rounds.at(-1)!.versions.find((v) => v.letter === letter)?.id ?? version!, parts, phone, film) } : {}),
        letters: (html) => withLetters(html, (bytes) => { if (!this.all.has(id)) throw Error('This drawing is gone.'); return this.keep(id, bytes, 'font/woff2'); }, this.web),
        // a change in one version keeps the rest as it is, so what they liked elsewhere has no part in it
        ...(three || !from ? { likes: this.likes(now, `${now.name} ${asked}`) } : {}),
        doing: (doing) => { if (this.all.has(id) && !stop.signal.aborted) this.set({ ...this.get(id), doing }); },
        show: async (s) => {
          if (stop.signal.aborted || !this.all.has(id)) throw Error('The person stopped this.');
          return this.shots(id, this.put(id, round.id, s).id, now.shape, now.shape in TIDY || /data-theme=['"]?dark/.test(s.html), now.own).catch((e: unknown) => {
            if (!(e instanceof Error) || e.message !== NO_3D) return [];
            cant = NO_3D;
            stop.abort();
            throw e;
          });
        },
      });
    } catch (e) {
      end = stop.signal.aborted ? { state: 'ready' } : { state: 'stopped', why: e instanceof Error ? e.message : 'It stopped halfway.' };
    }
    if (cant) end = { state: 'stopped', why: cant };
    if (end.state === 'stopped') this.cut.set(id, [id, asked, three, from, notes, version, undefined, more]);
    this.busy.delete(id);
    const d = this.all.get(id);
    if (!d) return;
    const { doing: _doing, ...rest } = d;
    const drawn = rest.rounds.find((r) => r.id === round.id)!.versions.length > 0;
    // notes that were done go; when nothing came of the round, they wait for the next try
    // a next round clears why this one stopped, so with looks that did come it is kept there
    if (drawn && three && end.why) rest.rounds = rest.rounds.map((r) => (r.id === round.id ? { ...r, missing: end.why! } : r));
    this.set({ ...rest, ...end, rounds: drawn ? rest.rounds : rest.rounds.filter((r) => r.id !== round.id), notes: drawn && end.state === 'ready' ? rest.notes.filter((n) => !notes.some((x) => x.id === n.id)) : rest.notes });
  }

  /** A version is replaced by its letter while its round is being drawn. */
  private put(id: string, round: string, s: Sheet): Version {
    const d = this.get(id);
    const old = d.rounds.find((r) => r.id === round)!.versions.find((v) => v.letter === s.letter);
    const v: Version = { id: old?.id ?? randomUUID(), letter: s.letter, name: s.name, idea: s.idea, stamp: (old?.stamp ?? 0) + 1 };
    // what the person changed in it by hand meanwhile stays one step back
    const byHand = old && this.before.get(old.id);
    if (byHand?.length) { this.before.set(v.id, [...byHand, readFileSync(this.file(id, v.id), 'utf8')].slice(-MOST_UNDO)); v.back = this.before.get(v.id)!.length; } else this.before.delete(v.id);
    const next = TIDY[d.shape]?.(s.html) ?? s.html;
    if (d.shape === 'video' || d.shape === 'music') for (const f of filesIn(readReel(next))) if (!existsSync(join(this.folder, id, f))) throw Error(`There is no file ${f}. Only the person can add one; leave the ones that are in it as they are.`);
    this.write(id, this.named(id, v.id), old ? keepLast(d.shape, next, readFileSync(this.file(id, v.id), 'utf8')) : next);
    this.set({ ...d, rounds: d.rounds.map((r) => (r.id === round ? { ...r, versions: old ? r.versions.map((x) => (x.id === v.id ? v : x)) : [...r.versions, v] } : r)) });
    return v;
  }

  stop(id: string) { this.busy.get(id)?.abort(); }
  /** They go on with this version, so it is the one that is shown. */
  pick(id: string, version: string) { this.version(id, version); if (this.get(id).picked !== version) this.set({ ...this.get(id), picked: version }); }

  drop(id: string) {
    this.get(id);
    // first, so nothing is half gone when this can't be written
    saveFile(join(this.folder, 'thrown.json'), JSON.stringify([...this.thrown, id].slice(-500)));
    this.stop(id);
    this.all.delete(id);
    this.thrown.add(id);
    rmSync(join(this.folder, id), { recursive: true, force: true });
  }

  note(id: string, n: Omit<Note, 'id'>) {
    this.version(id, n.version);
    const like = n.like && this.like(id, n.like);
    const text = String(n.text).trim().slice(0, 1000) || (like ? 'Make it like this.' : '');
    if (!text) return;
    const d = this.get(id);
    this.set({ ...d, notes: [...d.notes, { id: randomUUID(), version: n.version, part: String(n.part).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').replaceAll('"', "'").trim().slice(0, 80), at: n.at.map(Number), text, ...(like ? { like } : {}) }] });
  }
  /** What someone shows as an example, with only what belongs in it. */
  private like(id: string, l: Like): Like {
    // of a sound only what was measured is kept, so its file can be left out
    if (l.file && (!KEPT.test(l.file) || !existsSync(join(this.folder, id, l.file)))) throw Error('What you showed isn’t there anymore. Add it again.');
    const line = (t: unknown, most: number) => String(t).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most);
    return { file: l.file, name: line(l.name, 80), take: l.take.slice(0, 8).map((t) => line(t, 40)), measured: line(l.measured, 400) };
  }
  /** Null for what isn't a picture: of a sound the agent only gets what was measured. */
  private async picture(id: string, address: string): Promise<Shot | null> {
    const { bytes, kind } = await this.kept(id, address.slice(2)).catch(() => { throw Error('What you showed isn’t there anymore. Remove that note and add it again.'); });
    return !kind.startsWith('image/') || kind.includes('svg') ? null : { data: bytes.toString('base64'), mimeType: kind };
  }
  unnote(id: string, note: string) { const d = this.get(id); this.set({ ...d, notes: d.notes.filter((n) => n.id !== note) }); }

  /** `stamp`: what the change was made on. When the version changed since, the change is refused, or it would put the old one back. */
  async edit(id: string, version: string, html: string, stamp?: number) {
    const was = readFileSync(this.file(id, version), 'utf8');
    const next = TIDY[this.get(id).shape]?.(html) ?? clean(html, MOST_OF_APP, isLive(was));
    if (stamp !== undefined && stamp !== this.version(id, version).stamp) throw Error('It was just changed by something else. Do that once more.');
    if (was === next) return;
    const stack = [...(this.before.get(version) ?? []), was].slice(-MOST_UNDO);
    this.before.set(version, stack);
    this.write(id, this.named(id, version), next);
    this.change(id, version, (v) => ({ ...v, back: stack.length, hand: { at: Date.now(), times: (v.hand?.times ?? 0) + 1 } }));
  }
  undo(id: string, version: string) {
    this.version(id, version);
    const stack = this.before.get(version) ?? [];
    const was = stack.pop();
    if (was === undefined) return;
    this.write(id, this.named(id, version), keepLast(this.get(id).shape, was, readFileSync(this.file(id, version), 'utf8')));
    this.change(id, version, ({ hand, ...v }) => ({ ...v, back: stack.length, stamp: v.stamp + 1, ...(hand && hand.times > 1 ? { hand: { ...hand, times: hand.times - 1 } } : {}) }));
  }
  private change(id: string, version: string, how: (v: Version) => Version) {
    const d = this.get(id);
    this.set({ ...d, rounds: d.rounds.map((r) => ({ ...r, versions: r.versions.map((v) => (v.id === version ? how(v) : v)) })) });
  }

  private set(d: Drawing) {
    const next = { ...d, at: Date.now() };
    this.all.set(d.id, next);
    this.write(d.id, 'drawing.json', JSON.stringify(next, null, 2));
    this.changed(next);
  }
  private write(id: string, name: string, text: string) {
    saveFile(join(this.folder, id, name), text);
  }
}
