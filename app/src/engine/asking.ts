import { execFile } from 'node:child_process';
import { COMMANDS } from '../../../src/commands.mjs';
import type { Answer, Asking, Block, Command, Phase, Tone, Who } from '../shared/types';

/** What Cairvio can tell about a project. Each of these only reads: none of them writes a file or changes anything on GitHub. */
const ASKINGS: (Asking & { args: string[] })[] = ([
  ['weeks', 'How it goes', 'What got finished', 'Per week, and what moved since', ['retro']],
  ['cards', 'How it goes', 'What a card really takes', 'Small, medium and large, measured', ['shipped']],
  ['use', 'How it goes', 'AI use this week', 'By model, by command and by day', ['cost']],
  ['health', 'How it goes', 'Code health', 'The numbers behind the advice', ['health']],
  ['ready', 'Before people rely on it', 'What is still missing', 'For the step to production', ['phase', '--ready', 'production']],
  ['costs', 'Before people rely on it', 'What it costs to run', 'Per month, with the source of each price', ['costs']],
  ['licences', 'Safety', 'What your app is built on', 'And whether you may use it', ['licences']],
  ['access', 'Safety', 'Who can get in', 'People and keys that reach the project', ['access']],
  ['updates', 'Safety', 'Updates that wait', 'Take it, look first, or hold', ['updates']],
  ['main', 'Safety', 'Main branch', 'Guarded against accidents', ['protect', '--check']],
  ['signoff', 'Safety', 'Changes that need your signature', 'Money, health and personal data', ['signoff', '--list']],
  ['modules', 'Cairvio itself', 'Extras you can switch on', 'Parts of Cairvio, on or off', ['module', 'list']],
  ['doctor', 'Cairvio itself', 'Is everything set up right?', 'Version, rules and hooks', ['doctor']],
] as [string, string, string, string, string[]][]).map(([id, group, title, about, args]) => ({ id, group, title, about, args, command: `cairvio ${args.join(' ')}` }));

export const askings = (): Asking[] => ASKINGS.map(({ args: _args, ...a }) => a);

const run = (project: string, program: string, args: string[]) => new Promise<{ ok: boolean; out: string }>((done) => {
  execFile('node', [program, ...args], { cwd: project, windowsHide: true, maxBuffer: 16 << 20, timeout: 120_000 }, (e, out, err) => done({ ok: !e, out: `${out ?? ''}${e ? `\n${err ?? ''}` : ''}`.trim() }));
});

export async function ask(project: string, program: string, id: string): Promise<Answer> {
  const a = ASKINGS.find((x) => x.id === id);
  if (!a) throw Error('Cairvio can’t answer this.');
  const { out } = await run(project, program, a.args);
  return drawn(id, out);
}

/** An answer that isn't one of the two Cairvio gives must not read as "nothing is missing". */
export function before(project: string, program: string, phase: Phase): Promise<string[]> {
  return run(project, program, ['phase', '--ready', phase]).then(({ ok, out }) => stillMissing(ok, out));
}
export function stillMissing(ok: boolean, out: string): string[] {
  const what = missing(out).map((r) => r.text);
  if (!ok || (!what.length && !/^Nothing missing/m.test(out))) throw Error('Cairvio couldn’t say what is still missing.');
  return what;
}

const number = (s: string) => Number(s.replaceAll(',', ''));
const short = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} billion` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e4 ? `${Math.round(n / 1e3)} thousand` : String(n));
/** "864 k", "1.2 M" or "12,345", the ways Cairvio writes a number of tokens. */
const tokens = (s: string) => { const m = /^([\d.,]+)\s*([kMB])?$/.exec(s.trim()); return m ? number(m[1]!) * ({ k: 1e3, M: 1e6, B: 1e9 }[m[2] ?? ''] ?? 1) : 0; };
const list = (rows: { text: string; note?: string; tone: Tone }[], title?: string): Block[] => (rows.length ? [{ kind: 'list', ...(title ? { title } : {}), rows }] : []);
const bars = (title: string, rows: { label: string; value: number; says: string }[]): Block[] => (rows.length ? [{ kind: 'bars', title, rows }] : []);

/** What a phase asks for, in everyday words. */
const NEEDS: [RegExp, string][] = [
  [/personal data is kept/, 'What you keep about people, and why'], [/^errors you get to see/, 'Hearing about it when something fails'], [/^what is protected/, 'What is protected and what is open'],
  [/^a walk through/, 'The important paths, clicked through by itself'], [/licences list/, 'A yes on everything your app is built on'], [/^backups/, 'A backup that was put back once'],
  [/^a way back/, 'A way back to the last version'], [/^who hears/, 'Who hears about it when it breaks'], [/security scan/, 'A security check every week'], [/^where and how it runs/, 'Where and how it runs'],
];
const missing = (out: string) => [...out.matchAll(/^ {2}- (.+)$/gm)].map(([, what]) => ({ text: NEEDS.find(([test]) => test.test(what!))?.[1] ?? what!, tone: 'warn' as const }));

const EXTRAS: Record<string, string> = { ui: 'Screens', security: 'Security', testing: 'Test helpers', dev: 'Start files', map: 'App map', deploy: 'Going online', production: 'Running for real people', ai: 'AI in your app', cluster: 'More than one server' };

/** A picture of an answer. What isn't recognised stays in Cairvio's own words, so a new version of it is never shown wrong. */
export function drawn(id: string, raw: string): Answer {
  return { raw, blocks: DRAW[id]?.(raw) ?? [] };
}

const DRAW: Record<string, (out: string) => Block[]> = {
  weeks: (out) => {
    const line = /^Shipped per week[^:]*: (.+)$/m.exec(out)?.[1] ?? '';
    const streak = /^Streak: (\d+) weeks? in a row/m.exec(out)?.[1];
    return [
      ...bars('Finished per week', [...line.matchAll(/W(\d+) (\d+)/g)].map(([, w, n]) => ({ label: `Week ${Number(w)}`, value: Number(n), says: n! }))),
      ...(streak ? list([{ text: `${streak} weeks in a row with something finished`, tone: 'good' }]) : []),
    ];
  },
  cards: (out) => {
    const rows = [...out.matchAll(/^ {2}(small|medium|large) \((\d+)\): typically (\d+) lines changed in (\d+) files?, (\d+) days?, (\d+) rounds? with you/gm)];
    const bigger = /^ {2}bigger than they looked: (.+)$/m.exec(out)?.[1] ?? '';
    return [
      ...bars('Lines changed in a typical card', rows.map(([, size, n, lines, files]) => ({ label: `${size![0]!.toUpperCase()}${size!.slice(1)}`, value: Number(lines), says: `${lines} lines in ${files} files, from ${n} cards` }))),
      ...list([...bigger.matchAll(/#(\d+) \((small|medium|large): (\d+) lines/g)].map(([, n, size, lines]) => ({ text: `#${n} looked ${size}`, note: `${lines} lines`, tone: 'warn' as const })), 'Bigger than they looked'),
    ];
  },
  use: (out) => {
    const under = (head: string) => { const from = out.indexOf(`\n${head}`); return from < 0 ? [] : [...(/^(?: {2}.+\n?)+/m.exec(out.slice(out.indexOf('\n', from + 1) + 1))?.[0] ?? '').matchAll(/^ {2}(.+?): ([\d.,]+ ?[kMB]?) tokens/gm)]; };
    const rows = (head: string, name = (s: string) => s) => under(head).map(([, label, n]) => ({ label: name(label!), value: tokens(n!), says: short(tokens(n!)) }));
    if (/^No AI answers recorded/.test(out)) return list([{ text: 'No AI use on record for this week', tone: 'plain' }]);
    return [...bars('Tokens by day', rows('By day', (d) => (/^\d{4}-\d\d-\d\d$/.test(d) ? new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' }) : d))), ...bars('Tokens by model', rows('By model', model)), ...bars('Tokens by command', rows('By command'))];
  },
  health: (out) => {
    const one = (test: RegExp, text: string, tone: (n: number) => Tone = (n) => (n ? 'warn' : 'good')) => { const m = test.exec(out); return m ? [{ text, note: m[1]!, tone: tone(number(m[1]!)) }] : []; };
    return list([
      ...one(/^files over \d+ lines of work\s+([\d,]*\d)/m, 'Files that are too long'), ...one(/^functions of \d+ lines or more\s+([\d,]*\d)/m, 'Functions that do too much'),
      ...one(/^functions copied word for word\s+([\d,]*\d)/m, 'Functions copied word for word'), ...one(/^folders over \d+ files\s+([\d,]*\d)/m, 'Folders with too many files'),
      ...one(/^code files\s+([\d,]*\d)/m, 'Files of code', () => 'plain'), ...one(/^test files\s+([\d,]*\d)/m, 'Files of tests', () => 'plain'),
    ]);
  },
  ready: (out) => (/^Nothing missing/m.test(out) ? list([{ text: 'Nothing is missing', tone: 'good' }]) : list(missing(out))),
  costs: (out) => (/no running costs filled in/.test(out) ? list([{ text: 'No running costs filled in yet', tone: 'plain' }]) : []),
  licences: (out) => {
    const all = [...out.matchAll(/^- (.+): (allowed|NOT allowed|not checked yet|takes no data)(?:, ([^:;,(]+))?/gm)];
    const of = (state: string, tone: Tone) => all.filter((m) => m[2] === state).map((m) => ({ text: m[1]!, tone, ...(m[3] ? { note: m[3].trim() } : {}) }));
    return [...list(of('NOT allowed', 'bad'), 'You may not use this in an app for others'), ...list(of('not checked yet', 'warn'), 'Nobody read the rules of this yet'), ...list(of('allowed', 'good'), 'You may use this')];
  },
  access: (out) => {
    const section = (head: string) => [...(out.split(/^## /m).find((s) => s.startsWith(head)) ?? '').matchAll(/^- (?:\[ \] )?(.+)$/gm)].map((m) => m[1]!.replaceAll('**', '').split(': ')[0]!);
    if (/refused the list|could not be reached|gh is not/.test(out)) return list([{ text: 'GitHub didn’t give the list of people', note: 'Only the owner can ask for it', tone: 'plain' }]);
    return [...list(section('On GitHub but not').map((text) => ({ text, tone: 'warn' })), 'Can get in, and nobody wrote down why'), ...list(section('Check by hand').map((text) => ({ text, tone: 'plain' })), 'Look at these yourself')];
  },
  updates: (out) => {
    const of = (test: RegExp, tone: Tone) => [...out.matchAll(test)].map((m) => ({ text: m[1]!, tone }));
    const found = [...list(of(/^ALERT \w+\s+([^:]+):/gm, 'bad'), 'A known hole'), ...list(of(/^#\d+ take it: (.+?) {2}/gm, 'good'), 'Take it'), ...list(of(/^#\d+ look first: (.+?) {2}/gm, 'warn'), 'Look first'), ...list(of(/^#\d+ hold: (.+?) {2}/gm, 'bad'), 'Hold')];
    return found.length ? found : /no pull request from/.test(out) ? list([{ text: 'No update is waiting', tone: 'good' }]) : /could not be reached/.test(out) ? list([{ text: 'GitHub couldn’t be reached', tone: 'plain' }]) : [];
  },
  main: (out) => {
    const row = (text: string, line?: string) => (line === undefined ? [] : [{ text, tone: /^(?:the guard is in place|main is protected\b)/.test(line) ? 'good' as const : 'warn' as const }]);
    return list([...row('On this computer', /^this computer: (.+)$/m.exec(out)?.[1]), ...row('On GitHub', /^GitHub: (.+)$/m.exec(out)?.[1])]);
  },
  signoff: (out) => (/nothing needs a sign-off/.test(out) ? list([{ text: 'Nothing here needs your signature', tone: 'plain' }]) : []),
  modules: (out) => {
    const all = [...out.matchAll(/^\s*\[\s*(enabled|off)\s*\]\s+(\S+)\s+(.+)$/gm)];
    const of = (state: string) => all.filter((m) => m[1] === state).map((m) => ({ text: EXTRAS[m[2]!] ?? m[2]!, note: m[3]!, tone: state === 'off' ? 'plain' as const : 'good' as const }));
    return [...list(of('enabled'), 'On'), ...list(of('off'), 'Off')];
  },
};

/** "claude-opus-5-6" as people say it. */
export function model(id: string): string {
  const name = id.split('/').at(-1)!.replace(/-\d{8}$/, '').replace(/(\d)-(?=\d)/g, '$1.');
  return name.split('-').map((w) => (/^gpt$/i.test(w) ? 'GPT' : w[0] ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}

const STEPS: Record<Who['step'], string[]> = { plan: ['spec', 'work'], design: ['ui'], build: ['build'], review: ['review'] };
type Route = { task: string; stage: string | null; model?: string; agent?: string | null; effort?: string; error?: string };
/** Who does which step. Empty when the person chose nothing, and then each agent uses its own model. */
export function readWho(out: string): Who[] {
  let routes: Route[] = [];
  try {
    const { profiles } = JSON.parse(out.slice(out.indexOf('{'))) as { profiles: { default: boolean; routes: Route[] }[] };
    routes = (profiles.find((p) => p.default) ?? profiles[0])?.routes ?? [];
  } catch { return []; }
  return (Object.keys(STEPS) as Who['step'][]).flatMap((step): Who[] => {
    const r = STEPS[step].flatMap((task) => routes.filter((x) => x.task === task && !x.stage && !x.error && x.model))[0];
    return r ? [{ step, model: model(r.model!), ...(r.agent ? { agent: r.agent } : {}), ...(r.effort && r.effort !== 'providerDefault' ? { effort: r.effort } : {}) }] : [];
  });
}
export const who = async (project: string, program: string) => readWho((await run(project, program, ['models', 'profiles', '--json'])).out);

/** The skills of the agent, in everyday words. The rest of the list comes from Cairvio itself. */
const SKILLS: [name: string, about: string, needs?: string][] = [
  ['next', 'What to do now'], ['work', 'Work on a card, from plan to push', 'A card number, or what you want'], ['idea', 'Put an idea or a bug on the board', 'The idea'],
  ['shape', 'Is this idea worth building?', 'The idea'], ['estimate', 'What would this really take?', 'A card number or an idea'], ['spec', 'Write a plan without building it', 'A card number'],
  ['spike', 'Try something out and throw it away', 'The question'], ['ui', 'Design a screen, or look for a style', 'A card number, or “look”'], ['debug', 'Find out why something goes wrong', 'What you saw'],
  ['check', 'Run the checks and say what failed'], ['review', 'Look at finished work with fresh eyes', 'The session'], ['arch', 'Choose how your app is built', '“design”, or one question'],
  ['anatomy', 'How one part is built, and how to tidy it', 'The part'], ['advise', 'Ask an advisory board a big question', 'The question'], ['docs', 'Bring the pages up to date', 'What to change, or “catch-up”'],
  ['tidy', 'Clean up the board'], ['lesson', 'Remember a correction for good', 'The rule'], ['retro', 'Look back at the week'], ['secops', 'Go through the security report'],
  ['launch', 'Decide where your app runs'], ['market', 'Find your first users'], ['models', 'Choose which model does what'], ['setup', 'A tour of Cairvio in this project'],
];
/** Said by the window, where Cairvio's own line is written for a programmer. */
const ABOUT: Record<string, string> = {
  status: 'Where the project stands now', doctor: 'Is Cairvio set up right?', board: 'The cards, and what comes first', gate: 'Run the checks', work: 'Make a folder for a new session', ship: 'Can this session go to main?',
  session: 'The session folders', 'stop-points': 'Asks for your yes (used by the agents)', harness: 'The hooks in your agents', init: 'Start using Cairvio in a project', new: 'Start a new project', setup: 'Fetch a version of Cairvio',
  sync: 'Refresh Cairvio’s own files in the project', eject: 'Take Cairvio out of the project', restore: 'Bring back files from a backup', update: 'Move the project to another version of Cairvio', module: 'Switch extras on or off',
  skill: 'The skills and guides', config: 'Look at or change the settings', models: 'Which model does what', levels: 'Which checks stop you', phase: 'Prototype, pilot or production', 'build:loop': 'Build an approved card by itself',
  verify: 'Which proof a change needs', review: 'A review by fresh eyes', stage: 'What stage the project is in', pilot: 'Is the work getting better?', map: 'One line for every file', health: 'The numbers of the code', anatomy: 'How a part is built',
  arch: 'The map of your app, and proposals to change it', measure: 'Before and after a change', move: 'Move files and everything that points to them', protect: 'Guard the main branch', updates: 'Updates that wait', secops: 'The security scan',
  'setup-check': 'Can a new computer run it?', signoff: 'Sign a sensitive change yourself', access: 'Who can get in', changelog: 'What is new, for your users', retro: 'The numbers of the week', load: 'Many visitors at once', speed: 'How fast it is on a slow phone',
  starts: 'Does the app open?', 'infra-check': 'Are the servers set up safely?', 'infra-plan': 'Change a server, after you read the plan', drill: 'Put a backup back, to prove it works', 'launch-check': 'Is the landing page ready?', costs: 'What it costs to run',
  usage: 'Which parts of Cairvio you use', cost: 'AI use by model and day', shipped: 'What a card really takes', history: 'Plans and decisions you approved', coverage: 'How much the tests cover', library: 'Extra guides you can take in', licences: 'What you may use',
  picture: 'Draw what a change touches', names: 'Plain names for parts of the code', drift: 'Values outside your style', leaks: 'Look for passwords', perfbudget: 'How heavy the pages are', unused: 'Code nothing uses', surfaces: 'Where the app is used', release: 'Make a new version',
  schedule: 'Jobs that run by themselves', logs: 'What the server said', notes: 'Notes of the sessions', packages: 'Are the packages the same everywhere?',
};

export const commands = (): Command[] => [
  ...SKILLS.map(([name, about, needs]): Command => ({ name: `/${name}`, about, usage: `/${name}`, skill: true, ...(needs ? { needs } : {}) })),
  ...[...COMMANDS].filter(([name, c]) => c.status === 'ready' && name !== 'help' && name !== 'version').map(([name, c]): Command => ({ name, about: ABOUT[name] ?? c.summary, usage: `cairvio ${c.usage ?? name}` })),
];
