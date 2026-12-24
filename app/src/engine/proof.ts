import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PICTURES, proofFiles } from '../../../payload/workflow/tools/lib/proof.mjs';
import { secretsIn } from '../../../payload/workflow/tools/lib/secrets.mjs';
import type { Changes, Check, Example, PromiseRow, SessionView, Shown, TryTest, VerdictLine } from '../shared/types';
import { judged } from './behave';
import { git } from './changes';
import { guardWords } from './guards';
import { saveFile } from './save';

/** What stands on the proof page of a change. Everything in it was found by Cairvio; what nobody could check says so. */
export interface Proof {
  title: string;
  changes: Pick<Changes, 'topic' | 'tree' | 'code' | 'tests'>[];
  promises: PromiseRow[];
  examples: Example[];
  checks: Check[];
  /** Those checks ran before the last edit. */
  stale?: boolean;
  lines: VerdictLine[];
  tests: TryTest[];
}

/** The proof of work that is handed over. Null while the agent works, or while its promises, examples or films are being made. What is still being measured says so. */
export function proofOf(v: SessionView): Proof | null {
  // whether the tests notice broken code comes later, and a quick yes doesn't wait for it
  const lines = v.verdict?.lines.filter((l) => !(l.id === 'guards' && l.tone === 'busy')) ?? [];
  if (!v.verdict || (v.verdict.state === 'busy' && (lines.length === v.verdict.lines.length || lines.some((l) => l.tone === 'busy'))) || !v.changes?.length || v.promised?.now || v.replayed === 'busy' || v.trying?.now) return null;
  const checks = v.items.findLast((it) => it.kind === 'checks');
  return {
    title: v.title, changes: v.changes.map(({ topic, tree, code, tests }) => ({ topic, tree, ...(code === undefined ? {} : { code }), ...(tests === undefined ? {} : { tests }) })),
    promises: v.promised?.rows ?? [], examples: v.replayed?.list ?? [], checks: checks?.kind === 'checks' ? checks.checks : [],
    stale: v.verdict.stale === true, lines, tests: v.trying?.tests ?? [],
  };
}

/** A place on a computer. A space counts when the path goes on after it, as in C:/Users/Jan Smit/app. */
const PATHS = /(?:\b[A-Za-z]:[\\/]|\\\\(?=\w)|(?<![\w.:/-])\/(?:home|Users|root|tmp|var|srv|mnt|opt|private|media|Volumes|workspace)\/)(?:[^\s"'<>|)]| (?=[^\s\\/"'<>|)]*[\\/]))*/g;
/** A line that says it holds no key, or that is too long to read at once, is read all the same. */
const holdsKey = (line: string) => secretsIn(new Map([['text', (line.replace(/not a secret/gi, '').match(/[\s\S]{1,1900}/g) ?? [])]])).length > 0;
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Words of the project and of agents, safe to stand on a page that others may read: no code, no keys, no places on this computer. */
function safe(text: string): string {
  const home = homedir();
  const said = text.split('\n').map((l) => (holdsKey(l) ? '(left out: this looks like a key)' : l)).join('\n');
  return (home.length > 3 ? said.replaceAll(home, '~') : said).replace(PATHS, '(a place on this computer)').replace(MAIL, '(an address)')
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const STAGE: Record<PromiseRow['stage'], [tone: string, say: string]> = {
  proven: ['good', 'Proven'], built: ['open', 'Built, not proven'], look: ['look', 'Needs a look'], settled: ['open', 'Decided by the owner'], planned: ['open', 'Planned'],
};
const TONE: Record<VerdictLine['tone'], string> = { good: 'good', look: 'look', note: 'open', busy: 'open' };
const CHECK: Record<Check['state'], [tone: string, say: string]> = { ok: ['good', 'Passed'], failed: ['look', 'Failed'], advice: ['open', 'Advice'], off: ['open', 'Off'] };
const RUN = { good: ['good', 'It worked'], bad: ['look', 'It went wrong'], stuck: ['open', 'Couldn’t be tried'] } as const;
const RAN = { agreed: ['good', 'As agreed'], same: ['good', 'The same as before'], else: ['look', 'Not what was agreed'], also: ['look', 'Changed, and nobody asked for it'], changed: ['look', 'Changed, and the owner hasn’t judged it yet'], new: ['open', 'New, with nothing to compare it with'], unknown: ['open', 'Couldn’t be checked'] } as const;

const mark = ([tone, say]: readonly [string, string]) => `<b class="${tone}">${say}</b>`;
const shown = (p: Shown) => (p.by === 'code' ? `Read in the code: ${safe(p.where)}` : p.by === 'test' ? `Test: “${safe(p.name)}”${p.guard ? `. ${safe(guardWords(p))}` : ''}` : p.by === 'film' ? `Tried in the app: ${safe(p.of.name)}` : `Ran it: ${safe(p.input)} gives ${safe(p.after)}`);
const part = (name: string, body: string) => (body ? `<section><h2>${name}</h2>${body}</section>` : '');

function ranRow({ input, ran, choice }: Example): string {
  const kept = judged(ran) && choice === 'keep';
  return `<tr><td>${safe(input)}</td><td>${ran?.before ? safe(ran.before.say) : ''}</td><td>${ran?.after ? safe(ran.after.say) : ''}</td><td>${mark(kept ? ['open', 'Changed, and the owner keeps it'] : RAN[ran?.is ?? 'unknown'])}${ran?.why ? `<small>${safe(ran.why)}</small>` : ''}</td></tr>`;
}

function film(t: TryTest, pictures: string[]): string {
  if (!t.run) return `<article><h3>${safe(t.name)}</h3><p>${mark(['open', 'Not tried yet'])}</p></article>`;
  const { run } = t;
  const steps = t.steps.map((s, i) => {
    const at = i < run.steps ? pictures[i] : undefined;
    const picture = at && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(at) ? `<img alt="" src="${at}">` : '';
    return `<li><span${i < run.steps ? '' : ' class="dim"'}>${safe(s.say)}</span>${picture && `${PICTURES[0]}${picture}${PICTURES[1]}`}</li>`;
  });
  return `<article><h3>${safe(t.name)}</h3><p>${mark(RUN[run.state])}${run.why ? ` ${safe(run.why)}` : ''}</p><ol>${steps.join('')}</ol></article>`;
}

const STYLE = `:root{color-scheme:light dark;--line:#8884;--soft:#777;--good:#1a7f45;--look:#a85b00}@media(prefers-color-scheme:dark){:root{--soft:#9a9a9a;--good:#5fce8c;--look:#f0a94a}}
body{font:16px/1.5 system-ui,sans-serif;max-width:860px;margin:0 auto;padding:32px 20px}h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:36px 0 8px}h3{font-size:16px;margin:20px 0 4px}p{margin:4px 0}
ul,ol{padding:0;margin:0;list-style:none}section li{border-top:1px solid var(--line);padding:10px 0}small{display:block;color:var(--soft)}.dim,b.open{color:var(--soft)}b.good{color:var(--good)}b.look{color:var(--look)}b{font-weight:600}
table{width:100%;border-collapse:collapse}td,th{text-align:left;vertical-align:top;border-top:1px solid var(--line);padding:8px 10px 8px 0}img{display:block;max-width:100%;margin:8px 0;border:1px solid var(--line);border-radius:8px}.old{border:1px solid var(--look);border-radius:8px;padding:10px 14px;margin:0 0 20px}`;

const OLD = '<!--older-->';
/** The whole page in one file, without scripts, and with nothing that comes from elsewhere. `films`: the pictures of each test. */
export function proofPage(p: Proof, films: string[][], made: Date): string {
  const own = p.promises.filter((r) => !r.extra), proven = own.filter((r) => r.stage === 'proven').length;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>Proof: ${safe(p.title)}</title><style>${STYLE}</style></head><body>
${OLD}<h1>${safe(p.title)}</h1>
<p>${own.length ? `${proven} of ${own.length} promises proven` : 'Nobody wrote down what this change promises'}</p>
<p class="dim">Made by Cairvio on ${made.toISOString().slice(0, 16).replace('T', ' ')} UTC, about ${p.changes.map((c) => `code ${safe(c.tree.slice(0, 12))} (${safe(c.topic)})`).join(', ')}</p>
${part('What it promises', p.promises.length ? `<ul>${p.promises.map((r) => `<li>${mark(STAGE[r.stage])} ${safe(r.say)}${r.says ? `<small>${safe(r.says)}</small>` : ''}${r.proof.map((x) => `<small>${shown(x)}</small>`).join('')}</li>`).join('')}</ul>` : '')}
${part('Before and after', p.examples.length ? `<table><tr><th>With</th><th>Before</th><th>Now</th><th></th></tr>${p.examples.map(ranRow).join('')}</table>` : '')}
${part('Tried in the app', p.tests.map((t, i) => film(t, films[i] ?? [])).join(''))}
${part('What Cairvio found', p.lines.length ? `<ul>${p.lines.map((l) => `<li><b class="${TONE[l.tone]}">${safe(l.say)}</b>${l.more ? `<small>${safe(l.more)}</small>` : ''}</li>`).join('')}</ul>` : '')}
${part('Checks', p.checks.length ? `<ul>${p.checks.map((c) => `<li>${mark(c.state === 'ok' && p.stale ? ['open', 'Passed on older code'] : CHECK[c.state])} ${safe(c.label)}</li>`).join('')}</ul>` : '')}
</body></html>
`;
}

const MOST = 60;
const commonOf = async (project: string) => (await git(project, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim();
const TOPIC = /^[\w][\w.-]*$/;

/** Keeps the page beside git's own files: never committed, and still there when the session's folder is gone. */
export async function keepProof(project: string, p: Proof, films: string[][], made = new Date()): Promise<void> {
  const common = await commonOf(project), page = proofPage(p, films, made), of = createHash('sha256').update(JSON.stringify(p)).digest('hex');
  for (const { topic, tree, code, tests } of p.changes) {
    if (!TOPIC.test(topic)) continue;
    const to = proofFiles(common, topic);
    // the same proof again, after a new start: the page that is there can still have pictures that are gone by now
    if ((await stat(to.page).catch(() => null)) && (await readFile(to.about, 'utf8').then((t) => (JSON.parse(t) as { of?: string }).of, () => null)) === of) continue;
    await mkdir(to.folder, { recursive: true });
    // the page first: what says which code it is about never stands beside an older page
    await rm(to.about, { force: true });
    for (const [file, text] of [[to.page, page], [to.about, JSON.stringify({ topic, tree, code: code ?? null, tests: tests ?? null, made: made.toISOString(), of })]] as const) {
      saveFile(file, text);
    }
  }
  const { folder } = proofFiles(common, 'x');
  const pages = await Promise.all((await readdir(folder)).filter((f) => f.endsWith('.html')).map(async (f) => ({ f, at: (await stat(join(folder, f))).mtimeMs })));
  for (const { f } of pages.sort((a, b) => b.at - a.at).slice(MOST)) await Promise.all([rm(join(folder, f), { force: true }), rm(join(folder, f.replace(/html$/, 'json')), { force: true })]);
}

/** The page of a change, to open. One about older code is a copy that says so on top. Null when there is none. */
export async function proofFor(project: string, { topic, code, tests }: Pick<Changes, 'topic' | 'code' | 'tests'>): Promise<string | null> {
  if (!TOPIC.test(topic)) return null;
  const { folder, page, about } = proofFiles(await commonOf(project), topic);
  const [text, known] = await Promise.all([readFile(page, 'utf8').catch(() => null), readFile(about, 'utf8').then((s) => JSON.parse(s) as { code: string | null; tests: string | null }, () => null)]);
  if (text === null) return null;
  if (known?.code === (code ?? null) && known.tests === (tests ?? null)) return page;
  const copy = join(folder, 'older', `${topic}.html`);
  await mkdir(join(folder, 'older'), { recursive: true });
  await writeFile(copy, text.replace(OLD, '<p class="old">The code changed after this page was made, so it is about older code.</p>'));
  return copy;
}
