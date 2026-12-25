import { spawn } from 'node:child_process';
import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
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

/** Every number of the file, however many, and the names of those that can't stand in the table. */
function numsIn(text: string, file: Num['file']): { nums: Num[]; left: string[] } {
  const all: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!plain(all)) throw Error('no object');
  const left: string[] = [];
  const nums = Object.entries(all).flatMap(([key, v]) => {
    const k = KEY.test(key) ? knobOf(key, v) : null, row = plain(v) ? line(v.row, 40) : '';
    if (!k) { if (real(v) || (plain(v) && 'value' in v)) left.push(line(key, 40)); return []; }
    const { kept: _, moved: _moved, ...n } = k;
    return [{ ...n, ...(row ? { row } : {}), file }];
  });
  return { nums, left };
}

interface Read { balance: Balance; texts: Partial<Record<Num['file'], string>>; paths: Partial<Record<Num['file'], string>> }
async function read(project: string): Promise<Read> {
  const game = await gameIn(project), odd: string[] = [], texts: Read['texts'] = {}, paths: Read['paths'] = {};
  if (game === null) return { balance: { game, nums: [], ready: false, mark: '' }, texts, paths };
  const nums = new Map<string, Num>();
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
      const { nums: all, left } = numsIn(text, file);
      if (left.length) odd.push(`Not shown here from ${FILES[file]}: ${left.slice(0, 5).map((k) => `“${k}”`).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}. Ask your agent to write them the way the Balance page reads them.`);
      for (const n of all) {
        if (nums.has(n.key)) odd.push(`“${n.name}” stands in both ${BALANCE_FILE} and ${FEEL_FILE}. Here you change the one in ${BALANCE_FILE}. Ask your agent to take the other one out.`);
        else nums.set(n.key, n);
      }
    } catch (e) { odd.push(e instanceof SyntaxError || (e as Error).message === 'no object' ? `${FILES[file]} can’t be read, so its numbers aren’t here. Ask your agent to repair it.` : (e as Error).message); }
  }
  const helper = HELPERS.map((h) => { try { return fileIn(project, join(game, h))?.is.toString('utf8') ?? null; } catch { return null; } }).find((t) => t !== null) ?? '';
  const ready = ['state', 'turn', 'by', 'players'].every((f) => new RegExp(`^func ${f}\\(`, 'm').test(helper));
  const mark = createHash('sha256').update(JSON.stringify([game, texts])).digest('hex');
  return { balance: { game, nums: [...nums.values()], ready, mark, ...(odd.length ? { odd } : {}) }, texts, paths };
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
  const { balance: b, texts, paths } = await read(project);
  if (b.game === null || b.mark !== mark) throw Error(MOVED);
  const now = valuesFor(b.nums, values), changed = b.nums.filter((n) => now[n.key] !== undefined && now[n.key] !== n.value);
  const put = (['feel', 'balance'] as const).flatMap((file) => {
    const mine = changed.filter((n) => n.file === file);
    return mine.length ? [{ path: paths[file]!, text: withValues(texts[file]!, Object.fromEntries(mine.map((n) => [n.key, now[n.key]!]))) }] : [];
  });
  const files = put.map((p) => p.path.replaceAll('\\', '/')), commits = put.length > 0 && Boolean(await git(project, ['rev-parse', '--git-dir']).catch(() => '')) && !(await blocked(project));
  const waits: string[] = [];
  if (commits) for (const f of files) if ((await git(project, ['status', '--porcelain', '--', f])).trim()) waits.push(f);
  if ((await readBalance(project)).mark !== mark) throw Error(MOVED); // git took a moment
  for (const { path, text } of put) { unlink(project, `${path}.next`); saveFile(join(project, path), text); }
  if (commits) await commit(project, files.filter((f) => !waits.includes(f)), `Balance: ${changed.length === 1 ? `${changed[0]!.name} ${now[changed[0]!.key]!}` : `${changed.length} numbers`}`);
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
export function roundFrom(text: string): Round | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!plain(v) || typeof v.by !== 'string' || !real(v.seconds)) return null;
  const at = plain(v.state) && Array.isArray(v.state.at) ? v.state.at as unknown[] : [];
  return { by: v.by, end: line(v.end, 40).toLowerCase(), seconds: v.seconds, ...(real(at[0]) && real(at[1]) ? { at: [at[0], at[1]] as [number, number] } : {}), values: plain(v.turns) ? Object.fromEntries(Object.entries(v.turns).filter((e): e is [string, number] => real(e[1]))) : {} };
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
