import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { beginOf, END, fixed, includesOf, isChapter, lay, MOODS, MOVED, namesIn, twiceIn, QUESTIONS, rawIn, scenesIn, unnamed, waysOf, withInclude, withScenes, type Book, type Direction, type Line, type Loose, type Person, type Placed, type Tale } from '../shared/tale';
import { git } from './changes';
import { at, calm, lf, loud, pageOf, part, partsOf, put, read, write } from './pages';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { blocked } from './settings';
import { commit } from './starting';

// The files of a story, in the project itself: the game and every other tool read the same ones

const INK = 'story/story.ink', BOARD = 'story/board.json', BOOK = 'story/book.md', PEOPLE = 'characters', PICTURES = 'story/pictures';
const KEY = /^[a-z][a-z0-9_]{0,59}$/, KNOT = /^[\p{L}\p{N}_]+$/u;
const MOST_PICTURE = 200_000;

const peopleIn = (project: string) => { const folder = at(project, PEOPLE); try { return readdirSync(folder).filter((f) => f.endsWith('.md') && KEY.test(f.slice(0, -3))).sort(); } catch { return []; } };

function personOf(key: string, page: string): Person {
  const parts = partsOf(page), talk = part(parts, 'How they talk'), quote = talk.split('\n').findLastIndex((l) => l.startsWith('>')), like = quote < 0 ? '' : talk.split('\n')[quote]!.replace(/^>\s?/, '');
  return { key, name: /^#\s+(.+?)\s*$/m.exec(parts[0]!.body)?.[1] ?? key, who: loud(part(parts, 'Who')), talk: loud(talk.split('\n').filter((_, i) => i !== quote).join('\n').trim()), like: like.trim(), ...(parts.some((p) => (p.head ? !/^(?:who|how they talk)$/i.test(p.head) : p.body.replace(/^#\s+.+$/m, '').trim())) ? { looks: true as const } : {}) };
}
function personPage(p: Person, was: string): string {
  const parts = partsOf(was), title = `# ${p.name.replace(/\s+/g, ' ').trim() || p.key}`;
  parts[0]!.body = /^#\s+.+$/m.test(parts[0]!.body) ? parts[0]!.body.replace(/^#\s+.+$/m, () => title) : [title, parts[0]!.body].filter(Boolean).join('\n\n');
  put(parts, 'Who', calm(p.who));
  put(parts, 'How they talk', [calm(p.talk), p.like.trim() && `> ${p.like.replace(/\s+/g, ' ').trim()}`].filter(Boolean).join('\n\n'));
  return pageOf(parts);
}
const flatly = (t: string) => t.replace(/[ \t\r\n]+/g, ' ').trim();
/** A list in a page: each item with the lines that go on under it, and what stands between them. */
const rowsIn = (body: string): { raw: string; item?: string }[] => {
  const out: { raw: string; item?: string }[] = [];
  for (const l of body.split('\n')) {
    const item = /^[-*]\s+(.+)$/.exec(l)?.[1], last = out.at(-1);
    if (item) out.push({ raw: l, item: flatly(item) });
    else if (last?.item !== undefined && /^\s+\S/.test(l)) { last.raw += `\n${l}`; last.item = flatly(`${last.item} ${l}`); } else out.push({ raw: l });
  }
  return out;
};
const items = (body: string) => rowsIn(body).flatMap((r) => r.item ?? []);
/** The same list with other items. Whatever else stands there stays, and so does an item that didn't change. */
function relist(body: string, now: string[]): string {
  const was = items(body), next = now.map(flatly).filter(Boolean), same = was.length === next.length;
  let n = -1;
  const out = rowsIn(body).flatMap(({ raw, item }) => { if (item === undefined) return [raw]; n++; return same ? [next[n] === item ? raw : `- ${next[n]!}`] : next.includes(item) ? [raw] : []; });
  return [...out, ...(same ? [] : next.filter((t) => !was.includes(t)).map((t) => `- ${t}`))].join('\n').trim();
}
const asks = (t: string) => QUESTIONS.findIndex(([q]) => t.startsWith(q));
function bookOf(page: string): Pick<Book, 'rules' | 'told'> {
  const parts = partsOf(page), told = items(part(parts, 'What you want'));
  return { rules: items(part(parts, 'Rules of the world')), told: QUESTIONS.map(([q]) => told.find((t) => t.startsWith(q))?.slice(q.length).trim() ?? '') };
}
function bookPage(b: Book, was: string): string {
  const parts = partsOf(was), wants = part(parts, 'What you want'), rules = part(parts, 'Rules of the world');
  parts[0]!.body ||= '# The story';
  const said = (i: number) => (b.told[i]?.trim() ? [`${QUESTIONS[i]![0]} ${flatly(b.told[i])}`] : []);
  const old = items(wants), here = old.map(asks);
  put(parts, 'What you want', relist(wants, [...old.flatMap((t, i) => (here[i]! < 0 ? [t] : said(here[i]!))), ...QUESTIONS.flatMap((_, i) => (here.includes(i) ? [] : said(i)))]));
  put(parts, 'Rules of the world', relist(rules, b.rules));
  return pageOf(parts);
}
const num = (v: unknown, low: number, high: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(high, Math.max(low, v))) : undefined);
type Kept = Record<string, unknown>;
const isObject = (v: unknown): v is Kept => typeof v === 'object' && v !== null && !Array.isArray(v);
/** What stands in the file, or null when it is damaged. */
function kept(text: string): (Kept & { scenes: Kept }) | null {
  if (!text.trim()) return { scenes: {} };
  try { const all: unknown = JSON.parse(text); return isObject(all) && (all.scenes === undefined || isObject(all.scenes)) ? { ...all, scenes: all.scenes ?? {} } : null; } catch { return null; }
}
const boardOf = (text: string): Record<string, Partial<Placed>> => Object.fromEntries(Object.entries(kept(text)?.scenes ?? {}).map(([key, it]) => {
  const v = isObject(it) ? it : {}, x = num(v.x, 0, 50_000), y = num(v.y, 0, 50_000), mood = num(v.mood, 1, 5), card = num(v.card, 1, 1e9);
  return [key, { ...(x !== undefined && y !== undefined ? { x, y } : {}), ...(mood ? { mood } : {}), ...(card ? { card } : {}) }];
}));
/** Writes where the cards lie. What another tool put there stays, and a damaged file is set aside, never written over. */
function saveBoard(project: string, scenes: Placed[]) {
  const was = kept(lf(read(project, BOARD)));
  if (!was) { let n = 1; while (existsSync(at(project, asideOf(n)))) n++; copyFileSync(at(project, BOARD), at(project, asideOf(n)), constants.COPYFILE_EXCL); }
  const now = Object.fromEntries(scenes.map(({ key, x, y, mood, card }) => { const { card: _, ...had } = isObject(was?.scenes[key]) ? was.scenes[key] : {}; return [key, { ...had, x, y, mood, ...(card ? { card } : {}) }]; }));
  write(project, BOARD, `${JSON.stringify({ ...was, scenes: now }, null, 2)}\n`);
}
const asideOf = (n: number) => `story/board-damaged${n > 1 ? `-${n}` : ''}.json`;

/** Every file of the story with what is in it: story.ink first, then the ones it takes in, each once. */
export function inkFiles(project: string): { file?: string; ink: string }[] {
  const all: { file?: string; ink: string }[] = [{ ink: lf(read(project, INK)) }];
  for (const { ink } of all) for (const file of includesOf(ink)) {
    // one that can't be read can't be read by the game either, and says so there
    if (all.length < 200 && !all.some((f) => f.file === file)) try { const text = read(project, `story/${file}`); if (text !== null) all.push({ file, ink: lf(text) }); } catch { /* the same */ }
  }
  return all;
}
const pathOf = (file: string | undefined) => (file ? `story/${file}` : INK);

export function readTale(project: string): Tale {
  const files = peopleIn(project).map((f) => [f.slice(0, -3), read(project, `${PEOPLE}/${f}`)] as const);
  const [ink, board, book] = [INK, BOARD, BOOK].map((f) => read(project, f));
  const people = files.map(([key, page]) => personOf(key, lf(page)));
  const places = boardOf(lf(board!));
  const inks = inkFiles(project), found = inks.flatMap(({ file, ink: text }) => scenesIn(text, people.map((p) => p.key)).map((s) => ({ ...s, ...(file ? { file } : {}) }))), begin = beginOf(inks[0]!.ink);
  // a scene that another file has too is shown once, as one that stands twice in the same file
  const once = found.filter((s, i) => found.findIndex((x) => x.key === s.key) === i), both = found.filter((s, i) => found.findIndex((x) => x.key === s.key) !== i).map((s) => s.key);
  const scenes = lay([...once.filter((s) => s.key === begin), ...once.filter((s) => s.key !== begin)].map((s) => {
    const file = at(project, `${PICTURES}/${s.key}.svg`), drawn = existsSync(file) ? readFileSync(file, 'utf8') : '';
    return { ...s, ...places[s.key], ...(drawn && drawn.length < MOST_PICTURE ? { pic: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawn)}` } : {}) };
  }));
  const taken = new Set(inks.flatMap((f) => namesIn(f.ink)));
  for (const [, file] of lf(ink!).matchAll(/^\s*INCLUDE\s+(.+?)\s*$/gm)) if (!/\.\.|^[/\\]|:/.test(file!)) try { for (const n of namesIn(lf(read(project, `story/${file}`)))) taken.add(n); } catch { /* it can't be read, and then the game can't either */ }
  const odd = [
    ...(kept(lf(board!)) ? [] : ['The file with the places of your cards is damaged, so they lie in a new order and have no moods or card numbers. Your next change keeps the damaged file beside it, as story/board-damaged.json.']),
    ...inks.flatMap((f) => twiceIn(f.ink).map((k) => `Two scenes are called “${k}” in ${pathOf(f.file)}, and a game can’t read that. You see the first one. Give the other one another name in the file, or ask your agent.`)),
    ...both.map((k) => `The scene “${k}” is in ${found.filter((s) => s.key === k).map((s) => pathOf(s.file)).join(' and in ')}, and a game can’t read that. You see the first one. Give the other one another name, or ask your agent.`),
  ];
  const mark = createHash('sha256').update(JSON.stringify([inks.map((f) => ({ ...f, ink: unnamed(f.ink) })), lf(board!), lf(book!), files.map(([k, p]) => [k, lf(p)])])).digest('hex');
  return { scenes, ...(inks.length > 1 ? { chapters: inks.flatMap((f) => f.file ?? []) } : {}), people, ...bookOf(lf(book!)), mark, taken: [...taken].filter((n) => !scenes.some((s) => s.key === n)), ...(odd.length ? { odd } : {}), ...(ink === null && book === null ? { fresh: true as const } : {}) };
}

const str = (v: unknown) => String(v ?? '');
/** What comes from the window, in the shape it should have. Nothing is cut: what is too long here was long in the file already. */
function sound(t: Tale): Tale {
  const keys = new Set<string>(), name = (v: unknown) => (KEY.test(str(v)) ? str(v) : '');
  for (const { key } of t.scenes) { if (!KNOT.test(key)) throw Error(`A scene can’t have the name “${key}”.`); if (keys.has(key)) throw Error(`Two scenes have the name “${key}”.`); keys.add(key); }
  for (const { file } of t.scenes) if (file !== undefined && !(isChapter(str(file)) && /\.ink$/.test(file))) throw Error(`A chapter can’t be in “${str(file)}”.`);
  const folk = new Set<string>();
  for (const { key } of t.people) { if (!KEY.test(key)) throw Error(`A character can’t have the name “${key}”.`); if (folk.has(key)) throw Error(`Two characters have the name “${key}”.`); folk.add(key); }
  return {
    mark: str(t.mark), taken: [], told: QUESTIONS.map((_, i) => str(t.told[i])), rules: t.rules.map(str),
    people: t.people.map((p) => ({ key: p.key, name: str(p.name), who: str(p.who), talk: str(p.talk), like: str(p.like) })),
    scenes: t.scenes.map((s) => ({
      ...s, title: str(s.title), place: str(s.place), hear: str(s.hear), sound: name(s.sound), under: name(s.under), text: str(s.text), end: s.end === true,
      say: s.say.map((l) => ({ who: name(l.who), line: str(l.line), ...(l.as ? { as: str(l.as) } : {}) })), go: s.go.map((g) => ({ label: str(g.label), to: KNOT.test(g.to) ? g.to : '' })),
      x: num(s.x, 0, 50_000) ?? 0, y: num(s.y, 0, 50_000) ?? 0, mood: num(s.mood, 1, 5) ?? 2,
    })),
  };
}
/** The scenes the person took away and that had a drawing. It goes when they leave: until then Undo can bring the scene back. */
const without = new Map<string, Set<string>>();

/** Writes the story over the one it was read from. Whatever an agent or an editor did meanwhile is never written over. */
export function saveTale(project: string, given: Tale): Tale {
  const was = readTale(project), t = sound(given);
  if (was.mark !== t.mark) throw Error(MOVED);
  const gone = was.people.filter((p) => !t.people.some((x) => x.key === p.key)), kept = gone.find((p) => p.looks);
  if (kept) throw Error(`The page of ${kept.name} holds more than the story, such as how they look, so it stays.`);
  const files = inkFiles(project), held = files.flatMap((f) => scenesIn(f.ink).map((s) => s.key)), twice = [...files.flatMap((f) => twiceIn(f.ink)), ...held.filter((k, i) => held.indexOf(k) !== i)];
  const before = new Map(was.scenes.map((s) => [s.key, s]));
  // the second one would come up in its place, and go with the next change
  const two = twice.find((k) => t.scenes.find((s) => s.key === k)?.file !== before.get(k)?.file || !t.scenes.some((s) => s.key === k));
  if (two) throw Error(`Two scenes are called “${two}” in the story, so Cairvio can’t move or remove one for you. Press Undo, and give one of them another name in the file first.`);
  // what was written by hand moves only by hand
  const home = (s: Placed) => { const had = before.get(s.key); return had?.own ? had.file : s.file; };
  for (const file of new Set(t.scenes.map(home))) {
    if (!file || files.some((f) => f.file === file)) continue;
    if (read(project, pathOf(file)) !== null) throw Error(`There is a file ${pathOf(file)} already that the story doesn’t use. Give the chapter another name.`);
    files.push({ file, ink: '' });
  }
  const start = { was: was.scenes[0]?.key, now: t.scenes[0]?.key };
  const folk = was.people.map((p) => p.key);
  /** A second one of a scene that is shown from another file: it stays as it stands. */
  const seconds = (f: { file?: string; ink: string }) => scenesIn(f.ink, folk).filter((s) => twice.includes(s.key) && before.get(s.key)?.file !== f.file);
  const next = files.map((f) => ({ ...f, now: withScenes(f.ink, [...t.scenes.filter((s) => home(s) === f.file), ...seconds(f)], folk, f.file ? {} : start, (key) => files.map((x) => rawIn(x.ink, key)).find(Boolean) ?? '') }));
  for (const { file } of next) if (file && !was.chapters?.includes(file)) next[0]!.now = withInclude(next[0]!.now, file);
  // the chapters first: when this stops halfway, story.ink names no file that isn't there
  for (const f of next.toReversed()) if (f.now !== f.ink || (f.file && !was.chapters?.includes(f.file))) write(project, pathOf(f.file), f.now);
  if (t.scenes.length || read(project, BOARD) !== null) saveBoard(project, t.scenes);
  if (JSON.stringify([t.rules.map(flatly).filter(Boolean), t.told.map(flatly)]) !== JSON.stringify([was.rules, was.told])) write(project, BOOK, bookPage(t, lf(read(project, BOOK))));
  for (const s of was.scenes) if (s.pic && !t.scenes.some((x) => x.key === s.key)) without.set(project, (without.get(project) ?? new Set()).add(s.key));
  for (const p of t.people) {
    const before = was.people.find((x) => x.key === p.key);
    if (!before || before.name !== p.name || before.who !== p.who || before.talk !== p.talk || before.like !== p.like) write(project, `${PEOPLE}/${p.key}.md`, personPage(p, lf(read(project, `${PEOPLE}/${p.key}.md`))));
  }
  for (const p of gone) rmSync(at(project, `${PEOPLE}/${p.key}.md`), { force: true });
  return readTale(project);
}
export function putPicture(project: string, key: string, svg: string) {
  if (!KNOT.test(key)) throw Error('There is no scene with that name.');
  // so that Godot doesn't take these drawings into the game
  write(project, `${PICTURES}/.gdignore`, '');
  write(project, `${PICTURES}/${key}.svg`, svg);
}
/** The table with every language that the game reads: the plugin's lines.mjs writes it, and says in lines.json where. */
function tableIn(project: string): string[] {
  try { const file = (JSON.parse(read(project, 'story/lines/lines.json') ?? '') as { table?: { file?: unknown } }).table?.file; return typeof file === 'string' && existsSync(at(project, file)) ? [`:(literal)${file}`] : []; } catch { return []; }
}
/** Commits the story and nothing else, on main only: that is where a session begins. On another branch it waits in the files. */
export async function keepTale(project: string): Promise<void> {
  if (!(await git(project, ['rev-parse', '--git-dir']).catch(() => '')) || await blocked(project)) return;
  const { scenes } = readTale(project), gone = [...without.get(project) ?? []].filter((k) => !scenes.some((s) => s.key === k));
  for (const k of gone) rmSync(at(project, `${PICTURES}/${k}.svg`), { force: true });
  without.delete(project);
  const mine = [...inkFiles(project).map((f) => pathOf(f.file)), BOARD, BOOK, `${PICTURES}/.gdignore`, ...[...scenes.map((s) => s.key), ...gone].map((k) => `${PICTURES}/${k}.svg`)].map((f) => `:(literal)${f}`);
  const changed = (await git(project, ['status', '--porcelain', '--no-renames', '-z', '--untracked-files=all', '--', ...mine, `:(glob)${PEOPLE}/*.md`, ':(glob)story/board-damaged*.json', ':(glob)story/lines/**', ...tableIn(project)])).split('\0').filter(Boolean)
    // one that is staged as removed is known to git already, and can't be added
    .flatMap((l) => (l.startsWith('D ') ? [] : [l.slice(3)]));
  if (changed.length) await commit(project, changed, `Story: ${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}`);
}

/** What a session gets to build one scene. */
export function cardOf(t: Tale, key: string): { title: string; body: string } {
  const s = t.scenes.find((x) => x.key === key);
  if (!s) throw Error(MOVED);
  const name = (k: string) => t.people.find((p) => p.key === k)?.name ?? k, who = [...new Set(s.say.map((l) => l.who).filter(Boolean))];
  const facts = [s.place && `Place: ${s.place}`, who.length && `Talks: ${who.map((k) => `${name(k)} (\`${PEOPLE}/${k}.md\`)`).join(', ')}`, s.hear && `You hear: ${s.hear}`, s.sound && `It starts with the sound \`${s.sound}\``, s.under && s.under !== 'none' && `Below it goes on the sound \`${s.under}\``, `How exciting: ${MOODS[s.mood]!.toLowerCase()}`,
    s.go.length && `Then: ${s.go.map((g) => [g.label && `“${g.label}”`, g.to === END ? 'the end' : t.scenes.find((x) => x.key === g.to)?.title ?? 'nowhere yet'].filter(Boolean).join(' to ')).join('; ')}`].filter(Boolean);
  return { title: `Build the scene “${s.title}”`, body: [s.text, facts.map((f) => `- ${f as string}`).join('\n'), `The scene is \`${s.key}\` in \`${pathOf(s.file)}\`, and \`${BOOK}\` holds the rules of this world. Use the skill \`story:story\`.`].filter(Boolean).join('\n\n') };
}

// What the agent does for it

export interface Writer {
  three(project: string, t: Tale, key: string, after: boolean, wish: string): Promise<Direction[]>;
  mix(project: string, t: Tale, key: string, after: boolean, two: Direction[]): Promise<Direction>;
  read(project: string, t: Tale): Promise<Loose[]>;
  /** An SVG. */
  draw(project: string, t: Tale, key: string): Promise<string>;
}
const text = { type: 'string' } as const;
const many = (properties: Record<string, unknown>) => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } });
const all = (properties: Record<string, unknown>) => list(properties, Object.keys(properties));
const DIRECTIONS = all({ title: text, text, feel: text, say: many({ who: text, as: text, line: text }) });
const LOOSE = all({ scene: text, title: text, text });
const SHAPES = all({ d: text, fill: text });

const VOICE = `It stays the story of the person who makes this game. Write in the language their story is written in, and in its voice: calm, short sentences, what the player sees and does.
Keep to the rules of the world, and let everyone talk the way their page says. Nobody knows a name or a fact that they didn't learn in a scene before this one.
A direction has "title" (1 to 5 words), "text" (what happens, at most 2 sentences), "say" (0 to 3 lines) and "feel" (what the player feels, at most 6 words). In "say", "who" is the fixed name of a character, or empty for what is only told. "as" is what the player reads instead of the name as long as they don't know who it is, and empty otherwise.`;
const book = (t: Tale) => fence('book', JSON.stringify({ wants: QUESTIONS.flatMap(([q], i) => (t.told[i] ? [`${q} ${t.told[i]}`] : [])), rules: t.rules, characters: t.people.map((p) => ({ fixedName: p.key, name: p.name, who: p.who, howTheyTalk: p.talk, aLineThatSoundsRight: p.like })) }, null, 1));
const short = (t: Tale, s: Placed) => ({ scene: s.key, title: s.title, place: s.place, text: s.text, say: s.say, choices: s.go.map((g) => ({ says: g.label, to: g.to === END ? 'the end' : t.scenes.find((x) => x.key === g.to)?.title ?? '' })), ...(s.end ? { ending: true } : {}) });
/** The scenes a player went through to get there, on the shortest way. */
const before = (t: Tale, key: string, after: boolean) => {
  const way = waysOf(t.scenes).flatMap((w) => { const i = w.findIndex((s) => s.key === key); return i < 0 ? [] : [w.slice(0, i + (after ? 1 : 0))]; }).sort((a, b) => a.length - b.length)[0];
  return fence('before', JSON.stringify((way ?? (after ? t.scenes.filter((s) => s.key === key) : [])).map((s) => short(t, s)), null, 1));
};
const about = (t: Tale, key: string, after: boolean) => {
  const s = t.scenes.find((x) => x.key === key);
  return `${book(t)}\n\n${before(t, key, after)}${s && !after ? `\n\n${fence('scene', JSON.stringify(short(t, s), null, 1))}` : ''}`;
};
export const threePrompt = (t: Tale, key: string, after: boolean, wish: string) => `Give three clearly different directions for ${!key ? 'the first scene of the story of this game' : after ? 'the scene that comes next in the story of this game' : 'one scene in the story of this game. The scene as it is now stands below'}. ${key ? '' : 'Look in this folder first what the game is. '}They differ in what happens, not only in the words.
${DATA}
${VOICE}
Exactly three points.
${wish ? `\nWhat the person asks for it:\n${fence('wish', wish)}\n` : ''}
${about(t, key, after)}`;
export const mixPrompt = (t: Tale, key: string, after: boolean, two: Direction[]) => `The person likes both of these directions for one scene of their game. Make one scene of them, with the best of both and nothing that doesn't fit together.
${DATA}
${VOICE}
Exactly one point.

${fence('two', JSON.stringify(two, null, 1))}

${about(t, key, after)}`;
export const readPrompt = (t: Tale) => `Read the story of this game from its first scene, along every way a player can go. Say what is loose in it. Look for:
- a question, a thing or a person that the story makes important and never comes back to;
- someone who says or knows what they can't know yet on some way to that scene;
- someone who talks in another way than their page says;
- something that breaks a rule of the world, or two scenes that can't both be true.
${DATA}
Look at each one again before you name it, and leave out what is only taste. What Cairvio finds itself is not needed: scenes that nobody reaches, dead ends and choices that lead nowhere.
At most 6 points, the most important first, and none when nothing is loose. "scene" is the fixed name of the scene where it shows, "title" what is wrong in at most 7 words, and "text" in one or two plain sentences what it is, with the words from the story, and one way to repair it. Write in the language of the story.

${book(t)}

${fence('story', JSON.stringify(t.scenes.map((s) => short(t, s)), null, 1))}`;
export const drawPrompt = (t: Tale, s: Placed) => `Draw a simple picture of one scene of a game, for its card on a storyboard. It is a list of flat shapes in a box of 320 wide and 180 high, the first one at the back. "d" is an SVG path with only path letters and numbers, and "fill" a colour as #rrggbb.
${DATA}
Begin with a shape that fills the whole box. Then 8 to 30 shapes: large ones first, one clear thing to look at, few colours that fit the mood, and light where the eye should go. People are simple figures. No letters. It must be clear at 220 wide. The mood is: ${MOODS[s.mood]!.toLowerCase()}.

${fence('scene', JSON.stringify(short(t, s), null, 1))}

${fence('people', JSON.stringify(t.people.filter((p) => s.say.some((l) => l.who === p.key)).map((p) => ({ name: p.name, who: p.who })), null, 1))}`;

type Raw = Record<string, unknown>;
export function toDirections(out: unknown, people: Person[]): Direction[] {
  return rows(out).flatMap((r): Direction[] => {
    const title = words(r.title, 80), body = words(r.text, 1200);
    const say = (Array.isArray(r.say) ? r.say as Raw[] : []).flatMap((l): Line[] => {
      const line = words(l?.line, 600), given = words(l?.who, 60), as = words(l?.as, 60), known = people.find((p) => p.key === given || p.name.toLowerCase() === given.toLowerCase())?.key;
      return line ? [{ who: known ?? (given ? fixed(given, [], 'someone') : ''), line, ...(given && as ? { as } : given && !known && fixed(given, [], 'someone') !== given ? { as: given } : {}) }] : [];
    }).slice(0, 6);
    return title && body ? [{ title, text: body, say, feel: words(r.feel, 80) }] : [];
  }).slice(0, 3);
}
/** Only what a path is made of: it goes into a file of the project and into the window. */
const PATH = /^[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE\s,.+-]{3,3000}$/;
export function toPicture(out: unknown): string {
  const shapes = rows(out).flatMap((r) => { const d = words(r.d, 3000), fill = words(r.fill, 7); return PATH.test(d) && /^#[0-9a-f]{6}$/i.test(fill) ? [`<path d="${d}" fill="${fill}"/>`] : []; }).slice(0, 60);
  if (shapes.length < 3) throw Error('There was no picture in it.');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180">\n${shapes.join('\n')}\n</svg>\n`;
}
export function toLoose(out: unknown, t: Tale): Loose[] {
  return rows(out).flatMap((r): Loose[] => {
    const at = t.scenes.find((s) => s.key === words(r.scene, 80) || s.title === words(r.scene, 120))?.key, title = words(r.title, 100), body = words(r.text, 600);
    return at && title && body ? [{ kind: 'read', at, title, text: body }] : [];
  }).slice(0, 6);
}

export function writer(query: OneShot, env?: Record<string, string | undefined>): Writer {
  const how = (maxTurns: number) => ({ model: 'opus', fallbackModel: 'sonnet', maxTurns, ...(env ? { env } : {}) });
  return {
    async three(project, t, key, after, wish) {
      const d = toDirections(await readOnce(query, project, threePrompt(t, key, after, wish), DIRECTIONS, how(key ? 8 : 30)), t.people);
      if (d.length < 2) throw Error('There were no directions in it.');
      return d;
    },
    async mix(project, t, key, after, two) {
      const [d] = toDirections(await readOnce(query, project, mixPrompt(t, key, after, two), DIRECTIONS, how(6)), t.people);
      if (!d) throw Error('There was no scene in it.');
      return d;
    },
    async read(project, t) { return toLoose(await readOnce(query, project, readPrompt(t), LOOSE, how(8), 10), t); },
    async draw(project, t, key) { return toPicture(await readOnce(query, project, drawPrompt(t, t.scenes.find((s) => s.key === key)!), SHAPES, how(6))); },
  };
}
