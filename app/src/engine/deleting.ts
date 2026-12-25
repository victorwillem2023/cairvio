import type { CanUseTool, HookCallbackMatcher, PermissionResult } from '@anthropic-ai/claude-agent-sdk';
import { lstatSync, readdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { bareWords, braced, escapesRead, givenText, joined, shellSegments, shellTokens, standing, windowsDrive, withoutComments, withoutHeredocs } from '../../../payload/workflow/scripts/shell-words.mjs';
import type { Question } from '../shared/types';
import { git } from './changes';

// An agent that is about to delete many things asks first, whatever it may do on its own. What goes is counted on the disk, from the
// command itself, so it doesn't lean on what the agent says about it. A script that deletes from the inside can't be seen from here.

/** From how many files on the person is asked. Fewer is part of ordinary work, and git gives it back. */
const MANY = 10;
/** Looking further than this adds nothing to the question. */
const MOST = 5000;
/** What a tool makes again by itself. */
const AGAIN = /^(?:node_modules|dist|build|out|coverage|target|__pycache__|\.(?:cache|next|nuxt|vite|turbo|parcel-cache|pytest_cache|mypy_cache|gradle|godot|import|expo|svelte-kit)|test-results|playwright-report)$/i;
const DELETES = /^(?:rm|rmdir|rd|del|erase|unlink|shred|rimraf|ri|remove-item)$/i, LISTS = /^(?:gci|ls|dir|get-childitem)$/i;
const DATA = /^(?:psql|mysql|mariadb|sqlite3?|mongosh?|sqlcmd|duckdb|d1|turso)$/i;
/** Worth a closer look. */
const MAY = /\b(?:rm|rmdir|rd|del|erase|unlink|shred|rimraf|ri|remove-item)\b|\bgit\b[^\n]*\bclean\b|-delete\b|\b(?:drop|truncate|delete\s+from)\b/i;

export interface Goes { files: string[]; /** There are more than were counted. */ more: boolean; /** Whole tables of a database. */ tables: string[] }

const program = (word = '') => word.replace(/^.*[\\/]/, '').replace(/\.(?:exe|cmd)$/i, '');
const slashed = (p: string) => p.replaceAll('\\', '/');
const like = (glob: string, loose = false) => new RegExp(`^${glob.replace(/[.+^$()|{}\\]/g, '\\$&').replaceAll('*', '[^/]*').replaceAll('?', '[^/]')}$`, loose || process.platform === 'win32' ? 'i' : '');
const look = (at: string) => { try { return lstatSync(at); } catch { return null; } };
const names = (at: string) => { try { return readdirSync(at, { withFileTypes: true }); } catch { return []; } };

/** Every file in it, or the file itself. What is made again counts for nothing, and neither do git's own files. */
function under(at: string, all: Set<string>) {
  if (all.size >= MOST || AGAIN.test(program(at))) return;
  const is = look(at);
  if (!is) return;
  if (!is.isDirectory()) { all.add(at); return; }
  for (const e of names(at)) if (e.name !== '.git') under(join(at, e.name), all);
}

/** What a word with * stands for. */
function expand(from: string, word: string): string[] {
  const path = slashed(windowsDrive(word)).replace(/^~(?=\/|$)/, () => slashed(homedir()));
  if (/\$|`/.test(path)) return [];
  if (!/[*?[]/.test(path)) return [resolve(from, path)];
  let at = [isAbsolute(path) ? resolve(path.split('/')[0] + '/') : from];
  for (const part of path.split('/').filter((p, i) => p && !(i === 0 && isAbsolute(path) && /:$/.test(p)))) {
    if (part === '**') at = at.flatMap((d) => [d, ...folders(d)]);
    else if (!/[*?[]/.test(part)) at = at.map((d) => join(d, part));
    else { const fits = like(part); at = at.flatMap((d) => names(d).filter((e) => fits.test(e.name) && (part.startsWith('.') || !e.name.startsWith('.'))).map((e) => join(d, e.name))); }
    at = at.slice(0, MOST);
  }
  return at;
}
function folders(at: string, all: string[] = []): string[] {
  for (const e of names(at)) if (e.isDirectory() && e.name !== '.git' && !AGAIN.test(e.name) && all.length < MOST) { all.push(join(at, e.name)); folders(join(at, e.name), all); }
  return all;
}

/** What `find` or Get-ChildItem would hand on, by the names it is given. */
function found(from: string, verb: string, words: string[]): string[] {
  const own = /^find$/i.test(verb), first = words.findIndex((w) => /^[-(!]/.test(w));
  const at = words.slice(0, first < 0 ? words.length : first), value = (flag: RegExp) => words[words.findIndex((w) => flag.test(w)) + 1] ?? '';
  const by = own ? words.flatMap((w, i) => (/^-i?name$/.test(w) && words[i - 1] !== '!' && words[i - 1] !== '-not' && words[i + 1] ? [like(words[i + 1]!, w === '-iname')] : [])) : words.some((w) => /^-(?:filter|include)$/i.test(w)) ? [like(value(/^-(?:filter|include)$/i), true)] : [];
  const all = new Set<string>();
  for (const root of at.length ? at : ['.']) for (const f of expand(from, root)) under(f, all);
  return [...all].filter((f) => !by.length || by.some((r) => slashed(relative(from, f)).split('/').some((n) => r.test(n))));
}

/** What a command would take away, as far as its words and the disk say. */
export async function goes(command: string, cwd: string, since = 0): Promise<Goes> {
  const files = new Set<string>(), tables = new Set<string>();
  const read = async (text: string, from: string, deep = 0) => {
    const jobs: (() => Promise<void>)[] = [], place = standing(from, (at, folder) => expand(at, folder)[0] ?? at);
    let handed: (() => Promise<string[]>) | null = null;
    for (const segment of shellSegments(escapesRead(withoutHeredocs(withoutComments(joined(text)))))) place.step(segment, (seg) => {
      const at = place.at, words = shellTokens(seg.replace(/(?:^|\s)\d?>{1,2}\s*\S+/g, ' ')), inner = givenText(words);
      if (inner && deep < 3) { jobs.push(() => read(inner, at, deep + 1)); return; }
      let [verb = '', ...rest] = bareWords(words).map((w) => (w.includes('{') ? w.replace(/^\(+|\)+$/g, '') : w.replace(/^[({]+|[)}]+$/g, '')));
      verb = program(verb);
      if (/^(?:npx|bunx|pnpx)$/i.test(verb)) [verb = '', ...rest] = rest.filter((w, i) => i > 0 || !w.startsWith('-'));
      const before = handed;
      handed = null;
      const take = (all: string[]) => { for (const f of all) under(f, files); };
      if (/^git$/i.test(verb)) {
        const c = rest.indexOf('-C'), top = c >= 0 ? expand(at, rest[c + 1] ?? '.')[0] ?? at : at, own = c >= 0 ? rest.toSpliced(c, 2) : rest;
        const paths = own.slice(1).filter((w) => !w.startsWith('-'));
        const list = (args: string[]) => git(top, ['ls-files', '-z', ...args, '--', ...paths]).then((s) => s.split('\0').filter(Boolean).map((f) => join(top, f)), () => []);
        if (own[0] === 'rm' && paths.length && !own.includes('--cached') && !own.includes('-n') && !own.includes('--dry-run')) jobs.push(async () => take(await list([])));
        else if (own[0] === 'clean' && own.some((w) => /^-\w*f|^--force$/.test(w)) && !own.some((w) => /^-\w*n|^--dry-run$/.test(w))) jobs.push(async () => take(await list(['--others', ...(own.some((w) => /^-\w*x/i.test(w)) ? [] : ['--exclude-standard'])])));
        else if (own[0] === 'ls-files') handed = () => list(own.some((w) => /^(?:-o|--others)$/.test(w)) ? ['--others', '--exclude-standard'] : []);
      } else if (/^find$/i.test(verb) || LISTS.test(verb)) {
        const all = () => Promise.resolve(found(at, verb, rest));
        if (/^find$/i.test(verb) && (rest.includes('-delete') || rest.some((w, i) => /^-(?:exec|execdir|ok)$/.test(w) && DELETES.test(program(rest[i + 1]))))) jobs.push(async () => take(await all()));
        else handed = all;
      } else if (DELETES.test(verb)) {
        // -Exclude and its like take a value, and /s is how cmd writes a flag
        const named = rest.filter((w, i) => w && !/^-/.test(w) && !(/^\/\w$/.test(w) && /^(?:del|erase|rd|rmdir)$/i.test(verb)) && !/^-(?:exclude|include|filter|erroraction|ea)$/i.test(rest[i - 1] ?? ''));
        if (/^rmdir$/i.test(verb) && !rest.some((w) => /^\/s$|^-r/i.test(w))) return;
        if (named.length) jobs.push(async () => take(named.flatMap(braced).flatMap((w) => w.split(/,(?=\S)/)).flatMap((w) => expand(at, w))));
        else if (before) jobs.push(async () => take(await before()));
      } else if (DATA.test(verb) || (/^wrangler$/i.test(verb) && rest[0] === 'd1')) {
        for (const m of rest.join(' ').matchAll(/\b(?:drop\s+(?:table|database|schema)(?:\s+if\s+exists)?|truncate(?:\s+table)?|delete\s+from)\s+["'`]?([\w.]+)["'`]?(\s+where\b)?/gi)) if (!m[2]) tables.add(m[1]!);
      } else if (before && !/^(?:grep|head|tail|sort|where|where-object|\?|tr|sed|awk|uniq)$/i.test(verb)) handed = null;
      else handed = before;
    });
    for (const job of jobs) await job();
  };
  await read(command, cwd);
  return { files: await itself(files, cwd, since), more: files.size >= MOST, tables: [...tables] };
}

/** Without what stands in the computer's own temporary folder, and without what the agent made itself since it began and git doesn't have. */
async function itself(all: Set<string>, cwd: string, since: number): Promise<string[]> {
  const inside = (f: string, at: string) => { const to = relative(at, f); return !isAbsolute(to) && !to.startsWith('..'); };
  const left = [...all].filter((f) => (inside(f, cwd) ? !slashed(relative(cwd, f)).split('/').slice(0, -1).some((n) => AGAIN.test(n)) : !inside(f, tmpdir())));
  if (left.length < MANY || !since) return left;
  const known = new Set(await git(cwd, ['ls-files', '-z']).then((s) => s.split('\0').map((f) => resolve(cwd, f)), () => []));
  return left.filter((f) => known.has(f) || !inside(f, cwd) || (look(f)?.birthtimeMs ?? 0) < since);
}

/** The question for the person, or null when it is small. */
export function askAbout({ files, more, tables }: Goes, cwd: string, id: string, why = ''): Question | null {
  if (files.length < MANY && !tables.length) return null;
  const said = files.map((f) => { const to = slashed(relative(cwd, f)); return to.startsWith('..') ? slashed(f) : to; });
  // the folders they stand in say more than the first names of a long list
  const by = new Map<string, number>();
  for (const f of said) { const at = f.includes('/') ? f.slice(0, f.lastIndexOf('/') + 1) : './'; by.set(at, (by.get(at) ?? 0) + 1); }
  const most = [...by].sort((a, b) => b[1] - a[1]), rows = most.slice(0, 6).map(([at, n]) => `${at}  ${n} ${n === 1 ? 'file' : 'files'}`);
  const detail = [...tables.map((t) => `everything in the table ${t}`), ...rows, ...(most.length > 6 ? [`and ${most.length - 6} more folders`] : []), ...(files.length >= MANY ? [`such as ${said.slice(0, 3).map((f) => f.slice(f.lastIndexOf('/') + 1)).join(', ')}`] : [])].join('\n');
  const what = tables.length ? (files.length ? `everything in ${tables.length === 1 ? 'a table' : `${tables.length} tables`} and ${files.length} files` : `everything in ${tables.length === 1 ? 'this table' : `these ${tables.length} tables`}`) : `these ${more ? 'more than ' : ''}${files.length} files`;
  return { kind: 'allow', id, title: `May it delete ${what}?`, detail, ...(why ? { why: why.slice(0, 300) } : {}), choices: [{ key: 'no', label: 'Keep them' }, { key: 'yes', label: 'Delete them', main: true }] };
}

const SHELLS = new Set(['Bash', 'PowerShell']);
/** A person can be away for a day. */
const LONG = 86_400;
type Input = { command?: unknown; description?: unknown };

/** Asks once for each command of a talk, before it runs. */
export class Deleting {
  private asked = new Set<string>();
  private began = Date.now();
  constructor(private s: { cwd: () => string; /** It works in a folder of its own, so what is new there is its own work. */ apart: () => boolean; id: () => string; ask: (q: Question, signal: AbortSignal, step?: string) => Promise<PermissionResult> }) {}

  /** Whether it is worth a look. */
  may(tool: string, input: Input, step?: string) { return SHELLS.has(tool) && typeof input.command === 'string' && MAY.test(input.command) && !(step && this.asked.has(step)); }

  /** What the agent hears when the person wants to keep them, or null when it can go on. */
  async refuses(input: Input, step: string | undefined, signal: AbortSignal, at = this.s.cwd()): Promise<string | null> {
    if (step) this.asked.add(step);
    // looking may fail on something odd: then it goes the way every other command goes
    const all = await goes(String(input.command), at, this.s.apart() ? this.began : 0).catch(() => null);
    const q = all && askAbout(all, at, this.s.id(), typeof input.description === 'string' ? input.description : '');
    if (!q) return null;
    const said = await this.s.ask(q, signal, step);
    return said.behavior === 'deny' ? said.message : null;
  }

  /** For Claude, before every command. */
  get hook(): HookCallbackMatcher {
    return { matcher: 'Bash|PowerShell', timeout: LONG, hooks: [async (h, _id, { signal }) => {
      if (h.hook_event_name !== 'PreToolUse' || !this.may(h.tool_name, h.tool_input as Input)) return {};
      const no = await this.refuses(h.tool_input as Input, h.tool_use_id, signal, h.cwd);
      return no ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: no } } : {};
    }] };
  }

  /** For the others, which ask about a command themselves: this question comes first. */
  first(then: CanUseTool): CanUseTool {
    return async (tool, input, o) => {
      if (!this.may(tool, input, o.toolUseID)) return then(tool, input, o);
      const no = await this.refuses(input, o.toolUseID, o.signal);
      return no ? { behavior: 'deny', message: no } : then(tool, input, o);
    };
  }
}
