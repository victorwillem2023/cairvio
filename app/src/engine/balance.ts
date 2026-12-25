import { spawn } from 'node:child_process';
import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { BALANCE_FILE, fit, MOVED, TIMES, type Balance, type Job, type Num, type Player, type Round, type Thing } from '../shared/balance';
import { git } from './changes';
import { ownNode } from './computer';
import { knobOf, withValues } from './feel';
import { FEEL_FILE } from './feel-words';
import { unlink } from './pages';
import { withBrief } from './pointed';
import { saveFile } from './save';
import { blocked } from './settings';
import { resourceName, spotsIn, withSpot } from './spots';
import { commit } from './starting';
import { endTree } from './workshop';

const FILES = { feel: FEEL_FILE, balance: BALANCE_FILE } as const;
const HELPERS = ['play.gd', 'tests/play.gd', 'tools/play.gd'];
const open = (files: string[]) => `Your numbers are in your game. ${files.map((f) => basename(f)).join(' and ')} already had changes that weren’t committed, so your numbers there wait for the same commit.`;
/** How long a round may last in the game, in seconds. */
const LONGEST = 600;
/** play.mjs plays no more than this at once. */
const MOST_ROUNDS = 1000;
/** A name that can stand before a = on the command line. */
const KEY = /^[^\s=,-][^\s=,]{0,79}$/;

export const MAKE_BALANCE = withBrief('Get my game ready for the Balance page, so I can change how hard it is and have AI players try it.', `- Use the skill \`balance:balance\`. It says how the numbers and the players have to look.
- The game plays exactly as it does now: only where its numbers stand changes.
- At the end, play 20 rounds with each player, and tell me in a few words how they did.`);

const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const line = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim().slice(0, most) : '');
const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The folder of the Godot game: the one nearest to the top of the project. */
async function gameIn(project: string): Promise<string | null> {
  if (existsSync(join(project, 'project.godot'))) return '';
  const all = (await git(project, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ':(glob)**/project.godot']).catch(() => '')).split('\0').filter(Boolean);
  return all.map((f) => dirname(f)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)).find((f) => existsSync(join(project, f, 'project.godot'))) ?? null;
}
/** A file of the game. One that a link leads out of the project is not the game's to read or write. */
function fileIn(project: string, path: string): { is: Buffer; path: string } | null {
  const file = join(project, path);
  if (!lstatSync(file, { throwIfNoEntry: false })) return null;
  let to = '';
  try { to = realpathSync.native(file); } catch { /* a link to nothing */ }
  const home = realpathSync.native(project);
  if (!to.startsWith(home + sep)) throw Error(`“${path}” leads to a place outside this project, so Cairvio leaves it alone.`);
  // with a link in the project it is the file behind it that is written later, so the link stays
  return { is: readFileSync(file), path: relative(home, to) };
}

/** Where a number stands when the game keeps it in a file of its own. `nth`: which of the numbers that `way` names. */
interface Home { path: string; file: string; way: string; nth: number }
/** The files that a way such as "data/foes/*.tres" names. A star stands for a file, never for a folder. */
function filesOf(project: string, game: string, asked: string): string[] {
  const folder = dirname(asked), name = basename(asked);
  if (!name.includes('*')) return [asked];
  const [before = '', after = ''] = name.split('*');
  // the folder itself can be a link out of the project; each file is looked at when it is read
  return existsSync(join(project, game, folder)) ? readdirSync(join(project, game, folder)).filter((f) => f.length >= before.length + after.length && f.startsWith(before) && f.endsWith(after)).sort().map((f) => `${folder}/${f}`) : [];
}
/** Every number of the file, however many, and the names of those that can't stand in the table. `look`: reads another file of the game. */
function numsIn(text: string, file: Num['file'], look: (asked: string) => { file: string; text: string; path: string }[]): { nums: Num[]; left: string[]; lost: string[]; homes: Map<string, Home> } {
  const all: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!plain(all)) throw Error('no object');
  const left: string[] = [], lost: string[] = [], homes = new Map<string, Home>(), broken = new Set<string>();
  const every = Object.entries(all).flatMap(([key, v]): Num[] => {
    const one = (k: string, value: unknown, row: string): Num[] => {
      const knob = KEY.test(k) ? knobOf(k, value) : null;
      if (!knob) return [];
      const { kept: _, moved: _moved, ...n } = knob;
      return [{ ...n, ...(row ? { row } : {}), file }];
    };
    const at = file === 'balance' && plain(v) && typeof v.at === 'string' ? /^(\S.*?)\s+(\S+)$/.exec(v.at.trim()) : null;
    if (at && plain(v)) {
      const [, asked = '', way = ''] = at, many = asked.includes('*'), files = look(asked), found = files.flatMap((f) => { try { return spotsIn(f.text, f.file, way).map((s, nth) => ({ ...s, ...f, nth })); } catch { broken.add(f.file); return []; } });
      const its = found.flatMap((s) => {
        const names = [...(many ? [basename(s.file).replace(/\.[^.]+$/, '')] : []), ...s.names], row = [...(many ? [resourceName(s.text, s.file)] : []), ...s.row].join(', ');
        const k = [key, ...names.map((n) => n.replace(/[\s=,]+/g, '_'))].join('.'), n = one(k, { ...v, value: s.value }, line(row, 40) || line(v.row, 40));
        if (n.length) homes.set(k, { path: s.path, file: s.file, way, nth: s.nth });
        return n;
      });
      if (!its.length && !files.some((f) => broken.has(f.file))) lost.push(`“${line(v.name, 40) || line(key, 40)}” is said to stand in ${line(v.at, 80)}, and no number is there. Ask your agent to look.`);
      return its;
    }
    const n = one(key, v, plain(v) ? line(v.row, 40) : '');
    if (!n.length && (real(v) || (plain(v) && 'value' in v))) left.push(line(key, 40));
    return n;
  });
  for (const f of broken) lost.push(`${f} can’t be read, so its numbers aren’t here. Ask your agent to repair it.`);
  // two things with one name: a change to one of them could land on the other, so neither can be changed here
  const times = new Map<string, number>();
  for (const n of every) times.set(n.key, (times.get(n.key) ?? 0) + 1);
  const twice = [...times].filter(([, n]) => n > 1).map(([k]) => k);
  for (const k of twice) homes.delete(k);
  if (twice.length) lost.push(`Left out, because more than one thing has that name: ${twice.slice(0, 3).map((k) => `“${k}”`).join(', ')}${twice.length > 3 ? ` and ${twice.length - 3} more` : ''}. Ask your agent to give each its own id.`);
  return { nums: every.filter((n) => times.get(n.key) === 1), left, lost, homes };
}

interface Read { balance: Balance; texts: Partial<Record<Num['file'], string>>; paths: Partial<Record<Num['file'], string>>; homes: Map<string, Home>; /** The other files of the game with numbers in them. */ others: Map<string, string> }
async function read(project: string): Promise<Read> {
  const game = await gameIn(project), odd: string[] = [], texts: Read['texts'] = {}, paths: Read['paths'] = {}, homes: Read['homes'] = new Map(), others: Read['others'] = new Map();
  if (game === null) return { balance: { game, nums: [], ready: false, mark: '' }, texts, paths, homes, others };
  const nums = new Map<string, Num>();
  // a file with many numbers is read once
  const seen = new Map<string, { file: string; text: string; path: string } | null>();
  const look = (asked: string) => filesOf(project, game, asked).flatMap((file) => {
    let f = seen.get(file);
    if (f === undefined) {
      let found: ReturnType<typeof fileIn> = null;
      try { found = fileIn(project, join(game, file)); } catch (e) { odd.push((e as NodeJS.ErrnoException).code ? `${file} can’t be read, so its numbers aren’t here.` : (e as Error).message); }
      if (found && !isUtf8(found.is)) { odd.push(`${file} isn’t saved as UTF-8, so its accents would break here. Save it as UTF-8 in your editor, or ask your agent.`); found = null; }
      f = found && { file, text: found.is.toString('utf8'), path: found.path };
      seen.set(file, f);
      if (f) others.set(f.path, f.text);
    }
    return f ? [f] : [];
  });
  for (const file of ['balance', 'feel'] as const) {
    const path = join(game, FILES[file]);
    try {
      const found = fileIn(project, path);
      if (!found) continue;
      // in another encoding the accents would be broken for good at the next Keep
      if (!isUtf8(found.is)) throw Error(`${FILES[file]} isn’t saved as UTF-8, so its accents would break here. Save it as UTF-8 in your editor, or ask your agent.`);
      const text = found.is.toString('utf8');
      texts[file] = text;
      paths[file] = found.path;
      const { nums: all, left, lost, homes: its } = numsIn(text, file, look);
      odd.push(...lost.slice(0, 5));
      its.forEach((h, k) => homes.set(k, h));
      if (left.length) odd.push(`Not shown here from ${FILES[file]}: ${left.slice(0, 5).map((k) => `“${k}”`).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}. Ask your agent to write them the way the Balance page reads them.`);
      for (const n of all) {
        if (nums.has(n.key)) odd.push(`“${n.name}” stands in both ${BALANCE_FILE} and ${FEEL_FILE}. Here you change the one in ${BALANCE_FILE}. Ask your agent to take the other one out.`);
        else nums.set(n.key, n);
      }
    } catch (e) { odd.push(e instanceof SyntaxError || (e as Error).message === 'no object' ? `${FILES[file]} can’t be read, so its numbers aren’t here. Ask your agent to repair it.` : (e as Error).message); }
  }
  const helper = HELPERS.map((h) => { try { return fileIn(project, join(game, h))?.is.toString('utf8') ?? null; } catch { return null; } }).find((t) => t !== null) ?? '';
  const ready = ['state', 'turn', 'by', 'players'].every((f) => new RegExp(`^func ${f}\\(`, 'm').test(helper));
  const mark = createHash('sha256').update(JSON.stringify([game, texts, ...others.size ? [[...others].sort()] : []])).digest('hex');
  return { balance: { game, nums: [...nums.values()], ready, mark, ...(odd.length ? { odd } : {}) }, texts, paths, homes, others };
}
export const readBalance = async (project: string): Promise<Balance> => (await read(project)).balance;

/** Between the limits of each number, and only numbers the game has. */
export function valuesFor(nums: Num[], values: unknown): Record<string, number> {
  const asked = plain(values) ? values : {};
  return Object.fromEntries(nums.flatMap((n) => { const v = Object.hasOwn(asked, n.key) ? asked[n.key] : undefined; return real(v) ? [[n.key, fit(n, v)]] : []; }));
}
/** The job as it can be played, whatever the window asked. */
export function jobFor(nums: Num[], job: Job): Job {
  const n = nums.find((x) => x.key === job.vary?.key), at = n && Array.isArray(job.vary?.at) ? [...new Set(job.vary.at.slice(0, 5).map((v) => valuesFor([n], { [n.key]: v })[n.key]).filter(real))] : [];
  const values = valuesFor(nums, job.values);
  if (n) delete values[n.key];
  return { values, times: TIMES.find((t) => t === job.times) ?? TIMES[1], ...(n && at.length ? { vary: { key: n.key, at } } : {}) };
}

/** Writes only the numbers that differ, and commits those files, as long as the project folder is on main. A file with other changes in it that wait to be committed is left at that: those are somebody's work. */
export async function keepBalance(project: string, values: Record<string, number>, mark: string): Promise<Balance> {
  const { balance: b, texts, paths, homes, others } = await read(project);
  if (b.game === null || b.mark !== mark) throw Error(MOVED);
  const now = valuesFor(b.nums, values), changed = b.nums.filter((n) => now[n.key] !== undefined && now[n.key] !== n.value);
  const put = (['feel', 'balance'] as const).flatMap((file) => {
    const mine = changed.filter((n) => n.file === file && !homes.has(n.key));
    return mine.length ? [{ path: paths[file]!, text: withValues(texts[file]!, Object.fromEntries(mine.map((n) => [n.key, now[n.key]!]))) }] : [];
  });
  const away = new Map<string, string>();
  for (const n of changed) {
    const h = homes.get(n.key);
    if (!h) continue;
    const text = away.get(h.path) ?? others.get(h.path)!;
    away.set(h.path, withSpot(text, h.file, spotsIn(text, h.file, h.way)[h.nth]!, now[n.key]!));
  }
  put.push(...[...away].map(([path, text]) => ({ path, text })));
  const files = put.map((p) => p.path.replaceAll('\\', '/')), commits = put.length > 0 && Boolean(await git(project, ['rev-parse', '--git-dir']).catch(() => '')) && !(await blocked(project));
  const waits: string[] = [];
  if (commits) for (const f of files) if ((await git(project, ['status', '--porcelain', '--', f])).trim()) waits.push(f);
  if ((await readBalance(project)).mark !== mark) throw Error(MOVED); // git took a moment
  for (const { path, text } of put) { unlink(project, `${path}.next`); saveFile(join(project, path), text); }
  if (commits) await commit(project, files.filter((f) => !waits.includes(f)), `Balance: ${changed.length === 1 ? `${changed[0]!.row && homes.has(changed[0]!.key) ? `${changed[0]!.row}, ${changed[0]!.name.toLowerCase()}` : changed[0]!.name} ${now[changed[0]!.key]!}` : `${changed.length} numbers`}`);
  return { ...await readBalance(project), ...(waits.length ? { note: open(waits) } : {}) };
}

/** Plays rounds of a game without anybody. */
export interface Rounds {
  read(project: string): Promise<Balance>;
  keep(project: string, values: Record<string, number>, mark: string): Promise<Balance>;
  who(folder: string, stop: AbortSignal): Promise<{ players: Player[]; things: Thing[] }>;
  play(folder: string, players: Player[], job: Job, onRound: (r: Round) => void, stop: AbortSignal): Promise<void>;
}

/** What the game says of its players and of what stands where. It is the game's text, so it is only taken in when it fits. */
export function whoFrom(from: unknown): { players: Player[]; things: Thing[] } {
  const v = plain(from) ? from : {}, players = plain(v.players) ? v.players : {}, map = Array.isArray(v.map) ? v.map as unknown[] : [];
  return {
    players: Object.entries(players).flatMap(([key, name]) => (/^[a-z][a-z0-9_]{0,39}$/.test(key) && line(name, 40) ? [{ key, name: line(name, 40) }] : [])).slice(0, 8),
    things: map.slice(0, 500).flatMap((t) => (plain(t) && real(t.x) && real(t.y) ? [{ x: t.x, y: t.y, r: real(t.r) && t.r > 0 ? t.r : 0, name: line(t.name, 40) }] : [])),
  };
}
/** So many things that somebody ends with fit on the page. */
const MOST_HAD = 8;
export function roundFrom(text: string): Round | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!plain(v) || typeof v.by !== 'string' || !real(v.seconds)) return null;
  const state = plain(v.state) ? v.state : {}, at = Array.isArray(state.at) ? state.at as unknown[] : [];
  const had = Object.entries(state).filter((e): e is [string, number] => real(e[1])).slice(0, MOST_HAD).map(([k, n]): [string, number] => [line(k.replaceAll('_', ' '), 24), n]);
  return { by: v.by, end: line(v.end, 40).toLowerCase(), seconds: v.seconds, ...(real(at[0]) && real(at[1]) ? { at: [at[0], at[1]] as [number, number] } : {}), ...(had.length ? { had: Object.fromEntries(had) } : {}), values: plain(v.turns) ? Object.fromEntries(Object.entries(v.turns).filter((e): e is [string, number] => real(e[1]))) : {} };
}

export const gameRounds = (script: string, env: () => NodeJS.ProcessEnv): Rounds => {
  const run = (args: string[], onLine: (l: string) => void, stop: AbortSignal) => new Promise<void>((done, fail) => {
    if (stop.aborted) { done(); return; }
    const node = ownNode();
    const child = spawn(node ?? process.execPath, [script, ...args], { env: { ...env(), CAIRVIO_HELD: '1', ...(node ? {} : { ELECTRON_RUN_AS_NODE: '1' }) }, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdin.on('error', () => undefined);
    let late: NodeJS.Timeout | undefined;
    // letting go of its line has it end its games and clear up; one that hangs is ended after that
    const halt = () => { child.stdin.end(); late = setTimeout(() => endTree(child), 5000); };
    stop.addEventListener('abort', halt, { once: true });
    let wrong = '';
    createInterface({ input: child.stdout }).on('line', onLine);
    child.stderr.setEncoding('utf8').on('data', (d: string) => { wrong = (wrong + d).slice(-4000); });
    child.on('error', fail);
    child.on('close', (code) => {
      clearTimeout(late);
      stop.removeEventListener('abort', halt);
      if (stop.aborted || !code) done();
      else fail(Error(/Godot was not found/.test(wrong) ? 'Godot isn’t on this computer yet. Get it under Settings, Plugins.' : wrong.trim() ? `Your game couldn’t be played: ${line(wrong, 400)}` : 'Your game says there is a mistake in it. Ask your agent to look.'));
    });
  });
  return {
    read: readBalance, keep: keepBalance,
    async who(folder, stop) {
      let said: unknown;
      await run(['who', folder], (l) => { if (l.startsWith('{')) try { said = JSON.parse(l); } catch { /* the next line may be it */ } }, stop);
      return whoFrom(said);
    },
    async play(folder, players, job, onRound, stop) {
      const turns = [...Object.entries(job.values).map(([k, v]) => `${k}=${v}`), ...(job.vary ? [`${job.vary.key}=${job.vary.at.join(',')}`] : [])].flatMap((t) => ['--turn', t]);
      let many = 0;
      await run(['runs', folder, '--each', '--by', players.map((p) => p.key).join(','), '--times', String(job.times), '--most', String(LONGEST), ...turns], (l) => {
        const r = l.startsWith('@round ') ? roundFrom(l.slice(7)) : null;
        if (r) { many++; onRound(r); }
      }, stop).catch((e: unknown) => { if (many < countOf(players, job)) throw e; }); // a warning of the game after all rounds is no reason to lose them
    },
  };
};
export const countOf = (players: Player[], job: Job) => players.length * job.times * (job.vary?.at.length ?? 1);
/** Fewer rounds when it would be more than can be played at once. */
export const fitting = (players: Player[], job: Job): Job => (countOf(players, job) > MOST_ROUNDS ? { ...job, times: Math.floor(MOST_ROUNDS / players.length / (job.vary?.at.length ?? 1)) } : job);
