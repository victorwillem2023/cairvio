import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { listed, type Judged, type Offer, type Shelf, type Song, type Sound, type Used } from '../shared/sounds';
import type { Tale } from '../shared/tale';
import { git } from './changes';
import { godotIn } from './engine';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { saveFile } from './save';
import { blocked } from './settings';
import { commit } from './starting';
import { at, unlink } from './pages';
import { readTale } from './tale';

// The sounds of a game stand in the project itself: the game plays the same files

/** Beside `project.godot` when there is one, because that is where `res://sounds/` looks. */
const placeOf = (project: string) => { const game = godotIn(project); return game && game !== join(project, '.') ? `${relative(project, game)}/sounds` : 'sounds'; };
const FILE = /^([a-z][a-z0-9_]{0,59})\.(wav|ogg|mp3)$/, NAME = /^[a-z][a-z0-9_]{0,59}$/;
const LARGEST = 60 << 20, LONGEST = 60;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** What a song sounds like. `silent`: there is nothing to hear in it. `recorded`: real instruments play it. `says`: what a script measures in it. */
export interface Rendered { wav: Uint8Array; seconds: number; silent: boolean; recorded?: boolean; says?: string[] }
/** Turns notes into sound. With `most` a song of more seconds is refused, before it costs time. */
export type Render = (song: Song, most?: number) => Promise<Rendered>;
/** Runs beside the window: a tune of a few minutes takes many seconds, and everything would stand still. */
const BESIDE = `const { parentPort, workerData: { script, song, most } } = require('node:worker_threads');
import(script).then(({ make }) => make(song, most)).then(({ wav, seconds, silent, recorded, says }) => parentPort.postMessage({ wav, seconds, silent, recorded, says }))
  .catch((e) => parentPort.postMessage({ why: e.message }));`;
/** `script`: the one of the Music plugin, so a sound is the same here and when an agent makes it. */
export const renderer = (script: string): Render => (song, most = 600) => new Promise((done, fail) => {
  const w = new Worker(BESIDE, { eval: true, workerData: { script: pathToFileURL(script).href, song, most } }), late = setTimeout(() => { fail(Error('This sound takes too long to make.')); void w.terminate(); }, 120_000);
  w.once('message', (m: Rendered & { why?: string }) => { if (m.why) fail(Error(m.why)); else done(m); void w.terminate(); });
  w.once('error', fail);
  w.once('exit', () => { clearTimeout(late); fail(Error('This sound couldn’t be made.')); });
});

const PARTS = ['bpm', 'loop', 'loud', 'bar', 'feel', 'room', 'tracks'];
/** Only what a song is made of. */
function songOf(v: unknown): Song | null {
  if (!isObject(v) || !Array.isArray(v.tracks) || !v.tracks.length) return null;
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x), tracks = v.tracks.filter((t): t is Song['tracks'][number] => isObject(t) && typeof t.sound === 'string' && typeof t.notes === 'string');
  if (tracks.length !== v.tracks.length) return null;
  return {
    ...(num(v.bpm) ? { bpm: v.bpm as number } : {}), ...(v.loop === true ? { loop: true } : {}), ...(num(v.loud) ? { loud: v.loud as number } : {}),
    ...(num(v.bar) ? { bar: v.bar as number } : {}), ...(num(v.feel) ? { feel: v.feel as number } : {}), ...(typeof v.room === 'string' ? { room: v.room } : {}),
    tracks: tracks.map((t) => ({ sound: t.sound, ...(num(t.volume) ? { volume: t.volume! } : {}), ...(num(t.slide) ? { slide: t.slide! } : {}), ...(typeof t.role === 'string' ? { role: t.role } : {}), ...(num(t.pan) ? { pan: t.pan! } : {}), ...(typeof t.name === 'string' ? { name: t.name } : {}), notes: t.notes })),
  };
}
export const notesOf = (project: string, name: string): Song | undefined => songOf(noted(project, name)) ?? undefined;
/** Everything in the folder, also what isn't a sound. */
const inPlace = (project: string): string[] => { try { return readdirSync(at(project, placeOf(project))).sort(); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []; throw e; } };
const isFile = (project: string, name: string) => lstatSync(join(project, placeOf(project), name), { throwIfNoEntry: false })?.isFile() === true;
const filesIn = (project: string) => {
  const names = inPlace(project), place = placeOf(project);
  // in the order the game looks for them, so the first one with a name is the one you hear there
  return ['wav', 'ogg', 'mp3'].flatMap((kind) => names.flatMap((f) => { const m = FILE.exec(f); return m?.[2] === kind && isFile(project, f) ? [{ name: m[1]!, file: `${place}/${f}` }] : []; }));
};

/** The code that plays a sound by its name, or by its file. A folder with this name inside another one is something else. */
const PLAYS = /(res:\/\/)?(?<![\w-]|[\w-]\/)sounds\/([a-z][a-z0-9_]*)\.(?:wav|ogg|mp3)\b|\bSounds\.(play|under)\(\s*["']([a-z][a-z0-9_]*)["']/g;
const CODE = ['gd', 'tscn', 'tres', 'cs', 'js', 'mjs', 'jsx', 'ts', 'tsx', 'html', 'py', 'lua', 'rs', 'cpp', 'h'].map((x) => `*.${x}`);
/** Each sound with the files that play it, and whether it goes on there. `there`: the sounds that have a file. A page can mean another folder with "/sounds/", so without a file of ours that says nothing. */
async function inCode(project: string, there: Set<string>): Promise<Map<string, Map<string, boolean>>> {
  const found = new Map<string, Map<string, boolean>>(), place = placeOf(project);
  // the person's own settings for git would put more in a line; the zero keeps a name with a colon in it whole
  const grep = (...how: string[]) => git(project, ['grep', '-I', '-z', '--no-line-number', '--no-column', '--no-color', '--no-full-name', ...how, '-E', '-e', 'sounds/[a-z][a-z0-9_]*[.](wav|ogg|mp3)', '-e', 'Sounds[.](play|under)[(]', '--', ...CODE, ':!:*node_modules/*']);
  // 1 is git's way to say that there is nothing; anything else can be a folder without git
  const out = await grep('--untracked').catch((e: { code?: unknown }) => (e.code === 1 ? '' : grep('--no-index', '--exclude-standard').catch(() => '')));
  for (const row of out.split('\n')) {
    const [file, line] = row.split('\0');
    if (!file || !line || file.startsWith(`${place}/`)) continue;
    for (const [, game, path, how, said] of line.matchAll(PLAYS)) {
      const name = (path ?? said)!, at_ = found.get(name) ?? new Map<string, boolean>();
      if (name !== 'none' && name !== 'same' && (said || game || there.has(name))) found.set(name, at_.set(file, at_.get(file) || how === 'under'));
    }
  }
  return found;
}

export async function soundsIn(project: string): Promise<Shelf> {
  const used = new Map<string, Used[]>(), use = (name: string, u: Used) => used.set(name, [...(used.get(name) ?? []), u]);
  let tale: Tale | null = null, why = '';
  try { tale = readTale(project); } catch (e) { why = (e as Error).message; }
  for (const s of tale?.scenes ?? []) {
    if (s.sound) use(s.sound, { how: 'scene', at: s.title, key: s.key });
    if (s.under && s.under !== 'none') use(s.under, { how: 'under', at: s.title, key: s.key });
  }
  const files = filesIn(project);
  for (const [name, at_] of await inCode(project, new Set(files.map((f) => f.name)))) for (const [f, on] of at_) use(name, { how: 'code', at: f, ...(on ? { on } : {}) });
  const sounds = new Map<string, Sound>();
  for (const { name, file } of files) if (!sounds.has(name)) { const song = file.endsWith('.wav') ? notesOf(project, name) : undefined; const { mtimeMs, size } = statSync(join(project, file)); sounds.set(name, { name, file, mark: `${mtimeMs} ${size}`, ...(song ? { song } : {}), used: used.get(name) ?? [] }); }
  // notes that nobody made a sound of yet are somebody's work too
  for (const f of inPlace(project)) { const name = f.replace(/\.json$/, ''), song = name !== f && NAME.test(name) && !sounds.has(name) && notesOf(project, name); if (song) sounds.set(name, { name, song, used: used.get(name) ?? [] }); }
  // a name that no file here can have was written by hand, and stays the person's to solve
  for (const [name, u] of used) if (!sounds.has(name) && NAME.test(name)) sounds.set(name, { name, used: u });
  return {
    sounds: [...sounds.values()].sort((a, b) => a.name.localeCompare(b.name)),
    silent: (tale?.scenes ?? []).filter((s) => s.hear && !s.sound && (!s.under || s.under === 'none') && !s.own).map(({ key, title, hear }) => ({ key, title, hear })), ...(why ? { why } : {}),
  };
}
/** The file of a sound, inside the project. */
export function fileOf(project: string, name: string): string {
  const is = filesIn(project).find((f) => f.name === name);
  if (!is) throw Error('There is no file for this sound yet.');
  return at(project, is.file);
}
export function bytesOf(project: string, name: string): Uint8Array {
  const file = fileOf(project, name);
  if (statSync(file).size > LARGEST) throw Error('This sound is too large to play here.');
  return readFileSync(file);
}

const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));
/** Belongs to these notes and this file together. Real instruments sound a little different after a repair of the player, so for those the notes say which file was made of them. */
const markOf = (song: Song, wav: Uint8Array) => createHash('sha256').update(JSON.stringify(song)).update(wav).digest('hex');
/** Whether this file is what its notes sound like. One from before a file said that it repeats, is the same up to there. `made`: what the notes say about it. */
async function madeHere(there: Buffer, song: Song | undefined, render: Render, made?: unknown): Promise<boolean> {
  if (song && typeof made === 'string' && made === markOf(song, there)) return true;
  const here = song && (await render(song)).wav;
  return here !== undefined && (same(here, there) || (song!.loop === true && same(here.subarray(8, here.length - 68), there.subarray(8))));
}
const noted = (project: string, name: string): Record<string, unknown> | null => { try { const all: unknown = JSON.parse(readFileSync(at(project, `${placeOf(project)}/${name}.json`), 'utf8').replace(/^\uFEFF/, '')); return isObject(all) ? all : null; } catch { return null; } };
/** Puts a sound under a name. What wasn't made here, or was changed since, is never written over. A number is only how loud the one that is there gets. */
export async function putSound(project: string, name: string, given: Song | number, render: Render) {
  if (!NAME.test(name) || name === 'none' || name === 'same') throw Error(`A sound can’t have the name “${name}”.`);
  const place = placeOf(project), wav = `${name}.wav`, json = `${name}.json`, old = noted(project, name), own = songOf(old) ?? undefined, only = typeof given === 'number';
  const song = songOf(only ? { ...own, loud: given } : given);
  if (!song) throw Error('This is no sound that can be made.');
  const stays = (f: string) => Error(`${place}/${f} wasn’t made here, or somebody changed it since. So it stays. Give the new sound a name of its own.`);
  // on Windows and a Mac, Bell.WAV and bell.wav are one file
  const near = () => inPlace(project).filter((f) => [wav, `${name}.ogg`, `${name}.mp3`, json].includes(f.toLowerCase()));
  for (const f of near()) if ((f !== wav && f !== json) || !isFile(project, f)) throw stays(f);
  const had = near(), was = had.includes(wav) ? readFileSync(at(project, `${place}/${wav}`)) : null;
  if (had.includes(json) && !own) throw stays(json);
  if (own && !was && JSON.stringify(own.tracks) !== JSON.stringify(song.tracks)) throw Error(`${place}/${json} has notes that nobody made a sound of yet. So they stay. Give the new sound a name of its own.`);
  if (was && !await madeHere(was, own, render, old?.made)) throw stays(wav);
  const next = await render(song), kept = had.includes(json) ? readFileSync(at(project, `${place}/${json}`)) : null;
  // somebody can have worked on it while the sounds were made
  if (near().join() !== had.join() || (was && !same(readFileSync(at(project, `${place}/${wav}`)), was)) || JSON.stringify(noted(project, name)) !== JSON.stringify(old)) throw stays(wav);
  for (const f of [wav, json]) unlink(project, `${place}/${f}.next`);
  // what somebody wrote beside the same notes stays there
  const beside = own && JSON.stringify(own.tracks) === JSON.stringify(song.tracks) ? Object.fromEntries(Object.entries(old ?? {}).filter(([k]) => ![...PARTS, 'made'].includes(k))) : {};
  const notes = at(project, `${place}/${json}`);
  const made = next.recorded ? { made: markOf(song, next.wav) } : {};
  saveFile(notes, `${JSON.stringify(only ? { ...old, loud: given, ...made } : { ...beside, ...song, ...made }, null, 2)}\n`);
  // with new notes beside the old sound, it would look like somebody changed it
  try { saveFile(at(project, `${place}/${wav}`), next.wav); } catch (e) { if (kept) saveFile(notes, kept); else rmSync(notes, { force: true }); throw e; }
}
/** Commits the sounds made here and nothing else, on main only: that is where a session begins. On another branch they wait in the files. */
export async function keepSounds(project: string, render: Render): Promise<void> {
  if (!inPlace(project).length || !(await git(project, ['rev-parse', '--git-dir']).catch(() => '')) || await blocked(project)) return;
  const place = placeOf(project), names = filesIn(project).filter((f) => f.file.endsWith('.wav') && notesOf(project, f.name)).map((f) => f.name);
  if (!names.length) return;
  const changed = (await git(project, ['status', '--porcelain', '--no-renames', '-z', '--untracked-files=all', '--', ...names.flatMap((n) => [`:(literal)${place}/${n}.wav`, `:(literal)${place}/${n}.json`])])).split('\0').filter(Boolean).map((l) => l.slice(l.lastIndexOf('/') + 1)); // git counts from the top of the repository, which can be higher
  const mine: string[] = [];
  // one that somebody is working on in another program stays out, until they commit it
  for (const n of names) if (changed.some((f) => f === `${n}.wav` || f === `${n}.json`) && await madeHere(readFileSync(at(project, `${place}/${n}.wav`)), notesOf(project, n), render, noted(project, n)?.made).catch(() => false)) mine.push(n);
  if (mine.length) await commit(project, changed.filter((f) => mine.includes(f.replace(/\.\w+$/, ''))).map((f) => `${place}/${f}`), `Sounds: ${listed(mine, 3, 'more')}`);
}

// What the agent does for it

/** Its answers are only used after `toOffers` and `toJudged`. */
export interface SoundMaker { three(project: string, words: string, loop: boolean): Promise<unknown>; judge(project: string, song: Song, wish: string, measured: string[]): Promise<unknown> }
const text = { type: 'string' } as const, number = { type: 'number' } as const;
const all = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const track = all({ sound: text, volume: number, slide: number, notes: text });
const SONGS = list({ title: text, bpm: number, bar: number, feel: number, room: text, tracks: { type: 'array', items: { ...track, properties: { ...track.properties, role: text } } } }, ['title', 'bpm', 'tracks']);

export const soundPrompt = (what: string, loop: boolean, rules: string) => `Make three clearly different sounds for one moment in a game, as notes for a small program that turns them into sound. ${loop ? 'It goes on below a whole scene and repeats without a gap: 8 to 20 seconds, calm, with nothing in it that you notice coming back. Music may be 16 to 45 seconds, with a melody that comes back. All tracks are equally long.' : 'It sounds once: at most 3 seconds, and what matters is in the first tenth of a second.'}
${DATA}
Exactly three points. "title" says what you hear, in 2 to 5 plain words in the language of the person, such as “Wood cracks on stone”. The three differ in what makes the sound, not only in how high it is. "slide" is 0 when it isn't needed. You can't hear it, so keep each simple: 1 to 4 tracks, or up to 6 for music. Use nothing outside these rules of the program:

${fence('rules', rules)}

${fence('moment', what)}`;
const JUDGED = all({ says: text, good: text, change: { type: 'array', items: all({ at: text, what: text }) } });
export const judgePrompt = (song: Song, wish: string, measured: string[]) => `Judge this music for a game from its notes. You can't hear it, so say nothing about how it sounds: only the melody, the harmony, the rhythm and the form. Think it through bar by bar before you answer: write out which chord sounds in each bar and how the melody stands on it, where notes clash, whether a tune comes back and changes, and whether the end leads back to the beginning when it repeats. Be honest, also when it is dull.
${DATA}
In the notes, A4:1.5 is a key and its length in beats, C4+E4 sound together, and - is silence. A bar has ${song.bar ?? 4} beats. "says": what kind of music it is and how it is built, in 1 to 3 plain sentences. "good": what works best. "change": at most 4 points that would help most, each with the bar in "at", like “bar 5”, or empty for all of it. Name only what you can point at in these notes. ${wish ? 'Write in the language of the wish, and judge whether it is what they want.' : 'Write in plain English.'}

${fence('notes', JSON.stringify(song))}
${measured.length ? `\nA script measured this in the sound:\n${fence('measured', measured.join('\n'))}\n` : ''}${wish ? `\n${fence('wish', wish)}` : ''}`;
/** The answer, held to its shape. */
export function toJudged(out: unknown): Judged {
  const o = isObject(out) ? out : {}, says = words(o.says, 800);
  if (!says) throw Error('Claude’s answer couldn’t be read. Try it once more.');
  return { from: 'Claude', says, good: words(o.good), change: (Array.isArray(o.change) ? o.change : []).filter(isObject).slice(0, 4).map((c) => ({ at: words(c.at, 20), what: words(c.what, 300) })).filter((c) => c.what) };
}
/** What the skill of the plugin says about notes, without what is only for an agent that works in the project. `band`: the recorded instruments are on this computer. */
export const rulesFrom = (skill: string, band = false) => [
  skill.slice(skill.indexOf('2. Write the song'), skill.indexOf('6. You can')).replace(/^3\. .*$/m, '').trim(),
  band ? skill.slice(skill.indexOf('<!-- rules -->') + 14, skill.indexOf('<!-- end of rules -->')).trim() : '',
].filter(Boolean).join('\n\nUse recorded instruments for music.\n\n');

/** The answer as sounds. */
export async function toOffers(out: unknown, loop: boolean, render: Render): Promise<Offer[]> {
  const offers = await Promise.all(rows(out).slice(0, 3).map(async (r): Promise<Offer[]> => {
    const title = words(r.title, 60), song = songOf({ ...r, loop });
    // one with a wrong note, or that is too long, is left out: the others are still good
    const made = title && song ? await render(song, LONGEST).catch(() => null) : null;
    return made && !made.silent ? [{ title, song: song!, wav: made.wav }] : [];
  }));
  if (!offers.flat().length) throw Error('There were no sounds in it.');
  return offers.flat();
}
export function soundMaker(query: OneShot, rules: () => string, env?: Record<string, string | undefined>): SoundMaker {
  const how = { model: 'opus', fallbackModel: 'sonnet', maxTurns: 6, ...(env ? { env } : {}) };
  return {
    three: (project, what, loop) => readOnce(query, project, soundPrompt(what, loop, rules()), SONGS, how),
    judge: (project, song, wish, measured) => readOnce(query, project, judgePrompt(song, wish, measured), JUDGED, how),
  };
}
const once = (title: string, ...tracks: Song['tracks']) => ({ title, bpm: 60, tracks });
/** Stands in for the agent in the practice window. */
export const practiceSounds = (rest = 1200): SoundMaker => ({
  judge: async () => {
    await new Promise((done) => { setTimeout(done, rest); });
    return { says: 'A calm tune over four chords that come back twice.', good: 'The melody leaves room to breathe.', change: [{ at: 'bar 4', what: 'Let the last note fall, so that the beginning feels like an answer.' }] };
  },
  three: async (_project, _words, loop) => {
    await new Promise((done) => { setTimeout(done, rest); });
    return { points: loop
      ? [once('Calm waves', { sound: 'water', notes: 'A3:3 G3:3 B3:2' }), once('Wind over the water', { sound: 'wind', volume: .6, notes: 'A4:8' }, { sound: 'water', volume: .4, notes: 'A3:4 G3:4' }), once('Rain on a deck', { sound: 'rain', notes: 'A4:8' })]
      : [once('A warm little chime', { sound: 'bell', notes: 'A5:.1 E6:.6' }), once('Wood cracks on stone', { sound: 'crack', notes: 'A2:.3' }, { sound: 'creak', volume: .4, slide: -7, notes: '-:.2 E3:.5' }), once('Two plucked strings', { sound: 'pluck', notes: 'E5:.15 A5:.5' })] };
  },
});
