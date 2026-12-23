import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, rmdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { SessionInfo, SpikeNote, SpikePlace, SpikeRow } from '../shared/types';
import { folderOf, git } from './changes';
import { withTried } from './pointed';

/** Cairvio gives a spike a folder of its own, and calls it by this. */
export const isSpike = (topic: string | undefined): topic is string => /^spike-[\w-]+$/.test(topic ?? '');
const pageOf = (topic: string) => `docs/decisions/${topic}.md`;

/** What the agent has to know so that the window can show the spike. The way of working itself stays Cairvio's own. */
const ABOUT = `- When it compares ways, save a screenshot of each way in the spike's folder, named after the way, and open it with Read so the owner sees it.
- In the note, "What we learned" starts with the answer to the question in one plain sentence of at most 20 words, for someone who doesn't read code.
- When it compares ways, put the numbers in one table there: a column for each way, a row for each measure with its unit in every cell. Make the name of the way you would take bold.
- "Decision" starts with one of these: Build it, Change the idea, Drop it.
- "If we build it" starts with a line "Size: small", "Size: medium" or "Size: large", then at most 4 short points in plain words.
- The owner decides in the window, so after the note only say that it is ready.`;

const NOT_A_CARD = 'Question: ';
/** `typed`: the command as the person wrote it, which goes along as it is. A question that starts with a number would be read as a card, so it says what it is. */
export const trySomething = (question: string, card?: number, typed?: string) =>
  withTried(typed ?? `/spike ${[card && `#${card}`, `${!card && /^#?\d/.test(question.trim()) ? NOT_A_CARD : ''}${question.trim()}`].filter(Boolean).join(' ')}`, ABOUT);
/** The card and the question in a command, also one the person typed themselves. "3 ways to draw" is a question: a card stands alone, or has a # before it. */
export function spikeIn(text: string): { question: string; card?: number } | null {
  const rest = /^\/spike(?![\w-])([\s\S]*)$/.exec(text.trim())?.[1]?.trim();
  if (rest === undefined) return null;
  const m = /^(?:#(\d+)(?!\w)|(\d+)$)\s*([\s\S]*)$/.exec(rest);
  const card = Number(m?.[1] ?? m?.[2]);
  return { question: (m ? m[3]! : rest).replace(NOT_A_CARD, '').trim(), ...(card ? { card } : {}) };
}
/** What a question is called: its first line. */
export const headOf = (question: string) => question.trim().split('\n')[0]!.trim().slice(0, 300);

/** Said by the button "Build it". The spike is called by the name of its folder: its question can hold anyone's words. */
export const buildIt = (topic: string, card?: number) =>
  `/work ${card ? `${card} ` : ''}Build what the spike "${topic}" proved. Read ${pageOf(topic)} first${card ? ', and put what it proved on the card' : ' and make a card of it'}. Build it new, with its own plan and tests, and copy no code from the spike.`;
/** Said once the code is gone. */
export const threwAway = (topic: string) =>
  `I threw the try-out code of "${topic}" away. What it taught stays in ${pageOf(topic)}. When it has a card, say there what we learned and that we don't build it, and take the card off the list. Then ask me about saving the note.`;

const plain = (s: string) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const sections = (text: string) => text.split(/^##\s+/m).slice(1).map((s) => { const [head = '', ...rest] = s.split('\n'); return { head: plain(head), body: rest.join('\n').trim() }; });
const points = (text: string) => [...text.matchAll(/^\s*[-*]\s+(.+(?:\n {2,}(?![-*]).+)*)/gm)].map((m) => cap(plain(m[1]!)));
/** The first words that are no list, table, heading, picture or bare rule. */
const firstLine = (text: string) => plain(text.split(/\n\s*\n/).map((p) => p.trim().split(/\n(?=\s*(?:\||[-*]\s))/)[0]!).find((p) => p && !/^(?:[-*+]\s|\d+[.)]\s|[|#]|!\[|-{3,})/.test(p) && !/\n\s*\|?\s*:?-{2,}/.test(p)) ?? '') || points(text)[0] || '';
const sentence = (text: string) => /^.+?[.!?](?=\s+[A-Z“"]|$)/.exec(text)?.[0] ?? text;

const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
/** Whether a number is written with a point or a comma before its decimals. "1,250" alone could be either. */
function decimalOf(n: string): 'point' | 'comma' | 'either' | null {
  const [points, commas] = [n.split('.').length - 1, n.split(',').length - 1];
  if (!points && !commas) return null;
  if (points && commas) return n.lastIndexOf('.') > n.lastIndexOf(',') ? 'point' : 'comma';
  if (points > 1) return 'comma';
  if (commas > 1) return 'point';
  return /^0[.,]/.test(n) || !/[.,]\d{3}$/.test(n) ? (points ? 'point' : 'comma') : 'either';
}
/** The numbers of a row, only when they can lie side by side: one unit, and written in a way that means one thing. "yes" is no number. */
function numbersOf(row: string[]): number[] | null {
  const all = row.map((c) => /^[~≈<>]?\s*(\d[\d.,]*)\s*([\p{L}%€$°].*)?$/u.exec(plain(c)));
  if (!all.length || !all.every((m) => m !== null) || new Set(all.map((m) => (m[2] ?? '').trim().toLowerCase())).size > 1) return null;
  const ways = new Set(all.map((m) => decimalOf(m[1]!)).filter((w) => w !== null));
  const either = ways.delete('either');
  if (ways.size > 1 || (either && !ways.size)) return null;
  const numbers = all.map((m) => Number(ways.has('comma') ? m[1]!.replaceAll('.', '').replace(',', '.') : m[1]!.replaceAll(',', '')));
  return numbers.every(Number.isFinite) ? numbers : null;
}
const bold = (s: string) => /\*\*|__/.test(s);
/** The one name that stands out. All of them bold is only how the table looks. */
const pickedIn = (names: string[]) => (names.filter(bold).length === 1 ? names.findIndex(bold) : -1);
const NONE = { ways: [], rows: [] };

/** Whether the ways stand in the first column instead of in the heads. Null when the table doesn't tell. */
function sideways(table: string[][]): boolean | null {
  const [head, ...body] = table as [string[], ...string[][]];
  const first = plain(head[0] ?? '');
  if (pickedIn(head.slice(1)) >= 0) return false;
  if (pickedIn(body.map((r) => r[0] ?? '')) >= 0 || /^(?:the )?(?:ways?|options?|approach(?:es)?|versions?|variants?)\b/i.test(first)) return true;
  const rows = body.some((r) => numbersOf(r.slice(1)) && r.length > 2);
  const columns = body.length > 1 && head.slice(1).some((_, i) => numbersOf(body.map((r) => r[i + 1] ?? '')));
  return rows !== columns ? columns && head.length > 2 : !first || /^(?:measures?|metrics?|what)\b/i.test(first) ? false : null;
}

/** The first table of the note: the ways side by side. Written the other way round, it is turned. */
function compared(text: string): Pick<SpikeNote, 'ways' | 'rows'> {
  const lines = text.split('\n');
  const at = lines.findIndex((l, i) => l.includes('|') && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? ''));
  if (at < 0) return NONE;
  let table = [cellsOf(lines[at]!)];
  for (const l of lines.slice(at + 2)) { if (!l.includes('|')) break; table.push(cellsOf(l)); }
  const turn = sideways(table);
  if (turn === null) return NONE;
  if (turn) table = table[0]!.map((_, i) => table.map((r) => r[i] ?? ''));
  const heads = table[0]!.slice(1, 5);
  if (heads.length < 2 || heads.some((h) => !plain(h))) return NONE;
  const picked = pickedIn(heads);
  return {
    ways: heads.map((h, i) => ({ name: cap(plain(h)), ...(i === picked ? { picked: true as const } : {}) })),
    rows: table.slice(1, 6).map((r) => {
      const says = heads.map((_, i) => plain(r[i + 1] ?? ''));
      const numbers = numbersOf(says);
      const most = Math.max(...(numbers ?? [0]));
      return { label: cap(plain(r[0] ?? '')), cells: says.map((s, i) => ({ says: s, ...(numbers && most > 0 ? { part: numbers[i]! / most } : {}) })) };
    }),
  };
}

const NO_BUILD = /\b(?:do not|don['’]t|not)\s+build\b(?:\s+(?:it|this))?/gi;
/** What the decision starts with, and only when it says one thing: "Build nothing yet", or the three choices in a row, is no advice. */
function adviceIn(decision: string): SpikeNote['advice'] {
  const first = sentence(firstLine(decision)).replace(/^(?:decision\W+)?(?:we\s+(?:(?:should|will)\s+)?)?/i, '');
  if (/\?$|\b(?:yet|if|unless|until|once|later|maybe|or)\b/i.test(first)) return undefined;
  const rest = first.replace(NO_BUILD, 'drop it');
  const said = ([['build', /\bbuild (?:it|this)\b|^build\W*$/i], ['change', /\bchange (?:it|this|the idea)\b/i], ['drop', /\bdrop (?:it|this|the idea)\b|^drop\W*$/i]] as const).filter(([, test]) => test.test(rest)).map(([a]) => a);
  if (said.length !== 1 || !new RegExp(`^${said[0]}\\b`, 'i').test(rest) || /\b(?:not|nothing|never|no)\b/i.test(rest)) return undefined;
  return said[0];
}

/** A note as the window shows it. It is written by an agent or a person, so whatever isn't there, or could mean two things, is left out. */
export function readNote(raw: string, page: string, at = 0): SpikeNote {
  const text = raw.replace(/\r\n?/g, '\n').replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gm, '');
  const all = sections(text);
  // "## Decision: build it" says it in the heading already
  const part = (name: string) => { const x = all.find(({ head }) => head.toLowerCase().startsWith(name)); return x ? `${/^\s*[:–-]\s*(.+)/.exec(x.head.slice(name.length))?.[1] ?? ''}\n\n${x.body}`.trim() : ''; };
  const learned = part('what we learned'), build = part('if we build it');
  const advice = adviceIn(part('decision'));
  const size = /^\W*size\W+(small|medium|large)\W*$/im.exec(build)?.[1]?.toLowerCase() as SpikeNote['size'];
  return {
    page, at, question: plain(/^#\s+(.+)$/m.exec(text)?.[1] ?? '').replace(/^spike:\s*/i, '') || basename(page, '.md').replace(/^spike-/, '').replaceAll('-', ' '),
    answer: sentence(firstLine(learned)), ...(advice ? { advice } : {}),
    ...compared(learned.includes('|') ? learned : part('what we tried')), ...(size ? { size } : {}), covers: points(build).filter((p) => !/^size\b/i.test(p)).slice(0, 4),
  };
}

const noteAt = async (file: string, page: string) => readNote(await readFile(file, 'utf8'), page, (await stat(file)).mtimeMs);

/** When a folder was made: git writes this file then, and never again. Null when the folder isn't there. */
const madeAt = (folder: string) => stat(join(folder, '.git')).then((s) => s.mtimeMs, (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });

/** Whether the note was written after the folder was made. An earlier try-out can have had the same name, and git can put its note back later. */
async function writtenSince(project: string, page: string, made: number): Promise<boolean> {
  if ((await stat(join(project, page))).mtimeMs < made) return false;
  if ((await git(project, ['status', '--porcelain', '--', page])).trim()) return true;
  const saved = (await git(project, ['log', '-1', '--format=%ct', '--', page])).trim();
  return !saved || (Number(saved) + 1) * 1000 > made;
}

/**
 * What a spike taught, in the project's own folder where it stays, and whether its try-out code is still there. `was`: the folder this
 * session had before, so a later try-out with the same name isn't taken for it. Throws when git doesn't answer: that says nothing.
 */
export async function lookAtSpike(project: string, topic: string, was?: SpikePlace): Promise<{ note?: SpikeNote; folder: boolean; place?: SpikePlace }> {
  const page = pageOf(topic);
  const path = await folderOf(project, topic);
  const made = path && (await madeAt(path));
  const now = path && made ? { path, made } : null;
  // closed in git, and still held open by another program
  const held = was && !now && existsSync(was.path);
  const place = was ?? now;
  if (!place) return { folder: false };
  const note = await noteAt(join(project, page), page).catch(() => undefined);
  const own = note && (!was || !now || now.made === was.made) && (await writtenSince(project, page, place.made));
  return { place, folder: Boolean(held) || (now !== null && now.made === place.made), ...(own ? { note } : {}) };
}

/** Every idea that was tried here: what runs now, and what the notes of earlier ones say. */
export async function spikesOf(project: string, sessions: SessionInfo[]): Promise<SpikeRow[]> {
  const files = (await readdir(join(project, 'docs', 'decisions')).catch(() => [])).filter((f) => /^spike-[\w-]+\.md$/.test(f));
  const notes = (await Promise.all(files.map((f) => noteAt(join(project, 'docs', 'decisions', f), `docs/decisions/${f}`).catch(() => null)))).filter((n) => n !== null);
  const own = sessions.flatMap((s) => (s.spike ? [{ s, spike: s.spike }] : [])).sort((a, b) => b.s.updated - a.s.updated);
  const rows = notes.map((n): SpikeRow => {
    const by = own.find(({ spike }) => spike.note?.page === n.page);
    const into = by?.spike.into ? sessions.find((x) => x.id === by.spike.into) : undefined;
    const end = into ? (into.stages.includes('commit') ? 'built' : 'building') : by?.spike.end === 'dropped' ? 'drop' : by?.spike.end ? (n.advice === 'drop' ? 'drop' : 'known') : by?.spike.folder ? 'decide' : n.advice ?? 'known';
    return { topic: basename(n.page, '.md'), question: by?.spike.question || n.question, ...(n.answer ? { answer: n.answer } : {}), at: n.at, page: n.page, ...(by ? { session: by.s.id } : {}), state: end };
  });
  const running = own.filter(({ s }) => !rows.some((r) => r.session === s.id)).map(({ s, spike }): SpikeRow => ({ topic: s.id, question: spike.question, at: s.updated, session: s.id, state: spike.end ? 'drop' : 'trying' }));
  return [...running, ...rows].sort((a, b) => b.at - a.at);
}

const OPEN = 'Its folder is still open in another program. Close that first, then try again.';
/** Cairvio's own way to throw a spike away. It can't be undone, so only when this try-out's own note is there. Null when the code is gone, and otherwise why it isn't. */
export async function dropSpike(program: string, project: string, topic: string, was?: SpikePlace): Promise<string | null> {
  if (!isSpike(topic)) return 'Only a try-out can be thrown away like this.';
  const found = await lookAtSpike(project, topic, was).catch(() => null);
  if (!found) return 'Git didn’t answer, so nothing was thrown away. Try it again.';
  if (!found.folder || !found.place) return null;
  if (!found.note) return 'It isn’t sure that what this try-out taught is written down, so nothing was thrown away. Ask for its note first.';
  const { path } = found.place;
  const said = await new Promise<string>((done) => {
    execFile('node', [program, 'session', '--drop', topic], { cwd: project, windowsHide: true, timeout: 120_000, maxBuffer: 8 << 20 }, (e, out, err) => done(e ? `${err}\n${out}`.trim() : ''));
  });
  if (!existsSync(path)) return null;
  if (await folderOf(project, topic).catch(() => path)) return said.split('\n').filter(Boolean).slice(-4).join('\n') || OPEN;
  // git let go of it already, and what is left is an empty folder: that one goes too, and nothing else
  return rmdir(path).then(() => null, (e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? null : e.code === 'ENOTEMPTY' ? `Something stayed behind in ${path}. Close what is open there, then delete that folder yourself.` : OPEN));
}
