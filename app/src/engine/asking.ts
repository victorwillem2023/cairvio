import { kitSaid, skillName } from '../shared/plain';
import { DOCTOR_DRIFT, pendingSignoffFiles } from '../shared/safety';
import type { Answer, Asking, Block, Extra, Phase, Tone, Who } from '../shared/types';
import { modelName as model } from '../shared/agents';
import { GROUPS } from './roles';
import { runNode } from './computer';

/** What Cairvio can tell about a project. Each of these only reads: none of them writes a file or changes anything on GitHub. */
const ASKINGS: (Asking & { args: string[] })[] = ([
  ['week', 'weeks', 'How it goes', 'What got finished', 'Per week, and what moved since', ['retro']],
  ['week', 'cards', 'How it goes', 'What a card really takes', 'Small, medium and large, measured', ['shipped']],
  ['week', 'use', 'How it goes', 'AI use this week', 'By model, by command and by day', ['cost']],
  ['week', 'health', 'How it goes', 'Code health', 'The numbers behind the advice', ['health']],
  ['safety', 'main', 'Safety', 'Main branch', 'Guarded against accidents', ['protect', '--check']],
  ['safety', 'updates', 'Safety', 'Updates that wait', 'Take it, look first, or hold', ['updates']],
  ['safety', 'access', 'Safety', 'Who can get in', 'People and keys that reach the project', ['access']],
  ['safety', 'licences', 'Safety', 'What your app is built on', 'And whether you may use it', ['licences']],
  ['safety', 'assets', 'Safety', 'Files that are far too big', 'Models, pictures and sound', ['assets']],
  ['safety', 'signoff', 'Safety', 'Changes that need your signature', 'Money, health and personal data', ['signoff', '--list']],
  ['safety', 'doctor', 'Safety', 'Is everything set up right?', 'Version, rules and hooks', ['doctor']],
  ['safety', 'ready', 'Before people rely on it', 'What is still missing', 'For the step to production', ['phase', '--ready', 'production']],
  ['safety', 'costs', 'Before people rely on it', 'What it costs to run', 'Per month, with the source of each price', ['costs']],
] as [Asking['tab'], string, string, string, string, string[]][]).map(([tab, id, group, title, about, args]) => ({ tab, id, group, title, about, args }));

export const askings = (): Asking[] => ASKINGS.map(({ args: _args, ...a }) => a);

const run = (project: string, program: string, args: string[]) => new Promise<{ ok: boolean; out: string }>((done) => {
  runNode([program, ...args], { cwd: project, maxBuffer: 16 << 20, timeout: 120_000 }, (e, out, err) => done({ ok: !e, out: `${out ?? ''}${e ? `\n${err ?? ''}` : ''}`.trim() }));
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

const EXTRAS: Record<string, [name: string, about: string]> = {
  ui: ['Screens', 'Draws screens before they are built, in your style'],
  security: ['Security', 'Guards what comes into your app, with a guide and tests'],
  testing: ['Test helpers', 'A clock and data that tests can set themselves'],
  dev: ['Start files', 'Starts your app with one double-click'],
  map: ['App map', 'A map of your app, and pages about what it asks for'],
  deploy: ['Going online', 'What your app needs to run on a server'],
  production: ['Running for real people', 'Logs, a sign that it runs, and clear errors'],
  ai: ['AI in your app', 'One place that calls a model, with a limit on what it uses'],
  cluster: ['More than one server', 'For an app that needs a cluster'],
};
/** The extras of a project, from Cairvio's own list. */
export function extrasIn(out: string): Extra[] {
  const all = JSON.parse(out.slice(out.indexOf('['))) as { name: string; enabled: boolean; what: string }[];
  return all.map((m) => ({ id: m.name, name: EXTRAS[m.name]?.[0] ?? m.name, about: EXTRAS[m.name]?.[1] ?? m.what, on: m.enabled }));
}
export const extras = async (project: string, program: string) => extrasIn((await run(project, program, ['module', 'list', '--json'])).out);

/** A picture of an answer. What isn't recognised stays in Cairvio's own words, so a new version of it is never shown wrong. */
export function drawn(id: string, raw: string): Answer {
  const blocks = (DRAW[id]?.(raw) ?? []).map((b): Block => (b.kind === 'list' ? { ...b, rows: b.rows.map((r) => ({ ...r, text: kitSaid(r.text), ...(r.note ? { note: kitSaid(r.note) } : {}) })) } : b));
  return { raw: kitSaid(raw), blocks };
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
    return [...bars('Tokens by day', rows('By day', (d) => (/^\d{4}-\d\d-\d\d$/.test(d) ? new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' }) : d))), ...bars('Tokens by model', rows('By model', model)), ...bars('Tokens by kind of work', rows('By command', (c) => skillName(c.replace(/^\//, ''))))];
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
    if (/ACCESS\.md is missing/.test(out)) return list([{ text: 'No access list yet', note: 'Create one to record who can reach this project', tone: 'warn' }]);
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
  signoff: (out) => {
    if (/nothing needs a sign-off/.test(out)) return list([{ text: 'Nothing here needs your signature', tone: 'plain' }]);
    if (/This change touches no sensitive file\./.test(out)) return list([{ text: 'This change touches no sensitive files', tone: 'good' }]);
    if (/This version is signed/.test(out)) return list([{ text: 'This sensitive change is signed', tone: 'good' }]);
    if (/This version is not signed/.test(out)) {
      const files = pendingSignoffFiles(out);
      return list([{ text: 'This sensitive change still needs your signature', ...(files.length ? { note: files.join(', ') } : {}), tone: 'warn' }]);
    }
    return [];
  },
  doctor: (out) => {
    if (/Doctor checks passed\./.test(out)) return list([{ text: 'Everything is set up right', tone: 'good' }]);
    if (DOCTOR_DRIFT.test(out)) return list([{ text: 'Some Cairvio files are out of sync', note: 'Refresh them below', tone: 'warn' }]);
    return [];
  },
};

const STEPS: Record<Who['step'], string[]> = Object.fromEntries(Object.entries(GROUPS).map(([step, g]) => [step, g.tasks])) as Record<Who['step'], string[]>;
type Route = { task: string; stage: string | null; model?: string; opencode?: string | null; pi?: string; agent?: string | null; effort?: string; error?: string };
/** Who does which step. Empty when the person chose nothing, and then each agent uses its own model. */
export function readWho(out: string): Who[] {
  let routes: Route[] = [];
  try {
    const { profiles } = JSON.parse(out.slice(out.indexOf('{'))) as { profiles: { default: boolean; routes: Route[] }[] };
    routes = (profiles.find((p) => p.default) ?? profiles[0])?.routes ?? [];
  } catch { return []; }
  return (Object.keys(STEPS) as Who['step'][]).flatMap((step): Who[] => {
    // harder work has no task of its own, only a stage
    const [stage] = STEPS[step].length ? [] : GROUPS[step].stages, mine = stage ? routes.filter((x) => x.stage === stage) : STEPS[step].flatMap((task) => routes.filter((x) => x.task === task && !x.stage));
    const r = mine.find((x) => !x.error && x.model);
    const also = r && [...new Set(routes.filter((x) => !x.error && x.model && (x.model !== r.model || (x.effort ?? r.effort) !== r.effort || (x.agent ?? r.agent) !== r.agent) && (x.stage ? GROUPS[step].stages.includes(x.stage) : STEPS[step].includes(x.task))).map((x) => (x.model === r.model && x.effort !== r.effort ? `${model(x.model!)} on another effort` : model(x.model!))))];
    if (!r && mine.some((x) => /No available (model|alternative)/.test(x.error ?? ''))) return [{ step, model: 'Not available now', off: true }];
    return r ? [{ step, ...(also?.length ? { also } : {}), model: model(r.model!), id: r.model!.split('/').at(-1)!, ...((r.agent === 'pi' ? r.pi : r.agent === 'opencode' && r.opencode) ? { ref: (r.agent === 'pi' ? r.pi : r.opencode)! } : {}), ...(r.agent ? { agent: r.agent } : {}), ...(r.effort && r.effort !== 'providerDefault' ? { effort: r.effort } : {}) }] : [];
  });
}
export const who = async (project: string, program: string) => readWho((await run(project, program, ['models', 'profiles', '--json'])).out);
