import { rmSync } from 'node:fs';
import type { Edit, NewPart, PartNow, Thought } from '../shared/partmap';
import type { NextVersion, Piece } from '../shared/rounds';
import { DATA, fence, list, readOnce, rows, type OneShot } from './reader';
import { at, calm, lf, loud, pageOf, part, partsOf, put, read, write } from './pages';
import { finishNext, flat, linkPiece, makePiece, meetWith, movePiece, NEXT, nestPiece, pageMine, pageOfPiece, pageWith, readMore, readNext, readPieces, saveNext, stamp } from './rounds';
import { aboutApp } from './storm';
import { Wrote } from './wrote';

// What the person changes on the map and on the page of a part. Every change is written at once, and committed when they leave.

/** What these pages wrote, until it is committed. */
export const wroteParts = new Wrote();
/** Each page as it was before the last change here, so one press puts it back. `after`: what this wrote; null when it was thrown away. */
const before = new Map<string, { path: string; was: string; after: string | null }>();
const nameOf = (project: string, key: string) => `${project}\n${key}`;
const CHANGED = 'This page was changed somewhere else just now. It stands here as it is now.';
const MOST = 20_000;

const canGoBack = (project: string, key: string) => { const b = before.get(nameOf(project, key)); return Boolean(b) && read(project, b!.path) === b!.after; };
export const partNow = (project: string, key: string): PartNow => ({ piece: pageOfPiece(project, key).piece, more: readMore(project, key), back: canGoBack(project, key) });

/** `to` a heading: its words are changed only on top of what the person saw. */
function under(project: string, key: string, head: string, how: (body: string) => string) {
  const { path, page } = pageOfPiece(project, key), parts = partsOf(page), had = parts.find((p) => p.head.toLowerCase() === head.toLowerCase());
  const body = how(had?.body ?? '');
  // without words the heading stays, as the person may have put it there to fill
  if (had) had.body = body; else if (body || /\S/.test(head)) { if (body) put(parts, head, body); else parts.push({ head, body }); }
  write(project, path, pageOf(parts));
}
const line = (t: string, most = 300) => { const l = flat(t); if (!l) throw Error('Write something first.'); if (l.length > most) throw Error(`Keep it under ${most} letters.`); return l; };
const add = (body: string, item: string) => [body, item].filter(Boolean).join('\n');
/** Changes one item with a box in front, and leaves every other line as it is. */
function item(body: string, text: string, how: (line: string) => string | null) {
  let found = false;
  const out = body.split('\n').flatMap((l) => { if (found || /^[-*]\s+\[[ xX]\]\s+(.+?)\s*$/.exec(l)?.[1] !== text) return [l]; found = true; const to = how(l); return to === null ? [] : [to]; });
  if (!found) throw Error(CHANGED);
  return out.join('\n').trim();
}

/** The names of headings that Cairvio reads itself, so nobody makes a block of their own that it would read as something else. */
const TAKEN = /^(rounds|what it is|must not become|open questions|made of|versions|needs|tests|together|looks)$/i;
function change(project: string, key: string, e: Edit, seen?: string) {
  const { path, page, piece } = pageOfPiece(project, key), now = stamp(new Date());
  if ('step' in e) movePiece(project, key, { from: e.from, to: e.step });
  else if ('why' in e) {
    const why = line(e.why), parts = partsOf(page), all = part(parts, 'Rounds').split('\n'), last = all.findLastIndex((l) => /^[-*]\s+\d{4}-\d\d-\d\d.*?:/.test(l));
    if (last < 0) throw Error(CHANGED);
    all[last] = all[last]!.replace(/^([-*]\s+\d{4}-\d\d-\d\d(?: \d\d:\d\d)?,\s*[^:]+:).*$/, (_, top: string) => `${top} ${why}`);
    put(parts, 'Rounds', all.join('\n'));
    write(project, path, pageOf(parts));
  } else if ('still' in e) write(project, path, pageWith(page, { ...piece, tested: now }));
  else if ('code' in e) { const { code: _, seen: _s, ...rest } = piece; write(project, path, pageWith(page, { ...rest, ...(e.code ? { code: e.code } : {}) })); }
  else if ('meet' in e) {
    const had = piece.meets?.find((m) => m.with === e.meet);
    if ((had?.at ?? '') !== e.was || (e.to && !readPieces(project).pieces.some((p) => p.key === e.meet))) throw Error(CHANGED);
    if (e.to && !['good', 'bad', 'none', 'said'].includes(e.to.how)) throw Error('That is no answer Cairvio knows.');
    const prints = seen?.split(' ') as [string, string] | undefined;
    under(project, key, 'Together', (body) => meetWith(body, e.meet, e.to && { how: e.to.how, says: e.to.says.trim() ? line(e.to.says) : '', at: now, ...(prints ? { prints } : {}) }));
  } else if ('uses' in e) linkPiece(project, key, e.uses);
  else if ('mine' in e) write(project, path, pageMine(page, piece, e.mine));
  else if ('within' in e) nestPiece(project, key, e.within);
  else if ('line' in e) {
    const text = flat(e.text);
    under(project, key, e.line, (body) => { if (loud(flat(body)) !== e.was) throw Error(CHANGED); return text ? calm(line(text, 1000)) : ''; });
  } else if ('head' in e) {
    const head = line(e.head, 60);
    if (TAKEN.test(head)) throw Error(`“${head}” is a name that Cairvio uses itself. Give it another one.`);
    if (e.text.length > MOST) throw Error('This is too long for one block. Give it a page in Docs.');
    under(project, key, head, (body) => { if (loud(body) !== e.was) throw Error(CHANGED); return calm(e.text.replaceAll('\r\n', '\n')); });
  } else if ('ask' in e) { const q = line(e.ask).replace(/[?\s]*$/, '?'); under(project, key, 'Open questions', (body) => add(body, `- [ ] ${q}`)); }
  else if ('answer' in e) under(project, key, 'Open questions', (body) => item(body, e.to, () => `- [x] ${e.to.replace(/[?\s]*$/, '?')}: ${line(e.answer)}`));
  else if ('made' in e) { const text = line(e.made, 80); under(project, key, 'Made of', (body) => (new RegExp(`^[-*]\\s+\\[[ xX]\\]\\s+${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm').test(body) ? item(body, text, () => `- [${e.done ? 'x' : ' '}] ${text}`) : add(body, `- [${e.done ? 'x' : ' '}] ${text}`))); }
  else if ('tried' in e) {
    if (!Number.isInteger(e.people) || e.people < 1 || e.people > 9999) throw Error('How many people tried it?');
    under(project, key, 'Tests', (body) => add(body, `- ${now}, ${e.people} ${e.people === 1 ? 'person' : 'people'}: ${line(e.tried, 1000)}`));
    const after = pageOfPiece(project, key);
    write(project, path, pageWith(after.page, { ...after.piece, tested: now }));
  } else throw Error('That can’t be changed here.');
}

/** The person looked at the part itself, so what its code holds now is what they saw. */
export const isLook = (e: Edit) => 'step' in e || 'still' in e || 'tried' in e;
/** One change, with the way back kept. When it goes wrong halfway, the page stays as it was. `seen`: what the code of the part holds now, and for a pair that of both. */
export function editPart(project: string, key: string, e: Edit, seen?: string): PartNow {
  const { path, piece } = pageOfPiece(project, key), was = read(project, path)!;
  if ('grow' in e) return grow(project, key, e.grow, piece);
  try {
    change(project, key, e, seen);
    if (isLook(e)) { const now = pageOfPiece(project, key), { seen: _, ...bare } = now.piece; write(project, path, pageWith(now.page, seen ? { ...bare, seen } : bare)); }
  } catch (x) { if (read(project, path) !== was) write(project, path, lf(was)); throw x; }
  const after = read(project, path);
  // the reason comes right behind the step, and goes back with it
  if (after !== was) before.set(nameOf(project, key), { path, was: 'why' in e && canStep(project, key, was) ? before.get(nameOf(project, key))!.was : was, after });
  wroteParts.add(project, [path]);
  return partNow(project, key);
}
const canStep = (project: string, key: string, was: string) => before.get(nameOf(project, key))?.after === was;

/** A small thing inside gets a page of its own. */
function grow(project: string, key: string, text: string, { kind }: Piece): PartNow {
  const { path, page } = pageOfPiece(project, key), parts = partsOf(page), left = item(part(parts, 'Made of'), text, () => null);
  const made = makePart(project, { kind: kind === 'character' ? 'other' : kind, name: text, within: key });
  put(parts, 'Made of', left);
  write(project, path, pageOf(parts));
  before.delete(nameOf(project, key));
  wroteParts.add(project, [path]);
  return made;
}
/** Only parts that are there. */
const usable = (project: string, uses: string[] = []) => { const { pieces } = uses.length ? readPieces(project) : { pieces: [] }; return uses.filter((u) => pieces.some((x) => x.key === u)); };
export function makePart(project: string, p: NewPart): PartNow {
  const name = line(p.name, 80), { key } = makePiece(project, { kind: p.kind, name, is: (p.is ?? '').slice(0, 1000), not: (p.not ?? '').slice(0, 1000), ...(p.within ? { within: p.within } : {}), uses: usable(project, p.uses) });
  wroteParts.add(project, [pageOfPiece(project, key).path]);
  return partNow(project, key);
}
export function removePart(project: string, key: string) {
  const { path, piece } = pageOfPiece(project, key);
  if (path.startsWith('characters/') && readMore(project, key).others.length) throw Error(`“${piece.name}” also stands in Characters and Story. Take them away there.`);
  before.set(nameOf(project, key), { path, was: read(project, path)!, after: null });
  rmSync(at(project, path));
  wroteParts.add(project, [path]);
}
export function partBack(project: string, key: string) {
  const b = before.get(nameOf(project, key));
  if (!b || !canGoBack(project, key)) throw Error('Something else changed there meanwhile, so it stays as it is now.');
  write(project, b.path, lf(b.was));
  before.delete(nameOf(project, key));
  wroteParts.add(project, [b.path]);
}
/** The choice of the next version, on top of the one the person saw. */
function onNext<T>(project: string, was: NextVersion | null, how: () => T): T {
  if (JSON.stringify(readNext(project)) !== JSON.stringify(was)) throw Error('The next version was changed somewhere else just now. It stands here as it is now.');
  const out = how();
  wroteParts.add(project, [NEXT]);
  return out;
}
export const keepNext = (project: string, to: NextVersion, was: NextVersion | null) => onNext(project, was, () => { saveNext(project, to); return readNext(project); });
export const doneNext = (project: string, was: NextVersion) => onNext(project, was, () => { finishNext(project, stamp(new Date()).slice(0, 10)); return null; });
export const keepParts = (project: string) => wroteParts.commit(project, 'The parts of this project');

const text = { type: 'string' } as const, THOUGHTS = list({ kind: text, name: text, is: text }, ['kind', 'name', 'is']);
export type PartFinder = (project: string, kinds: readonly [string, string][]) => Promise<Thought[]>;
/** What Claude thought of, as far as it can be a part here. */
export function thoughtsOf(out: unknown, kinds: readonly [string, string][], had: readonly string[]): Thought[] {
  const seen = new Set(had.map((n) => n.toLowerCase()));
  return rows(out).flatMap((r): Thought[] => {
    const name = flat(String(r.name ?? '')), is = flat(String(r.is ?? '')), kind = String(r.kind ?? '');
    if (!name || name.length > 60 || !is || is.length > 300 || seen.has(name.toLowerCase()) || !kinds.some(([k]) => k === kind)) return [];
    seen.add(name.toLowerCase());
    return [{ kind, name, is }];
  }).slice(0, 5);
}
export const partFinder = (query: OneShot, env?: Record<string, string | undefined>): PartFinder => async (project, kinds) => {
  const had = readPieces(project).pieces.map((p) => p.name);
  const prompt = `Name the three to five parts that this app or game is made of first, for its owner, who doesn't read code. A part is one thing that can be tried by itself, such as a mechanic, a place or a screen. Read the pages of the project first, and its code where they don't tell.
${DATA}
Take what is really there or what the owner said they want. Don't make up features. For each part:
- "kind": one of ${kinds.map(([k, n]) => `"${k}" (${n})`).join(', ')}.
- "name": two or three plain words, in the language of its pages.
- "is": what it is for the person who uses it, in one short sentence without technical words.
${had.length ? `These are there already, so leave them out: ${JSON.stringify(had.slice(0, 200))}.\n` : ''}
${fence('about', await aboutApp(project))}`;
  const found = thoughtsOf(await readOnce(query, project, prompt, THOUGHTS, { model: 'sonnet', maxTurns: 20, ...(env ? { env } : {}) }, 4), kinds, had);
  if (!found.length) throw Error('Claude found no parts this time. Try it again, or name the first one yourself.');
  return found;
};
export const practicePartFinder: PartFinder = (_, kinds) => Promise.resolve([
  { kind: kinds[0]![0], name: 'Pick a loop', is: 'You choose how long you want to walk, and see three ways to go.' },
  { kind: kinds.find(([k]) => k === 'page' || k === 'place')![0], name: 'The map', is: 'You see where you are, and which way is quiet.' },
  { kind: 'system', name: 'Quiet roads', is: 'It knows which roads have little traffic.' },
]);
