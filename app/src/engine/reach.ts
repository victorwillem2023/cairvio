import { audienceOf } from '../../../payload/workflow/tools/lib/audience.mjs';
import { allowed } from '../../../payload/workflow/tools/lib/network.mjs';
import { matchesAny } from '../../../payload/workflow/tools/lib/glob.mjs';
import { DATA_FILE, notCommercial, projectInputs } from '../../../payload/workflow/tools/lib/licences.mjs';
import { fingerprint } from '../../../payload/workflow/tools/lib/loosened.mjs';
import type { Changes, LooseRule, Question, Reach, ReachAsk, Source, VerdictLine } from '../shared/types';
import { git, nameOf, namesIn, type Names } from './changes';
import type { Asked } from './grow';
import { filesAt, isApp } from './shape';

/** An entry of the project's own list of sources, as someone wrote it: nothing in it is sure to be there. */
export interface Entry { name?: string; hosts?: string[]; files?: string[]; licence?: string; terms?: string; commercial?: string; credit?: string; checked?: string; data?: boolean; why?: string }
export interface Config { roots?: string[]; skipFiles?: string[]; licences?: Entry[]; security?: { egress?: string[] }; project?: { audience?: string }; performance?: { maxKb?: number } | null; size?: Record<string, unknown> }
/** The project at one moment, read for what it reaches outside itself. */
export interface Moment { config: Config; files: Map<string, string>; hosts: Map<string, string[]>; data: string[]; kinds: Map<string, string[]> }

const object = (text: string | undefined): Record<string, unknown> => { try { const v: unknown = JSON.parse((text ?? '{}').replace(/^\uFEFF/, '')); return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}; } catch { return {}; } };
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** The settings the project wrote. What isn't in the shape Cairvio takes is left out, so nothing here can trip over it. */
export function configOf(text: string | undefined): Config {
  const c = object(text) as Config;
  const list = Array.isArray(c.licences) ? c.licences.filter((e) => e && typeof e === 'object').map((e) => ({ ...e, hosts: texts(e.hosts), files: texts(e.files) })) : undefined;
  const { licences: _l, security, ...rest } = c;
  const egress = security && typeof security === 'object' && Array.isArray(security.egress) ? texts(security.egress) : undefined;
  return { ...rest, roots: texts(c.roots).length ? texts(c.roots) : ['src'], skipFiles: texts(c.skipFiles), ...(list ? { licences: list } : {}), ...(egress ? { security: { egress } } : {}) };
}

/** Text that can hold an address, a credit or a notice; a lock file or a picture never does. */
const READ = /\.(?:[mc]?[jt]sx?|vue|svelte|astro|rs|py|go|json|html?|css|md|txt)$|(?:^|\/)(?:licen[cs]e|notice|copying|attribution)[^/]*$/i;
export async function momentOf(project: string, tree: string): Promise<Moment> {
  const paths = (await git(project, ['ls-tree', '-r', '-z', '--full-tree', '--name-only', tree])).split('\0').filter(Boolean);
  const files = await filesAt(project, tree, (f) => READ.test(f) && !DATA_FILE.test(f) && !/(?:^|[-.])lock\b[^/]*$/.test(f));
  const config = configOf(files.get('cairvio.json'));
  const { hosts, data, kinds } = projectInputs({ config, paths, read: (f) => files.get(f) ?? null, isCode: isApp, isTest: () => false });
  return { config, files, hosts, data, kinds };
}

/** Whether an entry of the list lets the app use its source. */
export function mayUse(e: Entry | undefined, forMe: boolean): Source['may'] {
  if (e?.data === false) return e.why ? 'none' : 'unchecked';
  if (forMe) return 'free';
  if (e?.commercial === 'no') return 'no';
  // a yes that nobody can check is no yes, and one that its own licence contradicts isn't either
  return e?.commercial === 'yes' && e.licence && e.terms && !notCommercial(e.licence) ? 'yes' : 'unchecked';
}
const folderOf = (f: string) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');

/** Nothing is said about services in the project's file. `null` there switches the check off. */
const unwritten = (text: string | undefined): boolean => {
  if (text === undefined) return false;
  const { security } = object(text);
  return security === undefined || (typeof security === 'object' && security !== null && (security as Record<string, unknown>).egress === undefined);
};

/** What a change reaches that main doesn't: services nobody allowed, and data whose licence nobody looked up. */
export function newIn(was: Moment, now: Moment, names: Names): Pick<Reach, 'hosts' | 'data'> {
  const known = was.config.security?.egress ?? [];
  // a project with Cairvio that wrote no list has an empty one: its network check then stops every service
  const list = now.config.security?.egress ?? (unwritten(now.files.get('cairvio.json')) ? [] : undefined);
  const hosts = [...now.hosts].filter(([h]) => !was.hosts.has(h) && !allowed(h, known)).map(([host, at]) => ({
    host, parts: [...new Set(at.map((a) => nameOf(a.replace(/:\d+$/, ''), names)))].slice(0, 3), ...(list && !allowed(host, list) ? { unlisted: true as const } : {}),
  }));
  // who the app is for is taken from main: the change itself can't make it free of licences
  const had = new Set(was.data), entries = now.config.licences ?? [], forMe = audienceOf(was.config) === 'me';
  const may = (covers: (files: string[]) => boolean) => mayUse(entries.find((e) => covers(e.files ?? [])), forMe);
  const data = new Map<string, Reach['data'][number]>();
  const put = (folder: string, file: string, said: Source['may'], away?: true) => {
    if (said !== 'no' && said !== 'unchecked') return;
    const key = `${said} ${away ? file : folder}`, one = data.get(key) ?? { folder, files: [], ...(said === 'no' ? { no: true as const } : {}), ...(away ? { away } : {}) };
    data.set(key, { ...one, files: [...one.files, file] });
  };
  for (const f of now.data) if (!had.has(f)) put(folderOf(f), f.slice(folderOf(f) ? folderOf(f).length + 1 : 0), may((files) => matchesAny(f, files)));
  const ends = (ext: string) => (f: string) => f.toLowerCase().endsWith(`.${ext}`);
  for (const ext of now.kinds.keys()) if (!was.kinds.has(ext) && !was.data.some(ends(ext))) put('', `.${ext} files`, may((files) => files.some(ends(ext))), true);
  return { hosts, data: [...data.values()] };
}

const RULES: Record<string, string> = {
  'size > maxLines': 'How long a file may be', 'size > maxWorkLines': 'How long a file may be', 'size > allowance': 'How much a big file may grow', 'functions > maxLines': 'How long a function may be',
  'width > max': 'How many files a folder may hold', 'copies > minLines': 'When code counts as a copy', 'performance > maxKb': 'How heavy a page may be', 'nesting > max': 'How deep a function may go',
};
const BASE: Record<string, (file: string) => string> = {
  sizes: (f) => `How long “${f}” may be`, functions: (f) => `How long a function in “${f}” may be`, depths: (f) => `How deep “${f}” may go`, width: (f) => `How many files “${f}” may hold`,
};
/** One line of Cairvio about a looser rule, in words with the old and the new value. What it can't read stays as Cairvio said it. */
export function ruleSaid(line: string, names: Names): LooseRule {
  const id = fingerprint(line);
  const m = /^(.+?): (?:(?:raised|steps reduced|changed from) )?(.+?) (?:->|to) (.+)$/.exec(line);
  const key = m?.[1] ?? line.split(': ')[0]!;
  const base = /^baseline (\w+) > ([^:]+)/.exec(key);
  const say = RULES[key] ?? (base && BASE[base[1]!] ? BASE[base[1]!]!(nameOf(base[2]!, names)) : undefined);
  if (m && say) return { id, say, before: m[2]!, after: m[3]! };
  const off = /^(.+?): turned off$/.exec(line), out = /^(.+?): taken out \(was (.+)\)$/.exec(line);
  if (off) return { id, say: RULES[off[1]!] ?? off[1]!, before: 'on', after: 'off' };
  if (out) return { id, say: RULES[out[1]!] ?? out[1]!, before: out[2]!, after: 'gone' };
  return m ? { id, say: key, before: m[2]!, after: m[3]! } : { id, say: line };
}

const HEAD = 'This change loosens the code rules:';
/** What `cairvio gate --ok-loosened` lists when nobody can type in it: it changes nothing then. Null when it gave no answer. */
export function readLoose(output: string, names: Names): LooseRule[] | null {
  const lines = output.split(/\r?\n/);
  const from = lines.indexOf(HEAD);
  if (from < 0) return lines.some((l) => l.startsWith('nothing loosened')) ? [] : null;
  const rules = [];
  for (const l of lines.slice(from + 1)) { if (!l.startsWith('  ')) break; rules.push(ruleSaid(l.slice(2), names)); }
  return rules;
}
export const looseIn = async (folder: string, ask: Asked): Promise<LooseRule[] | null> => {
  const [out, names] = await Promise.all([ask(folder, ['gate', '--ok-loosened'], 40).catch(() => ''), namesIn(folder)]);
  return readLoose(out, names);
};

export async function reachOf(project: string, c: Pick<Changes, 'base' | 'tree'>, folder: string | null, ask: Asked): Promise<Omit<Reach, 'key'>> {
  const [was, now, names, rules] = await Promise.all([momentOf(project, `${c.base}^{tree}`), momentOf(project, c.tree), namesIn(folder ?? project), folder ? looseIn(folder, ask) : null]);
  return { ...newIn(was, now, names), rules: rules ?? [], ...(folder && !rules ? { unread: 'rules' as const } : {}) };
}

/** What the person answered about, so it is never asked again in this session. Data goes by file: a yes to one is none to the next. */
const keysOf = (ask: ReachAsk): string[] => (ask.what === 'host' ? [`reach host ${ask.host}`] : ask.what === 'rules' ? [`reach rules ${ask.rules.map((r) => r.id).sort().join(' ')}`]
  : ask.files.map((f) => `reach data${ask.no ? ' no' : ''} ${ask.folder ? `${ask.folder}/` : ''}${f}`));
/** Only `yes` is a yes. `out`: they want it gone; `look`: someone looks up first whether it may be used. */
export const answeredKeys = (ask: ReachAsk, how: 'yes' | 'out' | 'look') => keysOf(ask).map((k) => (how === 'yes' ? k : `${k} ${how}`));
/** Everything a change reaches, without what is done. */
const asksOf = (r: Reach, done: (key: string) => boolean): ReachAsk[] => {
  const all: ReachAsk[] = [...r.hosts.map((h) => ({ what: 'host' as const, ...h })), ...r.data.map((d) => ({ what: 'data' as const, ...d })), ...(r.rules.length ? [{ what: 'rules' as const, rules: r.rules }] : [])];
  return all.map((a) => { const keys = keysOf(a); return a.what === 'data' ? { ...a, files: a.files.filter((_, i) => !done(keys[i]!)) } : a; })
    .filter((a) => (a.what === 'data' ? a.files.length > 0 : !done(keysOf(a)[0]!)));
};

/** What was brought in, by the kind of file: two names say little to who never saw them. */
const thisData = (files: string[]) => (files.every((f) => /\.(?:ttf|otf|woff2?)$/i.test(f)) ? (files.length > 1 ? 'These fonts' : 'This font') : 'This data');

/** `unseen`: the person allowed the looser rules, and Cairvio still finds some that aren't accepted. */
export function reachQuestion(r: Reach | undefined, heeded: string[], unseen = false): Extract<Question, { kind: 'reach' }> | null {
  const ask = r && asksOf(r, (k) => ['', ' out', ' look'].some((how) => heeded.includes(`${k}${how}`)))[0];
  if (!ask) return null;
  const q = { kind: 'reach' as const, id: `r${keysOf(ask).join(' ')} ${unseen ? 'unseen' : ''}`, ask };
  if (ask.what === 'host') return { ...q, title: 'This now talks to a new service. Allow it?', choices: [{ key: 'out', label: 'Take it out' }, { key: 'yes', label: 'Allow it', main: true }] };
  if (ask.what === 'data') return { ...q, ...(ask.no ? { title: `${thisData(ask.files)} may not be used in your app`, choices: [{ key: 'own', label: 'I made it myself' }, { key: 'look', label: 'Look it up again' }, { key: 'out', label: 'Take it out', main: true }] }
    : { title: `Nobody checked if you may use ${thisData(ask.files).toLowerCase()}`, choices: [{ key: 'out', label: 'Take it out' }, { key: 'own', label: 'I made it myself' }, { key: 'look', label: 'Look it up for me', main: true }] }) };
  if (unseen) return { ...q, title: 'That didn’t work: some rules are still not accepted', choices: [{ key: 'out', label: 'Put it back' }, { key: 'type', label: 'Try again', main: true }] };
  return { ...q, title: ask.rules.length === 1 ? 'This makes a rule looser' : `This makes ${ask.rules.length} rules looser`, choices: [{ key: 'type', label: 'Allow it' }, { key: 'out', label: 'Put it back', main: true }] };
}

/** What the person's button says to the agent. Names out of the code stand between quotes. Empty when nothing has to be done. */
export function reachWords(ask: ReachAsk, key: string): string {
  const q = JSON.stringify;
  if (ask.what === 'host') {
    if (key === 'out') return `Take the connection to ${q(ask.host)} out again. Say first in one sentence what we lose without it.`;
    return ask.unlisted ? `The app may connect to ${q(ask.host)}. Add exactly that one to security.egress in cairvio.json, and nothing else.` : '';
  }
  if (ask.what === 'data') {
    const some = ask.files.slice(0, 20).map((f) => q(f)).join(', '), rest = ask.files.length > 20 ? ` and ${ask.files.length - 20} more new ones` : '';
    const at = ask.away ? `the ${ask.files[0]!} that the code reads and git doesn't hold` : `the data ${some}${rest}${ask.folder ? ` in ${q(ask.folder)}` : ''}`;
    if (key === 'out') return `Take ${at} out again. Say first in one sentence what we lose without it.`;
    if (key === 'own') return `I made ${at} myself. Write that down in licences in cairvio.json.`;
    return `Look up whether we may use ${at}. Read its terms on the page of whoever made it, write what you found with that page in licences in cairvio.json, and tell me in one sentence. When you can't find it, leave it unchecked.`;
  }
  return key === 'type' ? 'I accepted the looser rules. Take .cairvio/loosened-ok.json along with this change, and run the checks again.' : 'Put the rules you made looser back to how they were, and solve it in the code.';
}

/** One line for the verdict. Nothing when the change reaches nothing new, so the row of lights stays short. */
export function reachLine(r: Reach | undefined, heeded: string[]): VerdictLine[] {
  if (!r) return [];
  const left = asksOf(r, (k) => heeded.includes(k)), first = left[0];
  if (first) {
    const said = (how: 'out' | 'look') => answeredKeys(first, how).every((k) => heeded.includes(k));
    const say = first.what === 'host' ? `It talks to ${first.host}` : first.what === 'rules' ? 'It makes a rule looser' : first.no ? 'It uses data it may not use' : 'It uses data nobody checked';
    return [{ id: 'reach', tone: 'look', say, more: left.length > 1 ? `and ${left.length - 1} more` : said('out') ? 'You said no to this' : said('look') ? 'Its licence isn’t checked yet' : 'You didn’t say yes yet' }];
  }
  if (r.left === 'in') return [{ id: 'reach', tone: 'look', say: 'Your debug menu is still in what people get', more: 'It was found in the release build' }];
  if (r.unread) return [{ id: 'reach', tone: 'note', say: r.unread === 'all' ? 'Nobody could look what it reaches this time' : 'Nobody could look if it makes a rule looser' }];
  if (r.left) return [{ id: 'reach', tone: 'note', say: 'Nobody looked yet if your debug menu stays out of the release', more: 'There is no release build of this code here' }];
  return r.hosts.length || r.data.length || r.rules.length ? [{ id: 'reach', tone: 'good', say: 'What it reaches is what you allowed', ...(r.hosts.length ? { more: r.hosts.map((h) => h.host).slice(0, 3).join(', ') } : {}) }] : [];
}
