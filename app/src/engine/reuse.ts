import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Handy, Kept, Script, Step } from '../shared/types';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { holdsHome, holdsKey, risksIn, scriptsOf } from './scripts';

/** Something the agent made to do a job. `path`: where it put it; `code`: what it typed; `times`: how often it worked. */
export interface Found { id: string; times: number; command: string; path?: string; code: string }
/** One small reading names what was found. `have`: the scripts there are; `refused`: what the person didn't want to keep before. */
export type Keeper = (folder: string, found: Found[], have: string[], refused: string[]) => Promise<Omit<Handy, 'file'>[]>;

const RUNNER = String.raw`(?:npx\s+(?:-y\s+)?tsx|tsx|node|python3?|py|bash|sh|zsh|pwsh|powershell|ruby|bun|deno\s+run)(?:\.exe)?`;
const AT = String.raw`(?:^|[;&|(\n]|\b(?:then|do|time|env)\s)\s*(?:\w+=\S*\s+)*`;
const TEXT = String.raw`"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'`;
const TYPED = new RegExp(String.raw`${AT}${RUNNER}\s+(?:-[-\w=]+\s+)*?(?:-e|-c|-p|--eval|-Command)\s+(?:${TEXT})`, 'gi');
const HERE = new RegExp(String.raw`${AT}${RUNNER}\b[^\n<]*<<-?\s*['"]?(\w+)['"]?[^\n]*\n([\s\S]*?)\n\s*\1\b`, 'gi');
const LAID = /\bcat\s*>\s*(?:"([^"]+)"|'([^']+)'|(\S+))\s*<<-?\s*['"]?(\w+)['"]?[^\n]*\n([\s\S]*?)\n\s*\4\b|\bcat\s*<<-?\s*['"]?(\w+)['"]?\s*>\s*(?:"([^"]+)"|'([^']+)'|(\S+))[^\n]*\n([\s\S]*?)\n\s*\6\b/g;
const RAN = new RegExp(String.raw`${AT}${RUNNER}\s+(?:-[-\w=]+\s+)*(?:"([^"\n]+)"|'([^'\n]+)'|([^\s;&|<>]+))`, 'gi');
const SCRIPT = /\.(?:[cm]?js|m?ts|py|sh|ps1|rb)$/i;
const TEST = /(?:^|[/._-])(?:tests?|specs?|e2e)(?:[/._-]|$)|\.config\.|(?:^|\/)src\//i;
const KIT = /\bcairvio\b|\bworkflow[\\/](?:scripts|tools)\b/;
/** It writes a file: typed once, that is an edit and not a tool. */
const WRITES = /\bwrite(?:File|_text|_bytes)?(?:Sync)?\s*\(|\bopen\s*\([^)\n]*['"][wa]b?\+?['"]|\bsed\s+-i|\bSet-Content\b/;
/** What an agent looks around with, and what every project does all day. */
const EVERYDAY = new Set(['ls', 'cat', 'grep', 'rg', 'sed', 'head', 'tail', 'wc', 'find', 'cd', 'pwd', 'echo', 'printf', 'sort', 'uniq', 'cut', 'tr', 'xargs', 'tee', 'test', 'true', 'mkdir', 'cp', 'mv', 'rm', 'touch', 'sleep', 'kill', 'which', 'export', 'git', 'npm', 'npx', 'pnpm', 'yarn', 'node', 'python', 'python3', 'py', 'tsx', 'tsc', 'bash', 'sh', 'stat', 'diff', 'tree', 'ps', 'lsof', 'for', 'do', 'done', 'then', 'fi', 'if', 'while', 'else', 'env', 'timeout', 'gh', 'get-content', 'get-childitem', 'select-string', 'select-object']);
const TIMES = 3, LONG = 600, LEAST = 160, LARGE = 60_000;
/** The timeline holds only the first part of a longer file. */
const PATCH = 6000;

const isWhole = (p: string) => /^(?:[A-Za-z]:)?[\\/]/.test(p);
const slash = (p: string) => p.replaceAll('\\', '/');
const same = (a: string, b: string) => basename(a) === basename(b) && (a.endsWith(b) || b.endsWith(a) || !a.includes('/') || !b.includes('/'));
/** The same job with another place, number or word in it is the same job. */
const shape = (text: string) => text.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '""').replace(/\d+(?:[.,:]\d+)*/g, '#').replace(/\s+/g, ' ').trim();
const markOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);

/** What the agent wrote or typed itself to do a job in this session. Only what worked counts, and no agent reads anything for it. */
export function madeHere(steps: Step[]): Found[] {
  const ok = steps.filter((s) => s.state === 'ok'), files = new Map<string, { code: string; times: number; command: string }>(), typed = new Map<string, Found>(), again = new Map<string, Found>();
  const more = (all: Map<string, Found>, key: string, command: string, code: string) => { const was = all.get(key); all.set(key, { id: markOf(key), command, code, times: (was?.times ?? 0) + 1 }); };
  for (const s of ok) {
    if (s.kind === 'change') {
      const path = slash(s.label), lines = (s.patch ?? '').split('\n');
      // a whole new file; an edit has lines that went away too
      if (SCRIPT.test(path) && !TEST.test(path) && lines.every((l) => l.startsWith('+'))) files.set(path, { code: s.patch!.length < PATCH ? lines.map((l) => l.slice(1)).join('\n') : '', times: 0, command: '' });
      continue;
    }
    if (s.kind !== 'run' || !s.detail) continue;
    const command = s.detail;
    let rest = command;
    for (const m of command.matchAll(LAID)) {
      const path = slash(m[1] ?? m[2] ?? m[3] ?? m[7] ?? m[8] ?? m[9]!), code = m[5] ?? m[10]!;
      rest = rest.replace(m[0], '');
      if (SCRIPT.test(path) && !TEST.test(path)) files.set(path, { code, times: 0, command: '' });
    }
    let own = false;
    const type = (m: RegExpMatchArray, code: string) => { rest = rest.replace(m[0], ''); own = true; if (code.length >= LEAST && !KIT.test(code)) more(typed, shape(code), m[0].trim(), code); };
    for (const m of rest.matchAll(HERE)) type(m, m[2]!);
    for (const m of rest.matchAll(TYPED)) type(m, m[1]?.replace(/\\(["\\$`])/g, '$1') ?? m[2]!);
    for (const m of rest.matchAll(RAN)) {
      const path = slash(m[1] ?? m[2] ?? m[3]!);
      if (!SCRIPT.test(path)) continue;
      const known = [...files].find(([f]) => same(f, path));
      if (known) { own = true; files.set(known[0], { ...known[1], times: known[1].times + 1, command: m[0].replace(/^[\s;&|(]+/, '') }); if (isWhole(path)) { files.set(path, files.get(known[0])!); if (path !== known[0]) files.delete(known[0]); } }
    }
    const programs = [...rest.replace(new RegExp(TEXT, 'g'), '""').matchAll(/(?:^|[;&|(\n]|\$\()\s*(?:\w+=\S*\s+)*([\w./-]+)/g)].map((m) => basename(m[1]!).replace(/\.exe$/, '').toLowerCase());
    if (!own && rest.length >= 50 && !KIT.test(rest) && programs.some((p) => p !== '' && !EVERYDAY.has(p))) more(again, shape(rest), rest.trim(), rest.trim());
  }
  return [
    ...[...files].flatMap(([path, f]): Found[] => (f.times ? [{ id: markOf(`file ${basename(path)}`), path, ...f }] : [])),
    ...[...typed.values()].filter((f) => f.times > 1 || (f.code.length >= LONG && !WRITES.test(f.code))),
    ...[...again.values()].filter((f) => f.times >= TIMES),
  ].sort((a, b) => b.times - a.times).slice(0, 6);
}

const text = { type: 'string' } as const;
const NAMED = list({ number: { type: 'integer' }, useful: { type: 'boolean' }, name: text, does: text, fills: { type: 'array', items: text } }, ['number', 'useful', 'name', 'does', 'fills']);
export const keeperPrompt = (found: Found[], have: string[], refused: string[]) => `While an agent changed an app, it made small scripts to do a job. The owner of the app doesn't read code. Say which of them are worth keeping, because the same job will come back.
${DATA}
Worth keeping: getting or preparing data, making files or pictures, comparing or counting something in the project, a job somebody does by hand each time. Not worth keeping: a check of only this change, one edit in the code, looking around in files, a test, a build, and what one of the scripts below does already. When in doubt, leave it out.

- "number": which script.
- "useful": whether it is worth keeping.
- "name": the job in 2 to 4 plain words, like "Fill missing pictures".
- "does": what it does for the owner, one sentence of at most 14 plain words. No file names or code.
- "fills": what somebody would want to fill in each time, in one or two words each, like "Place". At most 3, and empty when nothing.

${fence('scripts there are already', have.join('\n') || 'none')}
${fence('jobs the owner did not want to keep', refused.join('\n') || 'none')}
${found.map((f, i) => fence(`script ${i + 1}, used ${f.times} times`, `${f.command.slice(0, 400)}\n\n${f.code.slice(0, 6000)}`)).join('\n')}`;

export function toHandy(out: unknown, found: Found[]): Omit<Handy, 'file'>[] {
  const taken = new Set<string>();
  return rows(out).flatMap((r) => {
    const f = typeof r.number === 'number' ? found[r.number - 1] : undefined, name = words(r.name, 48), does = words(r.does, 160);
    if (!f || r.useful !== true || !name || !does || taken.has(f.id)) return [];
    taken.add(f.id);
    return [{ id: f.id, name, does, fills: (Array.isArray(r.fills) ? r.fills : []).map((x) => words(x, 24)).filter(Boolean).slice(0, 3), times: f.times, risks: risksIn(`${f.command}\n${f.code}`) }];
  }).slice(0, 3);
}
export const keeper = (query: OneShot, env?: Record<string, string | undefined>): Keeper => async (folder, found, have, refused) =>
  toHandy(await readOnce(query, folder, keeperPrompt(found, have, refused), NAMED, { model: 'haiku', maxTurns: 4, ...(env ? { env } : {}) }, 2), found);

const small = (path: string) => { try { return statSync(path).size <= LARGE ? readFileSync(path, 'utf8') : null; } catch { return null; } };
export interface Sorting { project: string; /** The session's own folder. */ folder: string; found: Found[]; refused: { ids: string[]; names: string[] }; /** Where its files for the agent go. */ notes: string }

/** Leaves out what must not or need not be kept, and has the rest named. `read`: that cost a reading. */
export async function sortOut({ project, folder, found, refused, notes }: Sorting, name: Keeper): Promise<{ list: Handy[]; read: boolean }> {
  const have = scriptsOf(folder), before = scriptsOf(project);
  const left = found.filter((f) => !refused.ids.includes(f.id)).flatMap((f): Found[] => {
    if (f.path === undefined) return [f];
    const at = [isWhole(f.path) ? f.path : join(folder, f.path), join(folder, basename(f.path))].find((p) => existsSync(p));
    // it stands with the project's scripts already
    if (have.some((s) => s.id === `file ${f.path}` || s.id.startsWith('file ') && same(s.id.slice(5), f.path!)) || (at && inPackage(folder, basename(at)))) return [];
    const code = at ? small(at) : f.code;
    return code ? [{ ...f, code }] : [];
  }).filter((f) => !holdsKey(`${f.command}\n${f.code}`));
  if (!left.length) return { list: [], read: false };
  const list = await name(folder, left, [...new Map([...have, ...before].map((s) => [s.id, `${s.name}${s.says ? `: ${s.says}` : ''}`])).values()].slice(0, 60), refused.names.slice(-40));
  mkdirSync(notes, { recursive: true });
  return {
    read: true, list: list.map((h) => {
      const f = left.find((x) => x.id === h.id)!, file = `script-${h.id}.txt`;
      writeFileSync(join(notes, file), `${f.path ? `${f.path}\n` : ''}${f.command}\n\n${f.code}\n`);
      return { ...h, file };
    }),
  };
}
const inPackage = (folder: string, name: string) => { try { return readFileSync(join(folder, 'package.json'), 'utf8').includes(name); } catch { return false; } };

/** What the agent put in the project's scripts since: the new ones, and whether a key or a folder of the person's own computer is still in one. */
export function keptIn(project: string, folder: string): Kept[] {
  const was = new Set(scriptsOf(project).map((s) => s.id));
  return scriptsOf(folder).filter((s) => !was.has(s.id)).slice(0, 6).map((s) => ({ name: s.name, ...(spills(folder, s) ? { spills: true as const } : {}) }));
}
function spills(folder: string, s: Script): boolean {
  let command = s.id.slice(5);
  if (s.id.startsWith('npm ')) { try { command = (JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts[s.id.slice(4)] ?? ''; } catch { return false; } }
  const text = [command, ...[...command.matchAll(/[\w@./\\-]+\.\w{2,4}\b/g)].map((m) => small(join(folder, m[0])) ?? '')].join('\n');
  return holdsKey(text) || holdsHome(text);
}

/** Said by the buttons on the card. */
export const KEEP = 'Save this in the project for later, so we can use it again. Tidy it up in this same change, and hand it over again.';
export const CLEAR = 'A script you saved still has a key or a folder of my own computer in it. Take that out, and hand it over again.';
