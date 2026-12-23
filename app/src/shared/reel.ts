/**
 * A video or a piece of music as a file of plain data: tracks under each other, with clips on them. Nothing in it can run.
 * Times are in seconds from the start; inside a piece of music they are in beats. The words of a clip only count on its own kind of track.
 */
export type TrackKind = 'picture' | 'title' | 'music' | 'sound';
export type Frame = 'wide' | 'tall' | 'square';
export type Instrument = 'drums' | 'bass' | 'piano' | 'harp' | 'guitar' | 'strings' | 'pad' | 'flute' | 'lead' | 'bell' | 'chip';
export type Noise = 'wind' | 'rain' | 'water' | 'fire' | 'hum' | 'birds' | 'steps' | 'heart' | 'whoosh' | 'riser' | 'boom' | 'hit' | 'click' | 'chime' | 'drop';
export type Motion = 'still' | 'closer' | 'away' | 'left' | 'right';
export type Spot = 'top' | 'middle' | 'bottom';
export type Letters = 'small' | 'medium' | 'big';

interface Base {
  id: number; name: string; from: number; to: number;
  /** Where in its own film, sound or music it starts. */
  skip: number;
  /** How long it takes to come in and to go. */
  fadeIn: number; fadeOut: number;
  loud: number;
}
/** A drawn shot of this reel, or a picture or film of the person's own. */
export interface PictureClip extends Base { shot: string | null; file: string | null; move: Motion }
export interface TitleClip extends Base { text: string; place: Spot; size: Letters; colour: string }
/** `notes`: played again every `every` beats until the clip ends. Or a sound file of the person's own. */
export interface MusicClip extends Base { notes: string; every: number; file: string | null }
/** `pitch`: 1 is natural, 2 twice as high. `whole`: this is a piece cut out of a sound that was so long, so it keeps sounding like that piece. */
export interface SoundClip extends Base { sound: Noise | null; pitch: number; file: string | null; whole?: number }
export type Clip = PictureClip | TitleClip | MusicClip | SoundClip;

/** `side`: -1 is left, 1 is right. `room`: how much echo. */
interface TrackBase { id: number; name: string; on: boolean; loud: number; side: number; room: number }
export type Track =
  | TrackBase & { kind: 'picture'; clips: PictureClip[] }
  | TrackBase & { kind: 'title'; clips: TitleClip[] }
  | TrackBase & { kind: 'music'; instrument: Instrument; clips: MusicClip[] }
  | TrackBase & { kind: 'sound'; clips: SoundClip[] };
export interface Reel {
  long: number;
  /** Beats a minute. */
  tempo: number;
  /** Null: only something to hear. */
  frame: Frame | null;
  /** The letters of the titles, by name. Empty: plain ones. */
  letters: string;
  /** Drawn pictures, each one SVG that may move. */
  shots: Record<string, string>;
  tracks: Track[];
  /** The highest number a track or clip ever had here. Notes hang on it, so it isn't given twice. */
  last: number;
}

export const INSTRUMENTS: Instrument[] = ['drums', 'bass', 'piano', 'harp', 'guitar', 'strings', 'pad', 'flute', 'lead', 'bell', 'chip'];
export const NOISES: Noise[] = ['wind', 'rain', 'water', 'fire', 'hum', 'birds', 'steps', 'heart', 'whoosh', 'riser', 'boom', 'hit', 'click', 'chime', 'drop'];
export const DRUMS = ['kick', 'snare', 'clap', 'hat', 'open', 'tom', 'shaker', 'cymbal'] as const;
export const MOTIONS: Motion[] = ['still', 'closer', 'away', 'left', 'right'];
export const FRAMES: Record<Frame, { width: number; height: number }> = { wide: { width: 1920, height: 1080 }, tall: { width: 1080, height: 1920 }, square: { width: 1080, height: 1080 } };
export const LONGEST = 180;
const MOST = { tracks: 14, clips: 200, shots: 24, notes: 600, played: 6000, drawn: 1500, shot: 40_000, /** Shapes in one shot, with each copy counted. */ shapes: 8000, /** How often the rules of its style may be laid beside its shapes. */ matched: 200_000, /** Seconds of different notes on one track, and on all. */ sung: [400, 2500], /** Seconds of notes one after the other. */ laid: 30_000, text: 400_000 };
/** The shortest a clip can be. */
export const SHORTEST = 0.1;

type Any = Record<string, unknown>;
const wrong = (where: string, what: string): never => { throw Error(`${where}: ${what}`); };
const object = (v: unknown, where: string): Any => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Any : wrong(where, 'should be an object'));
function number(v: unknown, where: string, min: number, max: number, otherwise?: number): number {
  if (v === undefined && otherwise !== undefined) return otherwise;
  return typeof v === 'number' && v >= min && v <= max ? round(v) : wrong(where, `should be a number from ${min} to ${max}`);
}
const round = (n: number) => Math.round(n * 1000) / 1000;
/** One line without control characters: these words are shown to the person. */
function words(v: unknown, where: string, most: number, otherwise?: string): string {
  const said = typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most) : '';
  return said || (otherwise ?? wrong(where, 'should be a few words'));
}
const one = <T extends string>(v: unknown, where: string, all: readonly T[], otherwise?: T): T => (v === undefined && otherwise ? otherwise : all.find((x) => x === v) ?? wrong(where, `should be one of ${all.join(', ')}`));
function list(v: unknown, where: string, most: number): Any[] {
  if (!Array.isArray(v)) return wrong(where, 'should be a list');
  if (v.length > most) wrong(where, `holds more than ${most}`);
  return v.map((x, i) => object(x, `${where}[${i}]`));
}

/** One note: the beat it starts on, what is played (one name, or several together), how many beats, and how loud. */
export interface Played { at: number; what: string[]; long: number; loud: number }
const NOTE = /^([A-G])([#b]?)(-?\d)$/;
const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** How many times a second a note swings: A4 is 440. */
export function pitchOf(name: string): number {
  const [, letter, bend, octave] = NOTE.exec(name) ?? wrong('notes', `"${name.slice(0, 20)}" is not a note like A3 or F#4`);
  return 440 * 2 ** ((STEP[letter!]! + (bend === '#' ? 1 : bend === 'b' ? -1 : 0) + 12 * (Number(octave) - 4) - 9) / 12);
}
/** "0 A2 1, 1.5 C3+E3 0.5 0.7": beat, note, beats long, loudness. A drum needs only its beat and its name. */
export function readNotes(text: string, drums: boolean, where = 'notes'): Played[] {
  const all = text.split(',').map((x) => x.trim()).filter(Boolean);
  if (all.length > MOST.notes) wrong(where, `holds more than ${MOST.notes}; let a pattern come back with "every"`);
  return all.map((x) => {
    const [at, names = '', long, loud, ...rest] = x.split(/\s+/);
    const say = (what: string) => wrong(where, `"${x.slice(0, 40)}" ${what}`);
    if (rest.length) say('has too many words: beat, note, beats long, loudness');
    const n = (v: string | undefined, min: number, max: number, otherwise?: number) => { if (v === undefined && otherwise !== undefined) return otherwise; const k = Number(v); return v !== undefined && Number.isFinite(k) && k >= min && k <= max ? k : say(`needs a number from ${min} to ${max} where it says ${v ?? 'nothing'}`); };
    const what = names.split('+');
    if (what.length > 8) say('plays more than 8 at once');
    for (const w of what) if (drums ? !(DRUMS as readonly string[]).includes(w) : !NOTE.test(w)) say(drums ? `: drums are ${DRUMS.join(', ')}` : 'needs a note like A3 or F#4');
    return { at: n(at, 0, 2000), what, long: n(long, 0.02, 64, drums ? 0.25 : 1), loud: n(loud, 0, 1, 0.8) };
  });
}

/** What a shot can be made of. Anything else could be a page in disguise, and a page can reach the web. */
const TAGS = new Set(['svg', 'g', 'defs', 'symbol', 'use', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textPath', 'title', 'desc', 'style', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'marker', 'filter', 'animate', 'animateTransform', 'animateMotion', 'mpath', 'set']);
const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[a-zA-Z_][\w:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g;
const NAMED = /^(?:xmlns(?::xlink)?|xlink:\w+|xml:(?:space|lang)|[^:]+)$/, ID = /^[\w.-]+$/;
const SVG = 'http://www.w3.org/2000/svg', XLINK = 'http://www.w3.org/1999/xlink';
/** What goes on to everything inside: how a shape is filled and marked, and the values of a style. */
const PASSED_ON = /fill|stroke|marker|--/;
interface Drawn { tag: string; id: string; classes: string[]; uses: string[]; holds: Drawn[]; corners: number; all?: number }
const refs = (s: string) => [...s.matchAll(/url\(\s*["']?#([\w.-]+)["']?\s*\)/gi)].map((m) => m[1]!);

/** The text without what stands between these two signs. One that is never closed stays. */
function without(s: string, open: string, close: string, instead = ''): string {
  let out = '', at = 0;
  for (;;) {
    const from = s.indexOf(open, at), to = from < 0 ? -1 : s.indexOf(close, from + open.length);
    if (to < 0) return out + s.slice(at);
    out += s.slice(at, from) + instead;
    at = to + close.length;
  }
}
/** The shapes a rule can be for, looking only at the last word of each selector. When that says too little, it is for all. */
function drawnBy(rule: string, every: Drawn[]): Drawn[] {
  const whom = rule.replaceAll('&gt;', '>');
  // a rule inside another one, or a value between quotes, can't be read by its last word
  if (/[(;"'&]/.test(whom)) return every;
  const hit = new Set<Drawn>(), tags = new Set<string>(), classes = new Set<string>(), ids = new Set<string>();
  for (const one of whom.split(',')) {
    const last = one.trim().split(/[\s>+~]+/).at(-1)!.replace(/:.*|\[.*/s, '');
    // another alphabet, a namespace or a percentage: what isn't read whole could be found too little
    if (!last || /[^\w.#-]/.test(last) || /^(?:from|to)$/.test(last)) return every;
    // one name of it is enough to look for: that finds a few too many and never too few
    const id = /#([\w-]+)/.exec(last)?.[1], cls = /\.([\w-]+)/.exec(last)?.[1], tag = /^[a-zA-Z][\w-]*/.exec(last)?.[0];
    if (id) ids.add(id); else if (cls) classes.add(cls); else if (tag) tags.add(tag); else return every;
  }
  for (const d of every) if (tags.has(d.tag) || ids.has(d.id) || d.classes.some((c) => classes.has(c))) hit.add(d);
  return [...hit];
}

/** A drawn shot: one SVG where nothing runs and nothing is fetched. The page that shows it reads it as XML, so it has to be whole. */
function shot(v: unknown, where: string): string {
  if (typeof v !== 'string') return wrong(where, 'should be the text of one SVG');
  if (v.length > 2 * MOST.shot) wrong(where, `is bigger than ${MOST.shot} characters`);
  let still = v.trim().replace(/^<\?xml[^>]*>\s*/, '');
  still = without(still, '<!--', '-->');
  if (!/^<svg[\s>]/.test(still) || !/<\/svg>$/.test(still)) wrong(where, 'should start with <svg and end with </svg>');
  const fetches = () => wrong(where, 'can’t start something or fetch something');
  if (/@import/i.test(still)) fetches();
  if ((still.match(/url\(/gi) ?? []).length !== refs(still).length) wrong(where, 'can only use url(#name) for something in the same shot, with letters, digits, - and _ in the name');
  if (/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\]\]>/.test(still)) wrong(where, 'holds a sign that can’t be in XML');
  const and = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);).{0,12}/i.exec(still);
  if (and) wrong(where, `"${and[0]}" should be written with &amp;`);
  const root: Drawn = { tag: '', id: '', classes: [], uses: [], holds: [], corners: 0 }, open = [root], every: Drawn[] = [], named = new Map<string, Drawn>();
  /** What anything in it may be drawn with. */
  const everywhere = new Set<string>();
  const rest = still.replace(TAG, (_, close: string, tag: string, given: string, self: string) => {
    if (!TAGS.has(tag) && !/^fe[A-Z][A-Za-z]*$/.test(tag) || tag === 'feImage') wrong(where, `can’t hold <${tag}>`);
    if (close) { const was = open.length > 1 ? open.pop()!.tag : 'nothing'; if (was !== tag || given || self) wrong(where, `</${tag}> closes <${was}>`); return ''; }
    if (/&#|\\/.test(given)) wrong(where, `<${tag}> can’t have a sign written as a code in its values`);
    const made: Drawn = { tag, id: '', classes: [], uses: [], holds: [], corners: 0 }, has = new Set<string>();
    for (const [, name = '', a, b] of given.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const value = (a ?? b ?? '').trim(), plain = name.toLowerCase();
      if (has.has(name)) wrong(where, `<${tag}> has "${name}" twice`);
      has.add(name);
      if (plain.startsWith('on') || (plain === 'attributename' && /href|^on|^(?:id|class)$/i.test(value)) || (plain === 'xmlns' && value !== SVG) || (plain === 'xmlns:xlink' && value !== XLINK)) fetches();
      if (!NAMED.test(name)) wrong(where, `"${name}" is not known in SVG`);
      if (plain === 'href' || plain === 'xlink:href') { if (!value.startsWith('#') || !ID.test(value.slice(1))) fetches(); made.uses.push(value.slice(1)); }
      const drawnWith = refs(value);
      made.uses.push(...drawnWith);
      if (PASSED_ON.test(plain === 'style' ? value : plain) && (!self || tag === 'use')) for (const id of drawnWith) everywhere.add(id);
      if (plain === 'd' || plain === 'points') made.corners = value.replace(/[^a-z\d]/gi, '').length;
      if (plain === 'class') made.classes = value.split(/\s+/);
      if (plain === 'id') {
        if (!ID.test(value)) wrong(where, `the id "${value.slice(0, 30)}" should be letters, digits, - and _`);
        if (named.has(value)) wrong(where, `has the id "${value.slice(0, 30)}" twice`);
        named.set(value, made); made.id = value;
      }
    }
    open.at(-1)!.holds.push(made);
    every.push(made);
    if (!self) open.push(made);
    return '';
  });
  if (open.length > 1) wrong(where, `<${open.at(-1)!.tag}> is never closed`);
  const odd = /<.{0,30}/s.exec(rest);
  if (odd) wrong(where, `has a tag that isn’t written right, at "${odd[0]}": each value stands between quotes`);
  for (const [, dec, hex] of rest.matchAll(/&#(?:(\d+)|x([\da-f]+));/gi)) { const n = dec ? Number(dec) : parseInt(hex!, 16); if (!(n === 9 || n === 10 || n === 13 || (n >= 32 && n < 0xd800) || (n >= 0xe000 && n <= 0x10ffff && n !== 0xfffe && n !== 0xffff))) wrong(where, 'holds a sign that can’t be in XML'); }
  // a few words can stand for thousands of shapes when a copy holds copies, so each is counted as often as it is drawn
  const css = without([...still.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]!).join('\n'), '/*', '*/', ' ');
  if (/&#|\\/.test(css)) wrong(where, 'its style can’t have a sign written as a code');
  const bits = css.split(/([{}])/);
  let loose = '', matched = 0;
  for (let i = 0; i < bits.length; i += 2) {
    // a rule is what stands between two brackets without another in between; around it can stand an @media
    if (bits[i + 1] !== '{' || bits[i + 3] !== '}') { loose += `${bits[i]}\n`; continue; }
    const whom = bits[i]!, how = bits[i + 2]!, ids = [...new Set(refs(how))];
    loose += `${whom}\n`;
    i += 2;
    if (!ids.length) continue;
    const hit = drawnBy(whom, every);
    // a long list of rules may not hold the program up: counting is done where the person works too
    if ((matched += hit.length * ids.length) > MOST.matched) wrong(where, 'has a style with url(#name) for too many shapes: put the mask, pattern or filter on one group around them');
    for (const d of hit) d.uses.push(...ids);
    if (PASSED_ON.test(how) && hit.some((d) => d.holds.length || d.tag === 'use')) for (const id of ids) everywhere.add(id);
  }
  for (const id of refs(loose)) everywhere.add(id);
  const count = (d: Drawn): number => {
    if (d.all !== undefined) return d.all;
    d.all = 0;
    let all = 1;
    for (const x of d.holds) if ((all += count(x)) > MOST.shapes) return (d.all = all);
    // a marker is drawn at each corner
    for (const id of d.tag ? new Set([...d.uses, ...everywhere]) : []) { const to = named.get(id); if (to && !/Gradient$/.test(to.tag)) all += count(to) * (to.tag === 'marker' ? Math.max(1, d.corners) : 1); if (all > MOST.shapes) break; }
    // past the limit the rest makes no difference
    return (d.all = all);
  };
  if (count(root) > MOST.shapes) wrong(where, `draws more than ${MOST.shapes} shapes, counting every copy, and every corner that has a marker`);
  if (!/^<svg[^>]*\sviewBox\s*=/.test(still)) wrong(where, 'needs a viewBox');
  if (!/^<svg[^>]*\sxmlns\s*=/.test(still)) still = still.replace('<svg', `<svg xmlns="${SVG}"`);
  if (/\sxlink:/.test(still) && !/^<svg[^>]*\sxmlns:xlink\s*=/.test(still)) still = still.replace('<svg', `<svg xmlns:xlink="${XLINK}"`);
  return still.length > MOST.shot ? wrong(where, `is bigger than ${MOST.shot} characters`) : still;
}

const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/i;
/** What Studio.keep gives: a file of the person's own that stands beside the drawing. */
const FILE = /^a\/[\da-f]{16}\.(\w+)$/;
export const isFilm = (file: string) => /\.(mp4|webm|mov)$/.test(file);
const HEARD = /\.(mp3|wav|ogg|m4a|flac)$/, SEEN = /\.(png|jpg|webp|gif|avif|svg|mp4|webm|mov)$/;
const fileOf = (v: unknown, where: string, kind: RegExp): string | null => (v === undefined || v === null ? null : typeof v === 'string' && FILE.test(v) && kind.test(v) ? v : wrong(where, 'should be a file of the person’s own that is already in it'));

/** Reads a reel and keeps only what belongs in one. What is wrong is said with its place, so an agent can repair it. */
export function readReel(text: string): Reel {
  if (text.length > MOST.text) throw Error('This is too big. Use a shot or a pattern more than once instead of writing it again.');
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (e) { throw Error(`This is not JSON: ${(e as Error).message}`); }
  const r = object(raw, 'reel');
  const long = number(r.long, 'long', 1, LONGEST), tempo = number(r.tempo, 'tempo', 40, 220, 100);
  const frame = r.frame === null || r.frame === undefined ? null : one(r.frame, 'frame', ['wide', 'tall', 'square'] as const);
  const drawn = Object.entries(object(r.shots ?? {}, 'shots'));
  if (drawn.length > MOST.shots) wrong('shots', `holds more than ${MOST.shots}`);
  const shots = Object.fromEntries(drawn.map(([k, v]) => [KEY.test(k) ? k : wrong('shots', `the name "${k.slice(0, 40)}" should be letters, digits and hyphens`), shot(v, `shots.${k}`)]));
  const ids = new Set<number>();
  const id = (v: unknown, where: string) => { const n = number(v, where, 1, 2e6); if (!Number.isInteger(n) || ids.has(n)) wrong(where, 'should be a whole number that nothing else in it has'); ids.add(n); return n; };
  let played = 0, seconds = 0, laid = 0, sung = 0;
  const tracks = list(r.tracks, 'tracks', MOST.tracks).map((t, i): Track => {
    const at = `tracks[${i}]`, kind = one(t.kind, `${at}.kind`, ['picture', 'title', 'music', 'sound'] as const);
    if (!frame && (kind === 'picture' || kind === 'title')) wrong(`${at}.kind`, 'needs a frame, because it can be seen');
    const same = { id: id(t.id, `${at}.id`), name: words(t.name, `${at}.name`, 40), on: t.on !== false, loud: number(t.loud, `${at}.loud`, 0, 2, 1), side: number(t.side, `${at}.side`, -1, 1, 0), room: number(t.room, `${at}.room`, 0, 1, kind === 'music' ? 0.2 : 0) };
    const drawn = new Set<string>(), notes = new Set<string>();
    let own = 0;
    const instrument = kind === 'music' ? one(t.instrument, `${at}.instrument`, INSTRUMENTS, 'piano') : 'piano';
    const clips = list(t.clips, `${at}.clips`, MOST.clips).map((c, j) => {
      const w = `${at}.clips[${j}]`, from = number(c.from, `${w}.from`, 0, long), to = Math.min(long, number(c.to, `${w}.to`, 0, LONGEST));
      if (to - from < SHORTEST - 1e-6) wrong(`${w}.to`, `should be at least ${SHORTEST} s after "from", and before the end at ${long}`);
      const base = (name: string): Base => ({ id: id(c.id, `${w}.id`), name: words(c.name, `${w}.name`, 60, name), from, to, skip: number(c.skip, `${w}.skip`, 0, 3600, 0), fadeIn: number(c.fadeIn, `${w}.fadeIn`, 0, 30, kind === 'title' ? 0.4 : 0), fadeOut: number(c.fadeOut, `${w}.fadeOut`, 0, 30, kind === 'title' ? 0.4 : 0), loud: number(c.loud, `${w}.loud`, 0, 2, 1) });
      if (kind === 'picture') {
        const file = fileOf(c.file, `${w}.file`, SEEN), name = c.shot;
        if (!file && !(typeof name === 'string' && Object.hasOwn(shots, name))) wrong(`${w}.shot`, `there is no shot "${String(name).slice(0, 40)}"`);
        return { ...base('Shot'), shot: file ? null : name as string, file, move: one(c.move, `${w}.move`, MOTIONS, 'still') } satisfies PictureClip;
      }
      if (kind === 'title') {
        const said = words(c.text, `${w}.text`, 160);
        return { ...base(said.slice(0, 60)), text: said, place: one(c.place, `${w}.place`, ['top', 'middle', 'bottom'] as const, 'middle'), size: one(c.size, `${w}.size`, ['small', 'medium', 'big'] as const, 'medium'), colour: typeof c.colour === 'string' && /^#[\da-f]{6}$/i.test(c.colour) ? c.colour.toLowerCase() : c.colour === undefined ? '#ffffff' : wrong(`${w}.colour`, 'should be a colour like #ffffff') } satisfies TitleClip;
      }
      if (kind === 'music') {
        const file = fileOf(c.file, `${w}.file`, HEARD), text = typeof c.notes === 'string' ? c.notes.replace(/\s+/g, ' ').trim() : '';
        const all = readNotes(text, instrument === 'drums', `${w}.notes`);
        if (!file && !all.length) wrong(`${w}.notes`, 'should hold notes, like "0 A2 1, 1 C3 1"');
        const every = number(c.every, `${w}.every`, 0, 2000, 0);
        if (every && every < 0.25) wrong(`${w}.every`, 'should be 0 or at least 0.25 beats');
        const times = every ? Math.ceil(((to - from) * tempo) / 60 / every) : 1, lasts = (x: (typeof all)[number]) => (instrument === 'drums' ? 2 : (x.long * 60) / tempo + 1);
        played += all.reduce((n, x) => n + x.what.length, 0) * times;
        laid += all.reduce((n, x) => n + x.what.length * Math.min(lasts(x), to - from), 0) * times;
        for (const x of all) for (const what of x.what) { const key = instrument === 'drums' ? what : `${what} ${x.long}`; if (!notes.has(key)) { notes.add(key); own += lasts(x); } }
        return { ...base('Music'), notes: text, every, file } satisfies MusicClip;
      }
      const file = fileOf(c.file, `${w}.file`, HEARD), sound = file ? null : one(c.sound, `${w}.sound`, NOISES);
      const pitch = number(c.pitch, `${w}.pitch`, 0.25, 4, 1), whole = file ? 0 : number(c.whole, `${w}.whole`, 0, 2 * LONGEST, 0), same = base(sound ? sound[0]!.toUpperCase() + sound.slice(1) : 'Sound');
      if (sound) {
        if (same.skip > 2 * LONGEST) wrong(`${w}.skip`, `should be at most ${2 * LONGEST} for a sound`);
        // pieces of one sound are made once
        const long = Math.max(whole, same.skip + to - from), key = `${sound} ${pitch} ${long}`;
        if (!drawn.has(key)) { drawn.add(key); seconds += long; }
      }
      return { ...same, sound, pitch, file, ...(whole ? { whole } : {}) } satisfies SoundClip;
    });
    if (own > MOST.sung[0]!) wrong(`${at}.clips`, `hold more than ${MOST.sung[0]} s of different notes: make long notes shorter, or use fewer lengths`);
    sung += own;
    return { ...same, kind, ...(kind === 'music' ? { instrument } : {}), clips: clips.sort((a, b) => a.from - b.from) } as Track;
  });
  if (!tracks.length) wrong('tracks', 'needs at least one track');
  if (tracks.reduce((n, t) => n + t.clips.length, 0) > MOST.clips) wrong('tracks', `hold more than ${MOST.clips} clips together`);
  if (played > MOST.played) wrong('tracks', `play more than ${MOST.played} notes together`);
  if (sung > MOST.sung[1]! || laid > MOST.laid) wrong('tracks', 'hold too many long notes together: make them shorter');
  if (seconds > MOST.drawn) wrong('tracks', `make more than ${MOST.drawn} s of sounds together`);
  const letters = typeof r.letters === 'string' ? r.letters.replace(/[^\p{L}\p{N} -]/gu, '').trim().slice(0, 60) : '';
  return { long, tempo, frame, letters, shots, tracks, last: Math.max(number(r.last, 'last', 0, 2e6, 0), ...ids) };
}
/** Each clip on a line of its own, so a person or an agent can read it and change one. */
export function writeReel(r: Reel): string {
  const { shots, tracks, ...rest } = r;
  const line = (v: unknown) => JSON.stringify(v);
  const text = `{\n${Object.entries(rest).map(([k, v]) => ` ${line(k)}: ${line(v)},`).join('\n')}\n "shots": {${Object.entries(shots).map(([k, v]) => `\n  ${line(k)}: ${line(v)}`).join(',')}\n },\n "tracks": [${tracks.map(({ clips, ...t }) => `\n  {${line(t).slice(1, -1)}, "clips": [${clips.map((c) => `\n   ${line(c)}`).join(',')}\n  ]}`).join(',')}\n ]\n}`;
  if (text.length > MOST.text) throw Error('This is too big. Use a shot or a pattern more than once instead of writing it again.');
  return text;
}
export const tidyReel = (text: string) => writeReel(readReel(text));

/** Where the person points: seconds of one track. With `clip` it is that whole clip. */
export interface Place { track: number; from: number; to: number; clip?: number }
type Set = Partial<Pick<Base, 'name' | 'fadeIn' | 'fadeOut' | 'loud'> & Pick<PictureClip, 'move'> & Pick<TitleClip, 'text' | 'place' | 'size' | 'colour'> & Pick<SoundClip, 'pitch'>>;
/** What a person changes by hand. On a few seconds, the clips there are cut at the edges and only the middle changes. */
export type ReelAct =
  | { do: 'loud'; at: Place; by: number }
  | { do: 'shift'; at: Place; by: number }
  | { do: 'copy' | 'remove'; at: Place }
  | { do: 'set'; clip: number; set: Set }
  | { do: 'trim'; clip: number; from?: number; to?: number }
  | { do: 'track'; track: number; set: Partial<Pick<TrackBase, 'name' | 'on' | 'loud' | 'side' | 'room'> & { instrument: Instrument }> }
  | { do: 'title'; at: number; text: string }
  | { do: 'noise'; at: number; sound: Noise }
  | { do: 'file'; at: number; file: string; name: string; long: number };

export const clipOf = (r: Reel, id: number | undefined): { track: Track; clip: Clip } | null => { for (const track of r.tracks) for (const clip of track.clips) if (clip.id === id) return { track, clip }; return null; };
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The files of the person's own that are in it. */
export const filesIn = (r: Reel) => [...new Set(r.tracks.flatMap((t) => t.clips.flatMap((c) => ('file' in c && c.file ? [c.file] : []))))];

/** The reel after one change by hand. The one it was stays as it is. `chosen`: what the person points at afterwards. */
export function changeReel(r: Reel, a: ReelAct): { reel: Reel; chosen: Place | null } {
  const next = structuredClone(r);
  const id = () => ++next.last;
  const placeOf = (t: Track, c: Clip): Place => ({ track: t.id, from: c.from, to: c.to, clip: c.id });
  const done = (chosen: Place | null) => { for (const t of next.tracks) t.clips.sort((x, y) => x.from - y.from); return { reel: readReel(writeReel(next)), chosen }; };
  /** What is cut off at the front is skipped. A film or sound of the person's own can't start before its beginning. */
  const start = (c: Clip, from: number) => {
    if ('text' in c || ('shot' in c && c.file && !isFilm(c.file))) { c.from = from; return; }
    const skip = c.skip + from - c.from, whole = 'notes' in c && !c.file ? (c.every * 60) / r.tempo : 0;
    if (skip >= 0) { c.from = from; c.skip = skip; } else if (c.file) { c.from -= c.skip; c.skip = 0; } else { c.from = from; c.skip = whole ? ((skip % whole) + whole) % whole : 0; }
  };
  /** The clips between two moments, cut loose from what is around them. */
  const cut = (t: Track, from: number, to: number): Clip[] => {
    const clips = t.clips as Clip[];
    for (const at of [from, to]) {
      for (const c of [...clips]) {
        if (at - c.from < SHORTEST || c.to - at < SHORTEST) continue;
        if ('sound' in c && c.sound) c.whole = Math.max(c.whole ?? 0, c.skip + c.to - c.from);
        const after = { ...c, id: id(), fadeIn: 0 };
        start(after, at);
        c.to = at; c.fadeOut = 0;
        clips.push(after);
      }
    }
    return clips.filter((c) => c.from >= from - SHORTEST && c.to <= to + SHORTEST && Math.min(c.to, to) - Math.max(c.from, from) > 0.001);
  };
  const pointed = (at: Place) => {
    const t = next.tracks.find((x) => x.id === at.track) ?? wrong('track', 'this isn’t there anymore');
    const clips = t.clips as Clip[];
    return { t, clips, those: at.clip === undefined ? cut(t, at.from, at.to) : clips.filter((c) => c.id === at.clip) };
  };
  /** The track of this kind that is on and has room at that moment, or a new one. A new picture lies on top of the others, so it is seen. */
  const free = (kind: 'title' | 'sound' | 'picture', from: number, to: number, name: string): Clip[] => {
    const has = next.tracks.find((t) => t.kind === kind && t.on && (t.clips as Clip[]).every((c) => c.to <= from || c.from >= to));
    if (has) return has.clips as Clip[];
    const made = { id: id(), name, on: true, loud: 1, side: 0, room: 0, kind, clips: [] } as Track;
    const after = kind === 'title' ? next.tracks.findLastIndex((t) => t.kind === 'picture') + 1 : kind === 'picture' ? 0 : next.tracks.length;
    next.tracks.splice(after, 0, made);
    return made.clips as Clip[];
  };
  const base = (name: string, from: number, to: number): Base => ({ id: id(), name, from, to, skip: 0, fadeIn: 0, fadeOut: 0, loud: 1 });
  const add = (kind: 'title' | 'sound' | 'picture', c: Clip, name: string) => { const to = free(kind, c.from, c.to, name); to.push(c); return done(placeOf(next.tracks.find((t) => t.clips === to)!, c)); };
  const from = 'at' in a && typeof a.at === 'number' ? round(clamp(a.at, 0, r.long - 0.5)) : 0;

  switch (a.do) {
    case 'loud': { const { t, those } = pointed(a.at); for (const c of those) c.loud = clamp(c.loud * a.by, 0.05, 2); return done(those.length === 1 ? placeOf(t, those[0]!) : a.at); }
    case 'shift': {
      const { those } = pointed(a.at);
      if (!those.length) return { reel: r, chosen: a.at };
      const by = clamp(a.by, -Math.min(...those.map((c) => c.from)), r.long - Math.max(...those.map((c) => c.to)));
      for (const c of those) { c.from += by; c.to += by; }
      return done({ ...a.at, from: round(a.at.from + by), to: round(a.at.to + by) });
    }
    case 'copy': {
      const { clips, those } = pointed(a.at), long = a.at.to - a.at.from, room = r.long - a.at.to;
      if (room < SHORTEST) throw Error('There is no room after it. Make it all longer first, or move something.');
      for (const c of [...those]) { const c2 = { ...c, id: id(), from: c.from + long, to: Math.min(r.long, c.to + long) }; if (c2.to - c2.from >= SHORTEST) clips.push(c2); }
      return done(those.length === 1 ? placeOf(next.tracks.find((t) => t.id === a.at.track)!, clips.at(-1)!) : { track: a.at.track, from: a.at.to, to: a.at.to + Math.min(long, room) });
    }
    case 'remove': { const { t, those } = pointed(a.at); const gone = new Set(those.map((c) => c.id)); t.clips = (t.clips as Clip[]).filter((c) => !gone.has(c.id)) as never; return done(null); }
    case 'set': { const f = clipOf(next, a.clip); if (!f) return { reel: r, chosen: null }; Object.assign(f.clip, a.set); return done(placeOf(f.track, f.clip)); }
    case 'trim': {
      const f = clipOf(next, a.clip);
      if (!f) return { reel: r, chosen: null };
      if (a.from !== undefined) start(f.clip, clamp(a.from, 0, f.clip.to - SHORTEST));
      if (a.to !== undefined) f.clip.to = clamp(a.to, f.clip.from + SHORTEST, r.long);
      return done(placeOf(f.track, f.clip));
    }
    case 'track': {
      const t = next.tracks.find((x) => x.id === a.track);
      if (!t) return { reel: r, chosen: null };
      const { instrument, ...rest } = a.set;
      Object.assign(t, rest);
      // drums and notes are written in other words, so they can't take each other's place
      if (t.kind === 'music' && instrument && (t.instrument === 'drums') === (instrument === 'drums')) t.instrument = instrument;
      return done(null);
    }
    case 'title': return add('title', { ...base(a.text.slice(0, 60), from, Math.min(r.long, from + 3)), fadeIn: 0.4, fadeOut: 0.4, text: a.text, place: 'middle', size: 'medium', colour: '#ffffff' }, 'Titles');
    case 'noise': return add('sound', { ...base(a.sound[0]!.toUpperCase() + a.sound.slice(1), from, Math.min(r.long, from + 3)), sound: a.sound, pitch: 1, file: null }, a.sound[0]!.toUpperCase() + a.sound.slice(1));
    case 'file': {
      const to = Math.min(r.long, from + Math.max(SHORTEST, a.long));
      if (SEEN.test(a.file)) { if (!r.frame) throw Error('This is only music. A picture or film goes in a video.'); return add('picture', { ...base(a.name, from, to), shot: null, file: a.file, move: 'still' }, 'My own'); }
      return add('sound', { ...base(a.name, from, to), sound: null, pitch: 1, file: a.file }, a.name);
    }
  }
}

/** 75.5 seconds as 1:15.5 */
export function clock(s: number, fine = false): string {
  const t = fine ? Math.round(s * 10) / 10 : Math.floor(s + 0.001), m = Math.floor(t / 60), rest = t - m * 60;
  return `${m}:${(Number.isInteger(rest) ? String(rest) : rest.toFixed(1)).padStart(Number.isInteger(rest) ? 2 : 4, '0')}`;
}

/** The loudness of a track over the whole length, from 0 to 1, to draw it. */
export type Waves = Record<number, number[]>;
export const POINTS = 480;
/** What the page of a reel tells the window. */
export type ReelTold =
  | { cairvio: 'reel'; reel: Reel }
  | { cairvio: 'waves'; waves: Waves; missing: string[] }
  | { cairvio: 'broken'; file: string }
  | { cairvio: 'time'; at: number; playing: boolean }
  | { cairvio: 'sound'; /** The number it was asked with. */ nth: number; left: Float32Array; right: Float32Array; rate: number }
  | { cairvio: 'trouble'; why: string };
/** `only`: the tracks to hear, or all that are on. */
export type ReelDo =
  | { do: 'reel'; reel: Reel }
  | { do: 'play'; from?: number; to?: number }
  | { do: 'pause' }
  | { do: 'seek'; at: number }
  | { do: 'only'; tracks: number[] | null }
  | { do: 'sound'; tracks: number[] | null; nth: number };
