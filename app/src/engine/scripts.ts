import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, posix } from 'node:path';
import type { Risk, Script } from '../shared/types';

/** Where projects keep scripts, and what can be started from there. */
const HOMES = ['scripts', 'tools', 'bin'];
const STARTS = /\.(?:[cm]?js|m?ts|py|sh|ps1|rb|bat|cmd)$/;
const NOT = /\.d\.[cm]?ts$|(?:^|[/._-])(?:tests?|specs?|e2e|fixtures?)(?:[/._-]|$)|\.config\.|(?:^|\/)(?:lib|node_modules|__pycache__|\.[^/]+)\//i;
/** Every project has these, and Cairvio or the agent runs them at the right moment. */
const STANDARD = /^(?:install|prepare|prepack|start|serve|preview|watch|gate|release|version)$|^(?:dev|build|test|lint|typecheck|types|format|check)(?:$|[:_-])/;
/** The scripts Cairvio brings itself. */
const KIT = /(?:^|[\s;&|])cairvio(?=\s|$)|\bworkflow[\\/](?:scripts|tools)\b/;
/** The names that can stand in a command as they are. */
const NAME = /^[\p{L}\p{N}][\p{L}\p{N}:._@/-]{0,79}$/u;
const LARGE = 300_000;

const RISKS: [Risk, RegExp][] = [
  ['deletes', /\brm\s+-|\brm['"]\s*,\s*\[?\s*['"]-|\brimraf\b|\b(?:rm|rmdir|unlink)(?:Sync)?\s*\(|\brmtree\b|\bos\.remove\b|\bRemove-Item\b|\bdel\s+\/|\brmdir\s+\/s|\bDROP\s+(?:TABLE|DATABASE|SCHEMA)\b|\bDELETE\s+FROM\b|\bTRUNCATE\s+TABLE\b|\bgit\s+clean\b|\breset\s+--hard\b/i],
  ['publishes', /\bgit['"]?[\s,[]+['"]?push\b|\b(?:npm|yarn|pnpm|cargo|gem)['"]?[\s,[]+['"]?publish\b|\bdocker['"]?[\s,[]+['"]?push\b|\b(?:terraform|tofu|pulumi|kubectl|helm)['"]?[\s,[]+['"]?(?:apply|up|destroy|delete|upgrade|install)\b|\b(?:wrangler|vercel|netlify|flyctl|fly|firebase|gcloud|serverless|cdk)\b[^\n]{0,400}\bdeploy|\bvercel\b[^\n]{0,400}--prod|\bgh\s+release\b|(?:^|[\s;&|'"])(?:scp|rsync|ssh)\s/im],
  ['sends', /\bmethod\s*[:=]\s*['"](?:POST|PUT|PATCH|DELETE)\b|\bcurl\b[^\n]{0,400}(?:(?:-X|--request)[\s='"]*(?:POST|PUT|PATCH|DELETE)|\s-T\s|\s--upload-file|\s--json|\s--data|\s-d\s|\s-F\s|\s--form)|\b(?:requests|httpx|axios|session)\.(?:post|put|patch|delete)\s*\(|\bnodemailer\b|\bsmtplib\b|\bsendmail\b|\bgh\s+(?:pr|issue)\s+(?:create|comment|close|merge|edit)\b|\bInvoke-(?:RestMethod|WebRequest)\b[^\n]{0,400}-Method\s+['"]?(?:Post|Put|Patch|Delete)/i],
  ['data', /\bmigrate\b|\bdb\s+push\b|\bdb:(?:reset|seed|drop)\b|\bUPDATE\s+\w+\s+SET\b/i],
];
/** What in a script can't be undone, as far as its text tells. */
export const risksIn = (text: string): Risk[] => RISKS.flatMap(([risk, sign]) => (sign.test(text) ? [risk] : []));

const KEY = /\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|glpat|xox[abpr]|AKIA|AIza)[-_A-Za-z0-9]{12,}|-----BEGIN [A-Z ]*PRIVATE|(?:api[_-]?key|token|secret|passw(?:or)?d)["']?\s*[:=]\s*["'][^"'\s$<{]{10,}["']|(?<![\w.])[\w-]*(?:key|token|secret|passw(?:or)?d)\w*=(?!process\.|os\.|import\.)[^\s"'$<{(]{10,}|\b(?:x-)?api-?key\s*:\s*(?=[\w.-]*\d)[\w.-]{16,}|\beyJ[\w-]{8,}\.[\w-]+\.|\bBearer\s+[A-Za-z0-9._-]{16,}|:\/\/[^\s:/@"'$]+:[^\s@/"'$]+@/i;
/** Something in it looks like a key or a password. Such a script is never offered, and never read by an agent for it. */
export const holdsKey = (text: string) => KEY.test(text);
/** A folder of someone's own computer. */
export const holdsHome = (text: string) => /\b[A-Z]:[\\/]+Users[\\/]+[^\\/\s"'%$]+|(?<![\w.-])\/(?:home|Users)\/[^/\s"'$]+|(?<![\w.-])\/root\//i.test(text);

const cut = (s: string, most: number) => (s.length > most ? `${s.slice(0, most).replace(/\s+\S*$/, '')}…` : s);
const USAGE = /^(?:usage:?\s*)?((?:npm run|node|python3?|py|npx|tsx|bash|sh|pwsh|powershell|\.\/)\s*\S.*)$/i;
/** What the first words of a script say about it, and how it is used. */
export function about(text: string): { says?: string; usage?: string } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/), said: string[] = [];
  let usage = '', block = '';
  for (const raw of lines.slice(0, 60)) {
    const line = raw.trim();
    if (!said.length && !block && (!line || line.startsWith('#!') || /^(?:['"]use strict|@echo off|<#$|#\s*-\*-)/i.test(line))) { if (line === '<#') block = '#>'; continue; }
    let words: string | null = null;
    if (!block) {
      const opens = /^(\/\*+|"""|'''|<#)(.*)$/.exec(line);
      if (opens) { block = opens[1]!.startsWith('/*') ? '*/' : opens[1] === '<#' ? '#>' : opens[1]!; words = opens[2]!; }
      else words = /^(?:\/\/|#|::|rem\b)(.*)$/i.exec(line)?.[1] ?? null;
    } else words = line.replace(/^\*(?!\/)/, '');
    if (words === null) break;
    const ends = block !== '' && words.includes(block);
    if (ends) words = words.split(block)[0]!;
    const w = words.trim(), use = USAGE.exec(w)?.[1];
    if (use) usage ||= use.split(/\s{2,}/)[0]!; else if (w || said.length) said.push(w);
    if (ends) break;
  }
  const first = (said.join('\n').trim().split(/\n\s*\n/)[0] ?? '').replace(/\s+/g, ' ').replace(/^[\w./-]+\.\w{2,4}\s*(?::|-|–)\s*/, '');
  const says = cut(/^.*?[.!?](?=\s|$)/.exec(first)?.[0] ?? first, 150);
  return { ...(says ? { says } : {}), ...(usage ? { usage: cut(usage, 160) } : {}) };
}

/** Null when it is too large to look through, or can't be read. */
const small = (path: string) => { try { return statSync(path).size <= LARGE ? readFileSync(path, 'utf8') : null; } catch { return null; } };
const read = (path: string) => small(path) ?? '';
const slash = (p: string) => p.replaceAll('\\', '/');
const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Lines that start something else, or can. */
const STARTER = /\b(?:exec\w*|spawn\w*|fork|system|subprocess|node|tsx|ts-node|bash|sh|python3?|pwsh|powershell|call|source|start)\b/i, SHELL = /\.(?:sh|ps1|bat|cmd)$/;
const PACKED = /\b(?:npm|pnpm|yarn|bun|npm-run-all|run-[sp]|concurrently)\b/, REMARK = /^\s*(?:\/\/|#|\*|\/\*|::|rem\s)/i;
/** Files that do nothing by themselves. */
const DATA = /\.(?:json|css|svg|png|jpe?g|html|txt|md|csv)$/i;
/** Commands that change nothing worth asking about. */
const HARMLESS = /^(?:echo|cd|exit|true|set|export|sleep|cls|clear|mkdir|pwd|cat|ls)$/;

/**
 * Everything a script or command of the project does, as far as its text tells: through the files it brings in or starts, and the
 * other commands it runs. What can't be undone often stands in one of those. `missed`: there was something it couldn't follow.
 */
class Trail {
  readonly files: string[] = [];
  readonly text: string[] = [];
  missed = false;
  private readonly seen = new Set<string>();
  constructor(private readonly project: string, private readonly all: Record<string, string>) {}

  /** One file, by its path in the project. */
  file(path: string, started = false): void {
    if (started && !this.files.includes(path)) this.files.push(path);
    if (this.seen.has(path)) return;
    this.seen.add(path);
    const text = this.seen.size > 60 ? null : small(join(this.project, path));
    if (text === null) { this.missed = true; return; }
    this.text.push(text);
    const near = (p: string) => posix.join(posix.dirname(path), p);
    // a bundle can name the same file thousands of times, and looking for it once is enough
    for (const to of new Set([...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => near(m[1]!)))) if (to.startsWith('../')) this.missed = true; else this.one([to, ...['.ts', '.js', '.mjs', '.cjs', '/index.ts', '/index.js'].map((end) => to + end)]);
    if (path.endsWith('.py')) for (const m of text.matchAll(/^\s*(?:from\s+(\.*[\w.]+)\s+import|import\s+([\w., ]+))/gm)) for (const name of (m[1] ?? m[2]!).split(',')) {
      const at = name.trim().split(/\s/)[0]!.replace(/^\.+/, '').replaceAll('.', '/');
      if (at) this.one([near(`${at}.py`), near(`${at}/__init__.py`), `${at}.py`]);
    }
    for (const line of text.split(/\r?\n/)) {
      if (REMARK.test(line)) continue;
      if (SHELL.test(path) || STARTER.test(line)) for (const m of line.matchAll(/[\w@./\\-]+\.\w{2,4}\b/g)) { const f = slash(m[0]); if (STARTS.test(f)) this.one([posix.normalize(f), near(f)], true); }
      if (PACKED.test(line)) this.others(line);
    }
  }
  /** The first of these that is there. */
  private one(paths: string[], started = false) {
    const at = paths.find((p) => p !== '..' && !p.startsWith('../') && !p.startsWith('/') && extname(p) !== '' && !DATA.test(p) && existsSync(join(this.project, p)));
    if (at) this.file(at, started);
    return at !== undefined;
  }

  /** The other commands of package.json this text names. Every word counts that is the name of one: a flag can stand anywhere. */
  private others(text: string): boolean {
    let some = false;
    for (const raw of new Set(text.split(/[\s"'`,;&|()[\]]+/))) {
      const word = raw.replace(/^npm:/, '');
      const names = !word || word.startsWith('-') ? [] : word.includes('*') ? Object.keys(this.all).filter((n) => new RegExp(`^${word.split(/\*+/).map(escaped).join('.*')}$`).test(n)) : Object.hasOwn(this.all, word) ? [word] : [];
      for (const name of names) { some = true; this.named(name); }
    }
    return some;
  }
  /** One command of package.json, with what npm runs right before and after it. */
  named(name: string) {
    if (this.seen.has(`npm ${name}`)) return;
    this.seen.add(`npm ${name}`);
    for (const n of [`pre${name}`, name, `post${name}`]) if (Object.hasOwn(this.all, n)) this.command(this.all[n]!);
  }
  command(command: string) {
    this.text.push(command);
    for (const part of command.split(/&&|\|\||[;|&\r\n]/)) {
      const words = part.trim().replace(/^(?:(?:cross-env\s+)?\w+=(?:"[^"]*"|'[^']*'|\S*)\s+)+/, '');
      if (!words || HARMLESS.test(words.split(/\s/)[0]!)) continue;
      const files = [...words.matchAll(/[\w@./\\-]+\.\w{2,4}\b/g)].map((m) => posix.normalize(slash(m[0]))).filter((f) => STARTS.test(f) && this.one([f], true));
      const other = PACKED.test(words) && this.others(words);
      if (!files.length && !other && !risksIn(words).length) this.missed = true;
    }
  }
}
const filesIn = (project: string): string[] => HOMES.flatMap((home) => {
  try { return readdirSync(join(project, home), { recursive: true, encoding: 'utf8' }).map((f) => `${home}/${slash(f)}`).filter((f) => f.split('/').length <= 3 && STARTS.test(f) && !NOT.test(f)).slice(0, 200); } catch { return []; }
});
const TAKES = /\bprocess\.argv\b|\bparseArgs\b|\bsys\.argv\b|\bargparse\b|\bARGV\b|\$(?:[1-9@*]|\{[1-9])|\$args\b|^\s*param\s*\(|%[1-9]/im;
const plain = (name: string) => { const w = name.replace(/\.\w+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[:._/-]+/g, ' ').trim().toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };

const packed = (project: string): Record<string, string> => {
  try {
    const { scripts } = JSON.parse(read(join(project, 'package.json')).replace(/^\uFEFF/, '')) as { scripts?: Record<string, unknown> };
    return Object.fromEntries(Object.entries(scripts ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string'));
  } catch { return {}; }
};
/** The names a file brings in, without their folders and endings. Each line is read once, so one very long line costs no more than its length. */
function brings(text: string): Set<string> {
  const names = new Set<string>();
  for (const m of text.matchAll(/\b(?:from|import|require)\b([^\n]{0,200})/g)) for (const word of m[1]!.split(/[\s"'`(),;{}]+/)) {
    const last = word.split('/').at(-1)!;
    names.add(last.replace(/\.\w+$/, ''));
    if (!word.includes('/')) names.add(last.split('.').at(-1)!); // "from tools.helper import" in Python
  }
  return names;
}

/** The scripts of a project that somebody can want to run again. Nothing has to be set up for it. */
export function scriptsOf(project: string): Script[] {
  const all = packed(project), taken = new Set<string>();
  const own = Object.entries(all).flatMap(([name, command]): Script[] => {
    const trail = new Trail(project, all);
    trail.named(name);
    trail.files.forEach((f) => taken.add(f));
    if (!NAME.test(name) || STANDARD.test(name) || KIT.test(command) || /^(?:pre|post)/.test(name) && all[name.replace(/^(?:pre|post)/, '')] !== undefined) return [];
    const mine = [...command.matchAll(/[\w@./\\-]+\.\w{2,4}\b/g)].map((m) => posix.normalize(slash(m[0]))).find((f) => trail.files.includes(f)) ?? trail.files[0];
    return [entry(`npm ${name}`, plain(name), mine ? read(join(project, mine)) : '', trail)];
  });
  const files = filesIn(project).filter((f) => !taken.has(f)), texts = new Map(files.map((f) => [f, read(join(project, f))]));
  const parts = new Map([...new Set([...files, ...taken])].map((f) => [f, brings(texts.get(f) ?? read(join(project, f)))]));
  // a file that another one brings in is a part, not a script
  const isPart = (f: string) => { const name = basename(f).replace(/\.\w+$/, ''); return [...parts].some(([g, names]) => g !== f && names.has(name)); };
  return [...own, ...files.filter((f) => !isPart(f) && !KIT.test(f)).map((f) => { const trail = new Trail(project, all); trail.file(f, true); return entry(`file ${f}`, plain(basename(f)), texts.get(f)!, trail); })];
}
function entry(id: string, name: string, top: string, trail: Trail): Script {
  return { id, name, ...about(top), ...(TAKES.test(top) ? { takes: true as const } : {}), risks: [...risksIn(trail.text.join('\n')), ...(trail.missed ? ['unseen' as const] : [])] };
}

/** For the agent: only names, because the words in a script are the project's. */
export function scriptsHint(project: string): string {
  const all = scriptsOf(project).slice(0, 30);
  const name = (s: Script) => `${s.id.startsWith('npm ') ? s.id.slice(4) : s.id.slice(5)}${s.risks.some((r) => r !== 'unseen') ? ' (*)' : ''}`;
  const [run, files] = [all.filter((s) => s.id.startsWith('npm ')), all.filter((s) => s.id.startsWith('file ') && /^[\w./@-]+$/.test(s.id.slice(5)))];
  if (!run.length && !files.length) return '';
  return `Scripts this project already has. Use one when it fits instead of writing it again; its first lines say what it does.${run.length ? ` With npm run: ${run.map(name).join(', ')}.` : ''}${files.length ? ` Files: ${files.map(name).join(', ')}.` : ''}${all.some((s) => s.risks.some((r) => r !== 'unseen')) ? ' Run one with (*) only when the person asks for that.' : ''}`;
}

/** The scripts of the project that these commands used. */
export function usedIn(project: string, commands: string[]): string[] {
  const text = commands.map((c) => slash(c)).join('\n');
  const has = (word: string) => new RegExp(`(?:^|[\\s"'/])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s"';&|)])`, 'm').test(text);
  return text ? scriptsOf(project).flatMap((s) => (has(s.id.startsWith('npm ') ? `run ${s.id.slice(4)}` : s.id.slice(5)) ? [s.id] : [])) : [];
}

export interface Command { file: string; args: string[]; /** The words are quoted already, for the command line of Windows. */ verbatim?: true }
/** What the person typed behind a script, in words. */
export const wordsOf = (typed: string): string[] => [...typed.matchAll(/(?:(?<![^\s=])(?:"[^"]*"|'[^']*')|\S)+/g)].map((m) => m[0].replace(/(?<![^=])(?:"([^"]*)"|'([^']*)')/g, (_, a?: string, b?: string) => a ?? b ?? ''));

/** How a script is started. No shell ever reads what the person typed, except on Windows, where npm is one of its scripts: there the signs it acts on are refused. */
export function commandOf(id: string, words: string[], platform: NodeJS.Platform = process.platform): Command {
  const win = platform === 'win32', [kind, name] = [id.slice(0, id.indexOf(' ')), id.slice(id.indexOf(' ') + 1)];
  const shell = (all: string[]): Command => {
    if (all.some((w) => /["%^&|<>!\r\n]/.test(w))) throw Error('Leave these signs out: " % ^ & | < > !');
    // a \ right before the last quote would take that quote along
    // npm between quotes looks for itself in the folder it is started from, so a plain name goes without them
    return { file: 'cmd.exe', args: ['/d', '/s', '/c', `"${all.map((w, i) => (i === 0 && /^[\w-]+$/.test(w) ? w : `"${w.replace(/\\+$/, '$&$&')}"`)).join(' ')}"`], verbatim: true };
  };
  if (kind === 'npm') { const all = ['npm', 'run', '--silent', name, ...(words.length ? ['--', ...words] : [])]; return win ? shell(all) : { file: all[0]!, args: all.slice(1) }; }
  const path = win ? name.replaceAll('/', '\\') : name;
  switch (extname(name)) {
    case '.py': return { file: win ? 'python' : 'python3', args: [path, ...words] };
    case '.sh': return { file: 'bash', args: [name, ...words] };
    case '.ps1': return { file: win ? 'powershell' : 'pwsh', args: ['-NoProfile', '-File', path, ...words] };
    case '.rb': return { file: 'ruby', args: [path, ...words] };
    case '.bat': case '.cmd': if (win) return shell([path, ...words]); throw Error('This script only runs on Windows.');
    default: return { file: 'node', args: [path, ...words] };
  }
}
