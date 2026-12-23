import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Phase, Picks, SwitchOn, Uses } from '../shared/types';
import { git, mainOf } from './changes';
import { ON_COMPUTER, putStopPoints } from './computer';
import { commit, lastLine } from './starting';

type Cairvio = (cwd: string, args: string[]) => Promise<string>;
const LEVELS = '.cairvio/levels.json';
/** What the checks still miss in this project, in the person's words. */
const MISSING: Record<string, string> = { tests: 'There are no tests yet that Cairvio can run.', typecheck: 'Cairvio can’t tell yet how to check the types in this code.' };

/** What the person uses today, as Cairvio finds it, with the window's own agents always in it. A Cairvio from before this question doesn't know it, and then nothing is asked. */
async function usesOf(cairvio: Cairvio, project: string, own: string[]): Promise<Uses | undefined> {
  try { const u = JSON.parse(await cairvio(project, ['init', '--found', '--json'])) as Uses;
    if (![u.cards, u.agents, u.checks].every((q) => Array.isArray(q?.choices))) return undefined;
    const suggested = u.agents.choices.map((c) => c.value).filter((v) => own.includes(v) || u.agents.suggested.includes(v));
    return { ...u, own, agents: { ...u.agents, suggested } };
  } catch { return undefined; }
}

/** The answers as words for the command: only ones that were offered, so nothing else can get into it. */
function answers(uses: Uses | undefined, agents: string[], picks?: Picks): string[] {
  const one = (q: { choices: { value: string }[]; suggested: string }, v: unknown) => q.choices.find((c) => c.value === v)?.value ?? q.suggested;
  if (!uses) return ['--agents', agents.join(',')];
  const wanted = [...agents, ...(picks?.agents ?? uses.agents.suggested)];
  return ['--agents', uses.agents.choices.map((c) => c.value).filter((v) => wanted.includes(v)).join(','), '--cards', one(uses.cards, picks?.cards), '--checks', one(uses.checks, picks?.checks)];
}

/** Where the stop points of these agents go: once on the computer, unless one of them reads its own from the project only. */
const placeFor = (words: string[]) => (words[1]?.split(',').includes('antigravity') ? [] : ON_COMPUTER);

/** What Cairvio would add to a project that doesn't use it yet, and why it can't be switched on right now. Nothing changes. */
export async function lookAtSwitch(cairvio: Cairvio, project: string, agents: string[], picks?: Picks, where?: string[]): Promise<SwitchOn> {
  let uses: Uses | undefined;
  const no = (why: string): SwitchOn => ({ files: [], why, ...(uses ? { uses } : {}) });
  try { await git(project, ['rev-parse', '--verify', '-q', 'HEAD']); } catch { return no('This folder has no saved history yet. Cairvio needs git with at least one commit in it.'); }
  if ((await git(project, ['rev-parse', '--show-prefix'])).trim()) return no('This is a folder inside a project, and Cairvio belongs in the top one. Open that folder instead.');
  // sessions start from main, so on another branch they would not have it
  const [main, here] = await Promise.all([mainOf(project), git(project, ['symbolic-ref', '-q', 'HEAD']).then((s) => s.trim(), () => '')]);
  const name = main.replace(/^refs\/(?:heads|remotes\/origin)\//, '');
  if (main !== 'HEAD' && here !== `refs/heads/${name}`) return no(`This folder doesn’t stand on “${name}” now, and that is where Cairvio belongs. Switch to “${name}” first.`);
  uses = await usesOf(cairvio, project, agents);
  const words = answers(uses, agents, picks);
  let files: string[], open: string[];
  try {
    const { corePaths = [], optInPaths = [], missing = [] } = JSON.parse(await cairvio(project, ['init', ...words, ...(where ?? placeFor(words)), '--dry-run', '--json'])) as { corePaths?: string[]; optInPaths?: string[]; missing?: string[] };
    open = missing.flatMap((m) => MISSING[m] ?? []);
    files = [...new Set([...corePaths, ...optInPaths, LEVELS])];
  } catch (e) {
    return no(/ENOENT|not recognized|not found/i.test(`${(e as Error).message}`) ? 'The command “cairvio” isn’t on this computer yet. Install it once from your Cairvio folder; the README there says how.' : `Cairvio can’t be switched on here: ${lastLine(e)}`);
  }
  const busy = (await git(project, ['status', '--porcelain', '--untracked-files=all', '-z', '--', ...files])).split('\0').filter(Boolean);
  if (busy.length) return no(`These files have changes that aren’t committed: ${busy.map((l) => l.slice(3)).join(', ')}. Commit them first, so nothing of yours gets mixed in.`);
  // git says nothing about a file it was told to leave out, so a change to it could not be taken back
  const left = (await git(project, ['check-ignore', '--', ...files]).catch(() => '')).split('\n').filter(Boolean);
  if (left.length) return no(`Git is told to leave these files out: ${left.join(', ')}. Cairvio keeps them with your project, so take them out of .gitignore first.`);
  return { files: files.map((path) => ({ path, there: existsSync(join(project, path)) })), ...(open.length ? { missing: open } : {}), ...(uses ? { uses } : {}) };
}

/** Switches it on and commits only what that added, because sessions start from main. */
export async function switchOn(cairvio: Cairvio, project: string, agents: string[], phase: Phase, picks?: Picks): Promise<void> {
  const first = await lookAtSwitch(cairvio, project, agents, picks), { uses } = first;
  if (first.why) throw Error(first.why);
  if (picks && !uses) throw Error('Cairvio couldn’t look at this project just now, so your answers can’t be used. Try again.');
  const words = answers(uses, agents, picks), wanted = placeFor(words);
  const where = wanted.length ? await putStopPoints(cairvio, words[1]!.split(',')) : wanted;
  const { files, why } = where.length === wanted.length ? first : await lookAtSwitch(cairvio, project, agents, picks, where);
  if (why) throw Error(why);
  try { await cairvio(project, ['init', ...words, ...where]); } catch (e) { throw Error(`Cairvio couldn’t be switched on: ${lastLine(e)}`); }
  const levels = join(project, LEVELS);
  if (!existsSync(levels)) { mkdirSync(dirname(levels), { recursive: true }); writeFileSync(levels, `${JSON.stringify({ phase }, null, 2)}\n`); }
  await commit(project, files.map((f) => f.path).filter((p) => existsSync(join(project, p))), 'Switch Cairvio on');
}
