/**
 * The story of a game: scenes on a storyboard. A scene has its home in story/story.ink, in the language of Ink (inklestudios.com/ink),
 * so an editor made for that and the game itself read the same file. What this can't show in simple fields was written by hand, and stays exactly as it is.
 */
export interface Line { /** The fixed name of a character; empty for what is told between the lines. */ who: string; line: string; /** What the player reads as long as the name isn't known. */ as?: string }
export interface Way { label: string; /** The fixed name of the scene it leads to; END when the story ends there, and empty as long as it leads nowhere. */ to: string }
/** Where a choice leads that ends the story. */
export const END = 'END';
export interface Scene {
  key: string; title: string; place: string;
  /** What you hear, in words. `sound`: the fixed name of a sound that starts; `under`: of what goes on below it. */
  hear: string; sound: string; under: string;
  text: string; say: Line[]; go: Way[]; end: boolean;
  /** Lines with a # that Cairvio doesn't know. */
  tags?: string[];
  /** Written by hand with more of Ink than fits in these fields. Only looked at here, never written. */
  own?: true;
}
/** `mood`: how exciting it is, 1 to 5. `card`: its number on the board. `pic`: a drawing of it. */
/** `file`: the chapter it is in, a file beside story.ink. Without one it is in story.ink itself. */
export interface Placed extends Scene { file?: string; x: number; y: number; mood: number; card?: number; pic?: string }
export interface Person { key: string; name: string; who: string; talk: string; like: string; /** The art studio keeps something in its file too. */ looks?: true }
export interface Book { people: Person[]; rules: string[]; /** The answers to QUESTIONS. */ told: string[] }
export interface Tale extends Book { scenes: Placed[]; /** The other files of the story, in the order in which story.ink names them. */ chapters?: string[]; /** What it was read from. A change counts only on top of the same. */ mark: string; /** Names that something in the file has, so a new scene can't. */ taken: string[]; /** What is wrong with the files, in words for the person. */ odd?: string[]; /** Nobody began it yet. */ fresh?: true }
export const MOVED = 'The story changed somewhere else meanwhile. Here is how it is now. Undo puts yours back.';
export interface Direction { title: string; text: string; say: Line[]; feel: string }
export interface Loose { kind: 'lost' | 'stop' | 'open' | 'round' | 'knows' | 'stranger' | 'tags' | 'read'; at: string; title: string; text: string; who?: string }

export interface TaleApi {
  get(project: string): Promise<Tale>;
  /** Refused when the files changed since `tale` was read. */
  save(project: string, tale: Tale): Promise<Tale>;
  /** Three directions for a scene, or for what comes after it. No scene: for the first one. */
  three(project: string, key: string, after: boolean, wish: string): Promise<Direction[]>;
  mix(project: string, key: string, after: boolean, two: Direction[]): Promise<Direction>;
  /** An agent reads all of it for what Cairvio can't see by itself. */
  read(project: string): Promise<Loose[]>;
  /** Has a scene drawn, and gives the drawing. */
  draw(project: string, key: string): Promise<string>;
  /** Puts building this scene on the board, and gives the number of its card. */
  card(project: string, key: string): Promise<number>;
  /** The person leaves the page: what changed is committed. */
  leave(project: string): Promise<void>;
  /** How far the translations and the voices are. With `make` the lists for them are made or brought up to date first. */
  lines(project: string, make?: 'give' | 'voices', lang?: string): Promise<LinesNow>;
  /** Opens the folder with the lists. */
  linesFolder(project: string): Promise<void>;
}
/** What the plugin's lines.mjs says about the lines of the story. */
export interface LinesNow {
  /** How many texts there are, and how many never got a fixed name yet. */ lines: number; unnamed: number;
  /** Lines put together from pieces, which nobody can translate or speak as a whole. */ loose: { file: string; row: number; text: string }[];
  languages: { lang: string; done: number; todo: number; again: number; /** The names of lines where a value such as {coins} got lost. */ wrong: string[]; /** Its file is older than the story. */ behind: boolean }[];
  voices: { who: string; name: string; lines: number; there: number; missing: number; again: number }[];
  /** Where the recordings go, and those there that belong to no line. */ folder: string; strange: string[]; /** Lists for voices were made. */ started: boolean;
  /** The table that the game reads, and whether it is behind. */ table?: string; old?: boolean;
}

export const QUESTIONS: [ask: string, ideas: string[]][] = [
  ['What should the player feel at the end?', ['Warm, and a little sad', 'Proud', 'Curious about what comes next']],
  ['Who are you in this story?', ['Someone who just arrived', 'Someone everybody counts on', 'Someone with a secret']],
  ['How much may a choice change?', ['Only the way there', 'Which ending you get', 'Almost everything']],
];
export const MOODS = ['', 'Very calm', 'Calm', 'Awake', 'Tense', 'Heart beating'];

/** Words that mean something to Ink itself, or to these tags. */
const TAKEN = ['end', 'done', 'not', 'and', 'or', 'mod', 'has', 'hasnt', 'else', 'true', 'false', 'function', 'return', 'temp', 'ref', 'none', 'same', 'var', 'const', 'list', 'include', 'external', 'todo'];
/** The name all tools share: small letters, digits and _, never a digit first. Made once from the first title; after that only the title changes. */
export function fixed(title: string, taken: string[] = [], or = 'scene'): string {
  const base = title.normalize('NFKD').replace(/[\p{M}’']/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+/, '').slice(0, 40).replace(/_+$/, '').replace(/^(?=\d)/, 'n') || or;
  let name = base;
  for (let n = 2; taken.includes(name) || TAKEN.includes(name); n++) name = `${base}_${n}`;
  return name;
}

// Reading and writing Ink

/** Text as Ink takes it word for word. */
const safe = (t: string) => t.replace(/[ \t\r\n]+/g, ' ').replace(/^ | $/g, '').replace(/[\\#{}|<>~[\]]/g, '\\$&').replace(/\/(?=[/*])/g, '/\\').replace(/^(?:[-*+=]|INCLUDE|(?:VAR|CONST|LIST|EXTERNAL|TODO)\b)/, '\\$&');
const plain = (t: string) => t.replace(/\\(.)/g, '$1').replace(/^[ \t]+|[ \t]+$/g, '');
/** More than words: something Ink works out, or a line that goes on elsewhere. */
const clever = (t: string) => /[{}|<>~[\]#]|\/\/|\/\*/.test(t.replace(/\\./g, ' '));
const SPEAKS = /^([^\s:\\][^:\\]{0,39}):\s+(\S.*)$/;
const TAGS = ['scene', 'place', 'hear', 'sound', 'under'] as const;
/** Always the same five, also when there is nothing to say: InkForGodot 1.0 mixes them up when a scene has more of them than the one before it. */
const tagsOf = (s: Scene) => [`# scene: ${safe(s.title) || 'none'}`, `# place: ${safe(s.place) || 'none'}`, `# hear: ${safe(s.hear) || 'none'}`, `# sound: ${s.sound || 'none'}`, `# under: ${s.under || 'same'}`, ...(s.tags ?? []).map((t) => `# ${t}`)];

export function inkOf(s: Scene): string {
  const told = (l: string) => safe(l).replace(/^([^\s:\\][^:\\]{0,39}):(?=\s)/, '$1\\:');
  const ways = s.go.filter((g) => g.to || g.label.trim());
  return [`=== ${s.key} ===`, ...tagsOf(s), ...s.text.split('\n').map(told).filter(Boolean),
    ...s.say.filter((l) => l.line.trim()).map((l) => (l.who ? `${l.who}: ${safe(l.line)}${l.as?.trim() ? ` # as: ${safe(l.as)}` : ''}` : told(l.line))),
    ...ways.map(({ label, to }) => (ways.length > 1 || label.trim() ? `+ [${safe(label) || 'Go on'}]${to ? ` -> ${to}` : ''}` : `-> ${to}`)),
    ...(s.end && !ways.length ? ['-> END'] : [])].join('\n');
}

/** One scene as it stands in the file. `people`: the fixed names of the characters, to know who speaks. */
function sceneOf(raw: string, key: string, simple: boolean, people: string[]): Scene {
  const s: Scene = { key, title: '', place: '', hear: '', sound: '', under: '', text: '', say: [], go: [], end: false }, more: string[] = [], text: string[] = [];
  const had = new Set<string>(), parts = new Set([...raw.matchAll(/^\s*=\s*([\p{L}\p{N}_]+)/gmu)].map((m) => m[1]!));
  let own = !simple, at: 'tags' | 'words' | 'ways' = 'tags';
  for (const line of raw.split('\n').slice(1).map((l) => l.trim()).filter(Boolean)) {
    const tag = at === 'tags' ? /^#\s*(.*)$/.exec(line)?.[1] : undefined;
    if (tag !== undefined) {
      const [, name, value] = /^(\w+):\s*(.*)$/.exec(tag) ?? [], known = TAGS.find((t) => t === name);
      if (clever(tag) || (known && had.has(known)) || (/^(?:sound|under)$/.test(known ?? '') && !/^[a-z][a-z0-9_]*$/.test(value!))) own = true;
      if (known) had.add(known);
      if (known) s[known === 'scene' ? 'title' : known] = value === 'none' && known !== 'scene' && known !== 'under' || (known === 'under' && value === 'same') ? '' : plain(value!); else more.push(tag);
      continue;
    }
    const [, label, to = ''] = /^\+\s*\[((?:[^\]\\]|\\.)*)\]\s*(?:->\s*([\p{L}\p{N}_]+))?$/u.exec(line) ?? [], on = /^->\s*([\p{L}\p{N}_]+)$/u.exec(line)?.[1];
    if (label !== undefined || on) {
      // a line that goes on after the choices, or a second one, is more than the storyboard can say
      if (s.end || s.go.some((g) => !g.label) || (on && s.go.length) || clever(label ?? '')) own = true;
      at = 'ways';
      if (on === 'END' || on === 'DONE') s.end = true; else s.go.push({ label: label === undefined ? '' : plain(label) || 'Go on', to: on ?? to });
      if (to === 'DONE') own = true;
      continue;
    }
    if (at === 'ways' || /^(?:[-*+=~]|INCLUDE|(?:VAR|CONST|LIST|EXTERNAL|TODO)\b)/.test(line)) { own = true; for (const [, k] of line.matchAll(/->\s*([\p{L}\p{N}_]+)/gu)) if (!/^(?:END|DONE)$/.test(k!)) s.go.push({ label: '', to: k! }); continue; }
    at = 'words';
    const [, words = line, as] = /^((?:[^#\\]|\\.)*?)\s*#\s*as:\s*(.*)$/.exec(line) ?? [];
    if (clever(words) || clever(as ?? '')) { own = true; for (const [, k] of line.matchAll(/->\s*([\p{L}\p{N}_]+)/gu)) if (!/^(?:END|DONE)$/.test(k!)) s.go.push({ label: '', to: k! }); }
    const [, name = '', said = ''] = SPEAKS.exec(words) ?? [], who = /^[a-z][a-z0-9_]*$/.test(name) ? name : people.find((p) => p === fixed(name)) ?? '';
    if (who) s.say.push({ who, line: plain(said), ...(as ? { as: plain(as) } : {}) });
    else if (as) own = true;
    else if (s.say.length) s.say.push({ who: '', line: plain(words) });
    else text.push(plain(words));
  }
  s.text = text.join('\n');
  s.title ||= key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  if (own) s.go = s.go.filter((g) => !parts.has(g.to) && g.to !== 'DONE');
  return { ...s, ...(more.length ? { tags: more } : {}), ...(own ? { own: true as const } : {}) };
}

/** The fixed name of a line, for its translations and recordings (the plugin's lines.mjs gives it). The person never sees it, and it stays with its line. */
const NAMED = /[ \t]*#[ \t]*id:[ \t]*([\p{L}\p{N}_-]+)(?=[ \t]*(?:$|[\]#]|->|\/\/))/iu;
export const unnamed = (ink: string) => ink.split('\n').map((l) => l.replace(NAMED, '')).join('\n');
/** Puts the names of `was` back on the lines of a scene that was written again: first where the words are the same, then where they changed in the same place. */
export function rename(now: string, was: string): string {
  const old = was.split('\n').flatMap((l) => { const id = NAMED.exec(l)?.[1]; return id ? [{ id, line: l.replace(NAMED, '').trim() }] : []; });
  if (!old.length) return now;
  const kind = (l: string) => (/^\+/.test(l) ? '+' : /^([a-z][a-z0-9_]*): /.exec(l)?.[1] ?? ''), lines = now.split('\n'), to = new Map<number, number>();
  const can = (l: string) => l.trim() && !/^(?:=|#|->|\+ \[\]|INCLUDE\b)/.test(l);
  // the same words, in the order they had
  lines.forEach((l, i) => { const n = can(l) ? old.findIndex((o, k) => o.line === l.trim() && ![...to.values()].includes(k)) : -1; if (n >= 0) to.set(i, n); });
  const used = new Set(to.values());
  // a line that changed stands between the same two lines as before, and is said by the same one
  lines.forEach((l, i) => {
    if (!can(l) || to.has(i)) return;
    const low = Math.max(-1, ...[...to].filter(([k]) => k < i).map(([, n]) => n)), high = Math.min(old.length, ...[...to].filter(([k]) => k > i).map(([, n]) => n));
    const n = old.findIndex((o, k) => k > low && k < high && !used.has(k) && kind(o.line) === kind(l) && alike(o.line, l));
    if (n >= 0) { to.set(i, n); used.add(n); }
  });
  return lines.map((l, i) => { const n = to.get(i); return n === undefined ? l : /^\+ \[/.test(l) ? l.replace(/^(\+ \[(?:[^\]\\]|\\.)*)\]/, `$1 #id:${old[n]!.id}]`) : `${l} #id:${old[n]!.id}`; }).join('\n');
}
/** Whether two lines have enough words in common to be one line that was changed. */
function alike(a: string, b: string): boolean {
  const of = (t: string) => new Set(t.replace(/#.*$/, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []), [x, y] = [of(a), of(b)], same = [...x].filter((w) => y.has(w)).length;
  return same * 2 >= Math.max(x.size, y.size);
}

interface Piece { raw: string; /** The name of a scene that is in the file already. */ twice?: string; key?: string; scene?: Scene }
/** Where the story begins, when that is said in one plain line. */
const BEGINS = /^([ \t]*->[ \t]*)([\p{L}\p{N}_]+)(?:\.[\p{L}\p{N}_]+)?([ \t]*(?:\/\/.*)?)$/mu;
/** The file in pieces: what stands above the first scene, the scenes, and whatever else is in it. Put together again they are the same file, letter for letter. */
function piecesOf(ink: string, people: string[]): { head: string | null; pieces: Piece[]; first: string } {
  const lines = ink.split('\n'), starts = lines.flatMap((l, i) => (/^\s*={2,}\s*[\p{L}\p{N}_]/u.test(l) ? [i] : []));
  const head = starts[0] === 0 ? null : lines.slice(0, starts[0] ?? lines.length).join('\n');
  const seen = new Set<string>();
  const pieces = starts.map((from, i): Piece => {
    const raw = lines.slice(from, starts[i + 1] ?? lines.length).join('\n'), [, fn, key, rest = ''] = /^\s*={2,}\s*(function\s+)?([\p{L}\p{N}_]+)\s*(.*)$/u.exec(lines[from]!)!;
    // a second one with the same name stays in the file as it stands: a card for it would be the first one's
    if (fn || !key || seen.has(key)) return { raw, ...(fn || !key ? {} : { twice: key }) };
    seen.add(key);
    return { raw, key, scene: sceneOf(unnamed(raw), key, /^=*\s*$/.test(rest), people) };
  });
  return { head, pieces, first: BEGINS.exec(head ?? '')?.[2] ?? '' };
}
const ordered = (pieces: Piece[], first: string): Scene[] => {
  const all = pieces.flatMap((p) => p.scene ?? []), begin = all.find((s) => s.key === first);
  return begin ? [begin, ...all.filter((s) => s !== begin)] : all;
};
/** The scenes of a file, the one it begins with first. */
export function scenesIn(ink: string, people: string[] = []): Scene[] { const { pieces, first } = piecesOf(ink, people); return ordered(pieces, first); }
/** One scene as it stands in the file, or nothing. */
export const rawIn = (ink: string, key: string): string => piecesOf(ink, []).pieces.find((p) => p.key === key)?.raw ?? '';
/** The scene that a file says the story begins with. Empty when it doesn't say. */
export const beginOf = (ink: string): string => piecesOf(ink, []).first;
/** The files that a file takes in, as Ink reads them: seen from the folder of story.ink. One outside that folder is left alone. */
export const includesOf = (ink: string): string[] => [...ink.matchAll(/^[ \t]*INCLUDE[ \t]+(.+?)[ \t]*$/gm)].map((m) => m[1]!.replaceAll('\\', '/')).filter(isChapter);
export const isChapter = (file: string): boolean => /^[^/\\:]/.test(file) && !/(?:^|\/)\.{1,2}(?:\/|$)|[\x00-\x1f:\\]/.test(file) && file !== 'story.ink';
/** story.ink with one more file in it. */
export const withInclude = (ink: string, file: string): string => {
  const last = [...ink.matchAll(/^[ \t]*INCLUDE[ \t]+.+$/gm)].at(-1), at = last ? last.index + last[0].length : 0;
  return last ? `${ink.slice(0, at)}\nINCLUDE ${file}${ink.slice(at)}` : `INCLUDE ${file}\n${ink ? `${/^\s*INCLUDE|^\n/.test(ink) ? '' : '\n'}${ink}` : ''}`;
};
/** What a chapter is called in the window: "chapters/the_storm.ink" is "The storm". */
export const chapterName = (file: string | undefined): string => (file ? file.replace(/^.*\//, '').replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase()) || file : 'Main story');
/** The names that more than one scene in the file has. */
export const twiceIn = (ink: string): string[] => [...new Set(piecesOf(ink, []).pieces.flatMap((p) => p.twice ?? []))];
/** Every name that something in this file has already: a new scene can't have it too. */
export const namesIn = (ink: string): string[] => [...new Set(ink.split('\n').flatMap((l) => {
  const list = /^\s*LIST\s+(.*)$/.exec(l)?.[1];
  return list !== undefined ? list.match(/[\p{L}_][\p{L}\p{N}_]*/gu) ?? [] : /^\s*(?:(?:VAR|CONST|EXTERNAL)\s+|={2,}\s*(?:function\s+)?|=\s*)([\p{L}\p{N}_]+)/u.exec(l)?.[1] ?? [];
}))];
const bare = ({ key, title, place, hear, sound, under, text, say, go, end, tags }: Scene) => JSON.stringify([key, title, place, hear, sound, under, text, say.map((l) => [l.who, l.line, l.as ?? '']), go.map((g) => [g.label, g.to]), end, tags ?? []]);
/** The file with these scenes in it. What didn't change keeps every letter, and so does everything that isn't a scene. `people`: the ones the scenes were read with. */
export function withScenes(ink: string, scenes: Scene[], people: string[] = [], /** Where the whole story begins, when it has more files than this one. */ start?: { was?: string; now?: string }, /** How a scene stood in another file that it comes from. */ from: (key: string) => string = () => ''): string {
  const { head, pieces, first } = piecesOf(ink, people), left = new Map(scenes.map((s) => [s.key, s])), was = start ? start.was : ordered(pieces, first)[0]?.key;
  const kept = pieces.flatMap((p) => {
    if (!p.scene) return [p.raw];
    const now = left.get(p.key!);
    left.delete(p.key!);
    if (!now) return p.scene.own ? [p.raw] : []; // what was written by hand goes only by hand
    return [p.scene.own || bare(p.scene) === bare(now) ? p.raw : `${rename(inkOf(now), p.raw)}${/\s*$/.exec(p.raw)![0].replace(/[^\n]/g, '')}`];
  });
  const begin = start ? start.now : scenes[0]?.key;
  let top = head;
  // only when the person begins somewhere else now, and never when the story begins with something that isn't a card here
  if (begin !== was) {
    if (first && first === was) top = begin ? head!.replace(BEGINS, `$1${begin}$3`) : head!.replace(BEGINS, '');
    else if (begin && !/->/.test(head ?? '')) top = `${(head ?? '').trimEnd()}${head?.trim() ? '\n\n' : ''}-> ${begin}\n`;
  }
  const file = [...(top === null ? [] : [top]), ...kept].join('\n'), more = [...left.values()].map((s) => `${rename(inkOf(s), from(s.key))}\n`).join('\n');
  return more ? `${file.trim() ? `${file.trimEnd()}\n\n` : ''}${more}` : file;
}

// What follows from the scenes

const next = (s: Scene) => s.go.filter((g) => g.to && g.to !== END);
/** Whether the story can end here. */
export const endsAt = (s: Scene) => s.end || s.go.some((g) => g.to === END);
/** Every way through, as scenes in order. A way stops where it comes back on itself. */
export function waysOf<S extends Scene>(scenes: S[], most = 200): S[][] {
  const by = new Map(scenes.map((s) => [s.key, s])), all: S[][] = [];
  const walk = (s: S, before: S[]) => {
    if (all.length >= most) return;
    const here = [...before, s], to = [...new Set(next(s).map((g) => by.get(g.to)))].filter((n): n is S => n !== undefined && !here.includes(n));
    if (!to.length) all.push(here); else for (const n of to) walk(n, here);
  };
  if (scenes[0]) walk(scenes[0], []);
  return all;
}
/** A way by the choices that make it. */
export const nameWay = (way: Scene[]) => way.flatMap((s, i) => s.go.filter((g) => g.label && g.to === way[i + 1]?.key).slice(0, 1).map((g) => g.label)).map((l, i) => (i ? l.charAt(0).toLowerCase() + l.slice(1) : l)).join(', then ') || 'The only way';

const reach = (from: Scene[], scenes: Scene[], stop: (s: Scene) => boolean = () => false) => {
  const by = new Map(scenes.map((s) => [s.key, s])), seen = new Set(from.filter((s) => !stop(s))), todo = [...seen];
  for (let s = todo.pop(); s; s = todo.pop()) for (const g of next(s)) { const n = by.get(g.to); if (n && !seen.has(n) && !stop(n)) { seen.add(n); todo.push(n); } }
  return seen;
};
const names = (text: string, name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(text);
/** What is loose in the story. Worked out from the scenes each time, so a finding goes away once it is repaired. */
export function check(scenes: Scene[], people: Person[], elsewhere: string[] = []): Loose[] {
  const out: Loose[] = [], seen = reach(scenes.slice(0, 1), scenes), keys = new Set([END, ...elsewhere, ...scenes.map((s) => s.key)]);
  const stops = (s: Scene) => !endsAt(s) && !s.own && !next(s).length;
  const leads = new Map(scenes.map((s) => [s.key, reach([s], scenes)]));
  for (const s of scenes) {
    const add = (kind: Loose['kind'], title: string, text: string) => out.push({ kind, at: s.key, title, text });
    if (!seen.has(s)) add('lost', 'Nobody gets here', `No line leads to “${s.title}”, so a player never sees it.`);
    else if (stops(s) && !s.go.length) add('stop', 'The story stops here', `After “${s.title}” nothing happens, and it isn’t marked as an ending.`);
    for (const g of s.go) if (!keys.has(g.to)) add('open', g.label ? 'A choice that goes nowhere' : 'This goes nowhere', `${g.label ? `“${g.label}” in “${s.title}”` : `What comes after “${s.title}”`} has no scene yet.`);
    if (s.tags?.length && !s.own) add('tags', 'A line the game can mix up', `“${s.title}” has a line with a # that the other scenes don’t have. In Godot the sound of a scene can then come out wrong.`);
  }
  // a round without a way out: said once, at the first scene of it
  const stuck = scenes.filter((s) => seen.has(s) && next(s).length && ![...leads.get(s.key)!].some((n) => endsAt(n) || n.own || stops(n) || n.go.some((g) => !keys.has(g.to))));
  if (stuck[0]) out.push({ kind: 'round', at: stuck[0].key, title: 'This never ends', text: `From “${stuck[0].title}” the player only goes round, and never reaches an ending.` });
  for (const p of people) {
    // someone is unknown as long as the player reads something else than the name
    if (!p.name.trim() || !scenes.some((s) => s.say.some((l) => l.who === p.key && l.as))) continue;
    const early = [...reach(scenes.slice(0, 1), scenes, (s) => s.say.some((l) => l.who === p.key && !l.as))].find((s) => names([s.text, ...s.say.map((l) => l.line)].join(' '), p.name));
    if (early) out.push({ kind: 'knows', at: early.key, who: p.key, title: `Too early for the name ${p.name}`, text: `“${early.title}” says “${p.name}”, and there is a way to it on which the player hasn’t heard that name yet.` });
  }
  for (const who of new Set(scenes.flatMap((s) => (s.own ? [] : s.say.map((l) => l.who))))) {
    if (!who || people.some((p) => p.key === who)) continue;
    const s = scenes.find((x) => x.say.some((l) => l.who === who))!;
    out.push({ kind: 'stranger', at: s.key, who, title: 'Someone who isn’t in the story book', text: `${s.say.find((l) => l.who === who)!.as ?? who} speaks in “${s.title}”, and no page says who that is.` });
  }
  return out;
}
/** The first three in a row on this way that feel the same. */
export const flat = (way: Placed[]) => way.findIndex((s, i) => i > 1 && s.mood === way[i - 1]!.mood && s.mood === way[i - 2]!.mood);

export const CARD = { w: 220, h: 194 };
/** A free place at or below this one. */
export function room(at: { x: number; y: number }, scenes: { x: number; y: number }[]) {
  let { x, y } = at;
  while (scenes.some((s) => Math.abs(s.x - x) < CARD.w && Math.abs(s.y - y) < CARD.h + 26)) y += CARD.h + 60;
  return { x, y };
}
/** Gives a place to every scene that has none: as far to the right as it is into the story. */
export function lay(scenes: (Scene & Partial<Placed>)[]): Placed[] {
  const deep = new Map<string, number>(), by = new Map(scenes.map((s) => [s.key, s])), put: Placed[] = [];
  const todo = scenes[0] ? [scenes[0]] : [];
  if (scenes[0]) deep.set(scenes[0].key, 0);
  for (const s of todo) for (const g of next(s)) { const n = by.get(g.to); if (n && !deep.has(n.key)) { deep.set(n.key, deep.get(s.key)! + 1); todo.push(n); } }
  const has = scenes.filter((s): s is Placed => s.x !== undefined && s.y !== undefined);
  return scenes.map((s) => {
    const spot = s.x !== undefined && s.y !== undefined ? { x: s.x, y: s.y } : room({ x: 30 + (deep.get(s.key) ?? 0) * 350, y: 30 }, [...has, ...put]);
    const now = { ...s, ...spot, mood: s.mood ?? 2 };
    put.push(now);
    return now;
  });
}
