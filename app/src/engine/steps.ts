import { agentSaid, kitSaid, skillName } from '../shared/plain';
import type { Stage, Step, StepKind } from '../shared/types';
import { appTool, useSays, type UseStep } from '../shared/using';
import { ADDED_FILE, BRIEFED_FILE, CAME_FILE, CHOICES_FILE, DRAWN_FILE, HANDED_FILE, isPointed, KEPT_FILE, MEASURED_FILE, MUSTS_FILE, NOTED_FILE, ONWARD_FILE, RAN_FILE, REMARKS_FILE, SCAN_FILE, PULL_FILE, SWAP_FILE, WRONG_FILE, madeIn, WEAK_FILE } from './pointed';

type Input = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const tail = (path: string) => path.split(/[\\/]/).filter(Boolean).slice(-2).join('/');
const short = (text: string, max = 90) => {
  const line = text.trim().split('\n')[0] ?? '';
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

const MAX_PATCH = 6000;
const signed = (sign: string, text: string) => text.split('\n').map((l) => sign + l).join('\n');
function patchOf(input: Input): { patch?: string } {
  // Codex gives its changes as a ready diff
  if (str(input.diff)) return { patch: str(input.diff).replace(/^@@.*$/gm, ' ').trim().slice(0, MAX_PATCH) };
  const edits = Array.isArray(input.edits) ? (input.edits as Input[]) : [input];
  const parts = edits.map((e) => [str(e.old_string) && signed('-', str(e.old_string)), str(e.new_string ?? e.content) && signed('+', str(e.new_string ?? e.content))].filter(Boolean).join('\n'));
  const patch = parts.filter(Boolean).join('\n \n').slice(0, MAX_PATCH);
  return patch ? { patch } : {};
}

const ownFile = (path: string) => {
  const name = path.split(/[\\/]/).at(-1)!;
  const made = madeIn(path);
  return made ? `The ${made} you picked` : ADDED_FILE.test(name) ? 'What you added' : SCAN_FILE.test(name) ? 'What you scanned' : CHOICES_FILE.test(name) ? 'What you chose' : CAME_FILE.test(name) ? 'The talk it came from' : MEASURED_FILE.test(name) ? 'What Cairvio measured' : NOTED_FILE.test(name) ? 'What you want differently in the plan' : MUSTS_FILE.test(name) ? 'What you get' : DRAWN_FILE.test(name) ? 'The drawing you picked' : WEAK_FILE.test(name) ? 'The test that has to get stronger' : WRONG_FILE.test(name) ? 'What went wrong in your app' : KEPT_FILE.test(name) ? 'The script to keep' : RAN_FILE.test(name) ? 'What came out before and now' : REMARKS_FILE.test(name) ? 'The remarks you picked' : HANDED_FILE.test(name) || ONWARD_FILE.test(name) ? 'Where the work stands' : PULL_FILE.test(name) ? 'What GitHub says' : SWAP_FILE.test(name) ? 'What you want instead' : BRIEFED_FILE.test(name) ? 'The brief you corrected' : name === 'likes.txt' ? 'What you like' : 'What you pointed at';
};

export const LOOKED = 'Looked at your screen in the app';
/** What the agent did in its copy of the app. */
function triedIn(input: Input): string {
  const all = Array.isArray(input.steps) ? (input.steps as unknown[]).filter((s): s is UseStep => typeof s === 'object' && s !== null) : [];
  return all.length ? short(`In a copy of your app: ${all.map((s, i) => { const t = useSays(s) ?? 'did something'; return i ? t[0]!.toLowerCase() + t.slice(1) : t; }).join(', ')}`) : 'Opened a copy of your app';
}

/** Claude Code keeps a picture that a tool gave in a file with a name for itself, like mcp-cairvio-blob-1798274558074-hkv9fb.png. */
const GIVEN = /[\\/]mcp-[^\\/]*-blob-\d+-\w+(?:\.\w+)?$/;
/** One tool call in plain words. */
export function stepFor(id: string, tool: string, input: Input): Step {
  const step = (kind: StepKind, label: string, detail?: string): Step => ({
    id, kind, label, state: 'busy', ...(detail ? { detail } : {}),
  });
  const app = appTool(tool);
  if (app) return step('app', app === 'look' ? LOOKED : triedIn(input));
  switch (tool) {
    case 'Read': return step('read', isPointed(str(input.file_path)) ? ownFile(str(input.file_path)) : GIVEN.test(str(input.file_path)) ? 'What a tool gave it' : tail(str(input.file_path)));
    case 'Glob':
    case 'Grep': return step('search', short(str(input.pattern)));
    case 'Edit':
    case 'MultiEdit':
    case 'Write': return { ...step('change', tail(str(input.file_path))), ...patchOf(input) };
    case 'NotebookEdit': return step('change', tail(str(input.notebook_path)));
    case 'Bash':
    case 'PowerShell': return step('run', short(str(input.description) ? agentSaid(str(input.description)) : kitSaid(str(input.command)).replace(/^“(.*)”$/, '$1')), str(input.command));
    case 'WebFetch': return step('web', short(str(input.url)));
    case 'WebSearch': return step('web', short(str(input.query)));
    case 'Agent':
    case 'Task': return step('helper', short(str(input.description) || 'A helper'));
    case 'Skill': return step('other', skillName(str(input.skill).replace(/^\//, '')));
    case 'mcp__toolbox__ask': return step('other', short(`Asked for ${str(input.use) || str((input.make as Input | undefined)?.name) || 'a tool'}`));
    default: return step('other', tool.replace(/^mcp__/, '').replaceAll('_', ' '));
  }
}

/** Leaves out quoted words, so a message about a commit is not taken for the commit itself. */
const bare = (command: string) => command.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '""');

/** Where a command can start: at the front, after ; & | ( { or a new line, or after a word like "then"; settings like A=1 may come first. */
const START = String.raw`(?:^|[;&|({!\n]|\b(?:then|do|else|time|sudo|command|exec|env)\s)\s*(?:\w+=\S*\s+)*`;

const LOOKS = /^\s*(?:(?:cd|ls|pwd|cat|head|tail|wc|grep|rg|echo|which|git\s+(?:log|show|diff|status|blame|ls-files|rev-parse|grep|push|fetch))(?=\s|$)|find\s)/;
/** Printing lines by their number is the one thing sed does here that surely writes nothing. */
const PRINTS = /\bsed\s+-n\s+(['"]?)[\d,;$p ]*p\1(?=\s|$)(?![^|;&\n]*\s['"]?-)/g;
/** Options that make a looking command write, also between quotes. */
const WRITES = /\$\(|`|--outp|\bfind\b[^|;&\n]*\s['"]?-(?:delete|exec|ok|fprint|fls)/;
const SAVES = /^\s*git\s+(?:add|commit)(?=\s|$)|^\s*(?:(?:npx\s+)?cairvio\s+session|npm\s+run\s+session)\s/;
const parts = (command: string) => {
  const plain = bare(command.replace(PRINTS, 'cat')).replace(/\s*2>(?:&1|\/dev\/null)/g, '');
  return />/.test(plain) || WRITES.test(command) ? null : plain.split(/&&|\|\||[;|&\n]/).filter((p) => p.trim());
};
/** Whether a command only looks, or sends what is there. Tests and checks can write too, such as with --fix. Anything else can have changed files, also when it says nothing about that. */
export const onlyLooks = (command: string) => parts(command)?.every((p) => LOOKS.test(p)) ?? false;
/** Whether a command does nothing but save what is there in git, so nothing it changed itself can be left. */
export const onlySaves = (command: string) => parts(command)?.every((p) => LOOKS.test(p) || SAVES.test(p)) ?? false;

/** Whether a command surely means to change files, and doesn't only run something that could. */
export const writes = (command: string) => /\bsed\s+(?:-\w+\s+)*-\w*i|\bperl\s+-\w*i|(?:^|[^\d&>])>>?\s*(?!&|\/dev\/|\/tmp\/)\S|\s--(?:fix|write)\b|\b(?:mv|cp|rm)\s|\bgit\s+(?:apply|restore|checkout|revert|merge(?!-)|stash(?!\s+(?:list|show)\b)|reset|cherry-pick)\b|\b(?:npm|pnpm|yarn)\s+(?:i|install|add|remove)\b/.test(bare(command));

// a web address is no path: two slashes would be a computer in the network on Windows
const PATH = String.raw`(?:~?/(?!/)|~\\|\.(?:\.|[\w-]+)[\\/]|[A-Za-z]:[\\/])`;
const home = (words: string) => words.replace(/\$(?:HOME\b|\{HOME\}|env:USERPROFILE\b)/g, '~');
/** Every path in these words that can lie outside the folder it runs in, also between quotes. */
export const pathsIn = (words: string) => [...home(words).matchAll(new RegExp(String.raw`(?:^|[\s=(<>:,])(?:"(${PATH}[^"\n]*)"|'(${PATH}[^'\n]*)'|(${PATH}(?:\\ |[^\s"';&|()<>])*))`, 'g'))].map((m) => m[1] ?? m[2] ?? m[3]!.replaceAll('\\ ', ' '));

/** A folder that can't be read from the words. */
export const UNSURE = '?';
const ABSOLUTE = /^(?:[~\\/]|[A-Za-z]:[\\/])/;
const GOES = /(?:^|[;&|({\n"']|\b(?:then|do|else)[ \t])[ \t]*(cd|chdir|pushd|popd|Set-Location|sl)(?=[\s;&|)"']|$)(?:[ \t]+(?:--|\/d)(?=[ \t]))?(?:[ \t]+("[^"\n]*"|'[^'\n]*'|(?:\\ |[^\s"';&|()])+))?/g;
/** So many folders the next command can begin in count, the shortest first: the longer ones only come from putting guesses after each other. */
const MOST = 12;
const joined = (base: string, to: string) => {
  let path = base === to || base.endsWith(`/${to}`) ? base : `${base}/${to}`;
  for (let was = ''; was !== path;) { was = path; path = path.replace(/(^|\/)(?!\.\.?\/|~\/)[^/\\]+\/\.\.(?=\/|$)/, '$1.').replace(/(^|\/)\.\//, '$1'); }
  return path;
};
const from = (bases: string[], to: string) => (ABSOLUTE.test(to) ? [to] : [...new Set(['.', ...bases].map((b) => (b === '.' || b === UNSURE ? to : joined(b, to))))].sort((a, b) => a.length - b.length).slice(0, MOST));
/** What is only written to a file is no command. A shell that is fed does run it. */
export const withoutText = (command: string) => command.replace(/^([^\n]*)<<-?[ \t]*(["']?)(\w+)\2([^\n]*)\n[\s\S]*?\n[ \t]*\3(?=\n|$)/gm, (all, before: string, _q, _end, after: string) => (/(?:^|[\s;&|(/])(?:ba|z|da)?sh\b/.test(before) ? all : `${before}${after}`));
/** Fills in the names whose value stands in the command itself. */
function filled(command: string) {
  let words = home(withoutText(command)).replace(/"?(?:\$\(|`)git rev-parse --show-toplevel(?:\)|`)"?/g, '.').replace(/(\bmkdir[ \t][^\n;&|]*?)([^\s;&|]+)([ \t]*&&[ \t]*cd[ \t]+)"?\$_"?/g, '$1$2$3$2');
  for (const [, name, value] of words.matchAll(/(?:^|[;&\n]|\bexport[ \t])[ \t]*([A-Za-z_]\w*)=("[^"$`\n]*"|'[^'\n]*'|(?:\$\(|`)mktemp[^)`\n]*[)`]|[^\s"'$`;&|]+)/g)) {
    const said = /mktemp/.test(value!) ? '/tmp' : value!.replace(/^(["'])(.*)\1$/, '$2');
    words = words.replace(new RegExp(String.raw`\$(?:${name}\b|\{${name}\})`, 'g'), () => said);
  }
  return words;
}
/**
 * Where a command can work, and where the next one can begin: an agent's next command starts in the project again, or where the last one
 * went. `went`: the folders the ones before it can have left it in. All of them count, because nothing says which it was.
 */
export function wentTo(command: string, went: string[] = []): { places: string[]; went: string[] } {
  const words = filled(command);
  const goes = [...words.matchAll(GOES)], seen = [...went];
  let now = went;
  for (const [, how, said = '~'] of goes) {
    const to = said.replace(/^(["'])(.*)\1$/, '$2').replaceAll('\\ ', ' ');
    if (how === 'popd' || to === '-') now = [...new Set(['.', ...seen])];
    else if (/[$`%*]/.test(to)) now = [UNSURE];
    else if (to !== '.') now = [...new Set([...(now.includes(UNSURE) && !ABSOLUTE.test(to) ? [UNSURE] : []), ...from(now, to)])];
    seen.push(...now);
  }
  // a script that is fed to another program, or written to run later, says where it writes too
  const named = [...new Set([...pathsIn(words), ...pathsIn(command)])].flatMap((p) => from(went, p));
  // only a command that goes to one named folder first, and does nothing when that fails, surely does nothing here
  const away = goes.length === 1 && goes[0]!.index === 0 && /^\s*[a-zA-Z]/.test(words) && now.length === 1 && now[0] !== UNSURE && ABSOLUTE.test(now[0]!) && /^[ \t]*&&(?:[^;&|\n()]|&&|\|(?!\|)|\d?>&\d)*$/.test(bare(words.slice(goes[0]![0].length)));
  return { places: [...new Set(away ? [...now, ...named] : ['.', ...seen, ...named])], went: goes.length ? now : went };
}

/** Whether a git command itself ran, not a command that only mentions its name. */
const ran = (command: string, git: 'push' | 'commit') => new RegExp(String.raw`${START}git(?:\s+(?:-[cC]\s+\S+|--?\S+))*\s+${git}(?![\w-])`).test(command);

/** Cairvio's own commands, by both of their names: `cairvio session` in a project, `session.mjs` in an older one. */
/** The verb stands right behind the name: `cairvio skill work build` reads a text, and makes nothing called build. */
const CAIRVIO = String.raw`\bcairvio(?:\.\w+|@[\w.-]+)?(?:\s+--?\S+)*\s+`;
const SESSION = String.raw`(?:${CAIRVIO}session\b|\bsession\.mjs\b|\bnpm run session\b)`;
const session = (flag: string) => new RegExp(String.raw`${SESSION}[^&|;]*?--${flag}\b`);
const TOPIC = new RegExp(String.raw`(?:${SESSION}(?:\s+--)?|${SESSION}[^&|;]*?--(?:beside|handover|serve|catch-up|finish)|${CAIRVIO}work)\s+([a-z0-9][\w-]*)(?=[\s;&|)]|$)`);
const isGate = (c: string) => /\b(?:npm run gate|cairvio\b[^&|;]*?\bgate|gate\.mjs)\b/.test(c) && !/--(?:list|update-baseline|unrecorded|stops|ok-loosened)\b/.test(c);

const STOPS = new RegExp(String.raw`${START}(?:(?:npx\s+)?kill-port|(?:xargs(?:\s+-\S+)*\s+)?(?:kill|pkill|killall|taskkill|fkill|Stop-Process)|fuser\s+-\w*k)\b`, 'i');
const STARTS = new RegExp(String.raw`\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|start|serve|preview)|vite|nodemon)\b`);
/** What a command does to the running app. `ended`: its work is finished, so it stays closed. `stopped`: it can be started again right after. */
export function doesToApp(command: string): 'ended' | 'stopped' | 'started' | null {
  const c = bare(withoutText(command));
  if (['finish', 'merge', 'remove', 'drop'].some((flag) => session(flag).test(c))) return 'ended';
  if (session('serve').test(c) || STARTS.test(c)) return 'started';
  // PowerShell gets its command between quotes
  return session('rest').test(c) || STOPS.test(c) || /\b(?:powershell|pwsh)\b.*\b(?:Stop-Process|taskkill)\b/i.test(command) ? 'stopped' : null;
}

export interface Command { stage: Stage | null; gate: boolean; review: boolean; card: boolean; topic?: string; touches?: string[] }

/**
 * What a command means for the timeline. Only what really ran counts: a stage is never guessed from what the agent says.
 */
export function readCommand(command: string): Command {
  // one apostrophe in a text for a file would take everything after it for quoted words
  const c = bare(withoutText(command));
  const gate = isGate(c);
  const topic = TOPIC.exec(c)?.[1];
  const touches = /--touches[\s=]+(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(command);
  return {
    stage: stageOf(c, gate), gate, card: /\b(?:cairvio\b[^&|;]*?\bboard|board\.mjs|npm run board)\b[^&|;]*--show\b/.test(c), review: /\b(?:cairvio\b[^&|;]*?\breview|review\.mjs)\b[^&|;]*--run\b/.test(c),
    ...(topic ? { topic } : {}),
    ...(touches ? { touches: (touches[1] ?? touches[2] ?? touches[3] ?? '').split(/[,\n]+/).map((t) => t.trim()).filter(Boolean) } : {}),
  };
}

function stageOf(c: string, gate: boolean): Stage | null {
  if ((ran(c, 'push') && !/--dry-run/.test(c)) || session('push').test(c) || session('merge').test(c)) return 'push';
  if ((ran(c, 'commit') && !/--dry-run/.test(c)) || session('finish').test(c)) return 'commit';
  if (gate) return 'check';
  if (session('approved').test(c)) return 'build';
  if (/--plan-save\b.*--approved\b/.test(c)) return 'plan';
  return null;
}

export const WORDS: Record<StepKind, [one: string, many: string]> = {
  app: ['Used your app', 'Used your app # times'],
  read: ['Read a file', 'Read # files'],
  search: ['Searched once', 'Searched # times'],
  change: ['Changed a file', 'Made # changes'],
  run: ['Ran a command', 'Ran # commands'],
  web: ['Looked something up', 'Looked up # things'],
  helper: ['Sent a helper', 'Sent # helpers'],
  other: ['Used a tool', 'Used # tools'],
};

/** "Read 6 files, made 2 changes": a row of steps in one line. */
export function summary(steps: Step[]): string {
  const count = new Map<StepKind, number>();
  for (const s of steps) count.set(s.kind, (count.get(s.kind) ?? 0) + 1);
  const parts = [...count].map(([kind, n]) => (n === 1 ? WORDS[kind][0] : WORDS[kind][1].replace('#', String(n))));
  return parts.map((p, i) => (i ? p[0]!.toLowerCase() + p.slice(1) : p)).join(', ');
}
