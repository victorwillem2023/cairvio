import type { Advised, Changes, Effect, Grow, Proof } from '../shared/types';
import { matchesAny } from '../../../payload/workflow/tools/lib/glob.mjs';
import { affectedTests, buildGraph, projectAliases } from '../../../payload/workflow/tools/lib/graph.mjs';
import { isUsualTest } from '../../../payload/workflow/tools/lib/jsproject.mjs';
import { addedRanges, lookAlikes, reuseFindings, withoutOwnHome } from '../../../payload/workflow/tools/lib/likeness.mjs';
import { byKind, limitOf, measureOf, oversize } from '../../../payload/workflow/tools/lib/size.mjs';
import { git, mainOf, nameOf, namesIn, type Names } from './changes';
import { effectOf, filesAt, isApp } from './shape';

/**
 * Whether a change leaves the code ready to grow: nothing in it is written a second time, and no file outgrew its size. Read from
 * git with Cairvio's own measures, so it is as sure as the gate and takes no time of the plan.
 */

const SETTINGS = ['cairvio.json', '.cairvio/baseline.json', 'package.json'];
const parse = (text: string | undefined): Record<string, unknown> => { try { const v: unknown = JSON.parse(text ?? '{}'); return typeof v === 'object' && v ? v as Record<string, unknown> : {}; } catch { return {}; } };

/** What Cairvio takes when a project says nothing about it. */
const SIZE = { maxLines: 400, allowance: 5 };
interface Size { maxLines: number; maxWorkLines?: number; include?: string[]; allowance: number }

/** The files over the most a file may hold, counted the way the project's baseline counts. */
function tooBig(files: Map<string, string>): { sizes: Record<string, number>; most: number; room: number } {
  const size = { ...SIZE, ...(parse(files.get('cairvio.json')).size as Partial<Size> | undefined) } as Size;
  const count = measureOf(parse(files.get('.cairvio/baseline.json')) as { sizeMeasure?: string; sizes?: Record<string, number> });
  const most = limitOf(size, count);
  const code = new Map([...files].filter(([f]) => isApp(f) && (!size.include || matchesAny(f, size.include))));
  return { sizes: oversize(code, most, byKind(count, isApp)), most, room: size.allowance };
}

const packages = (files: Map<string, string>) => Object.keys((parse(files.get('package.json')).dependencies ?? {}) as Record<string, string>);

/** Numbers without a name on either side can be the same by chance, so only a rule somebody named counts. */
const named = (x: { fresh: { name?: string }; home: { name?: string } }) => x.fresh.name ?? x.home.name;

export async function growOf(project: string, c: Pick<Changes, 'base' | 'tree'>, names: Names): Promise<Grow> {
  const want = (f: string) => isApp(f) || SETTINGS.includes(f);
  const [was, now, patch] = await Promise.all([filesAt(project, `${c.base}^{tree}`, want), filesAt(project, c.tree, want), git(project, ['diff', '-U0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', c.base, c.tree])]);
  const code = new Map([...now].filter(([f]) => isApp(f)));
  const read = (f: string) => code.get(f) ?? null;
  const again = reuseFindings(code, addedRanges(patch), { keep: (x) => named(x) && withoutOwnHome([x], read).length }).map(({ what, fresh, home }) => ({
    kind: / looks like /.test(what) ? 'code' as const : 'rule' as const, name: (fresh.name ?? home.name)!, like: (home.name ?? fresh.name)!, where: [nameOf(fresh.file, names), nameOf(home.file, names)], at: [fresh, home].map((x) => `${x.file}:${x.line}`),
  }));
  const [before, after] = [tooBig(was), tooBig(now)];
  const big = Object.entries(after.sizes).flatMap(([file, lines]) => {
    const old = before.sizes[file];
    return lines > (old === undefined ? 0 : old + after.room) ? [{ file: nameOf(file, names), at: file, lines, most: after.most, ...(old === undefined ? {} : { was: old }) }] : [];
  });
  const had = new Set(packages(was));
  return { again, big, packages: packages(now).filter((p) => !had.has(p)) };
}

/** Runs one command of Cairvio in a folder and gives what it printed, also when it ended with a fault. */
export type Asked = (folder: string, args: string[], seconds: number) => Promise<string>;

const TIMED = ['page weight', 'speed'] as const;
/** What `cairvio verify --plan --json` says about the proof of a change. Null when it said nothing that can be read. */
export function readPlan(output: string): Proof | null {
  const plan = parse(output.slice(output.indexOf('{'))) as { phase?: string; required?: { id?: string }[]; reusable?: { mode?: string }; questions?: string[] };
  if (!Array.isArray(plan.required) || !plan.reusable) return null;
  const due = plan.required.map((r) => r.id);
  return {
    // it asks this only about code with rules in it, never about a page's looks or a text
    untested: plan.reusable.mode === 'none' && (plan.questions ?? []).some((q) => q.startsWith('No existing test reaches these code files')),
    early: plan.phase === 'prototype', timed: TIMED.filter((t) => due.includes(`check:${t}`)),
  };
}

/** A test, or something only tests use. */
const ofTests = (f: string) => isUsualTest(f) || /(?:^|\/)(?:tests?|__tests__|__mocks__|e2e)\/|\.(?:test|spec)\.\w+$|(?:^|\/)test[-_.]?(?:utils?|helpers?|setup)\b[^/]*$/i.test(f);
const SCRIPT = /\.[cm]?[jt]sx?$/;
/** Cairvio's plan knows only the tests in the place the settings name. A project can keep them beside the code or under another ending. */
export async function reached(project: string, c: Pick<Changes, 'tree' | 'areas'>): Promise<boolean> {
  const all = await filesAt(project, c.tree, (f) => (SCRIPT.test(f) && !/(?:^|\/)node_modules\//.test(f)) || /(?:^|\/)tsconfig[^/]*\.json$/.test(f) || f === 'cairvio.json');
  const graph = buildGraph(new Map([...all].filter(([f]) => SCRIPT.test(f))), [], { aliases: projectAliases(parse(all.get('cairvio.json')).apps as { root?: string }[] | undefined, (f) => all.get(f) ?? null) });
  // a test that changed runs itself, and says nothing about the code
  const changed = c.areas.flatMap((a) => a.files.map((f) => f.path)).filter((f) => (SCRIPT.test(f) || isApp(f)) && !ofTests(f));
  return !changed.length || affectedTests(graph, changed.filter((f) => graph.files.has(f)), { isTest: isUsualTest }).tests.length > 0;
}

/** Everything that is measured on a change before the person looks at it. Null when it touched no code of the app. */
export async function weighed(project: string, c: Changes, folder: string | null, ask: Asked): Promise<Effect | null> {
  const effect = await effectOf(project, c);
  if (!effect) return null;
  const [grow, proof] = await Promise.all([
    namesIn(project).then((names) => growOf(project, c, names)).catch(() => null),
    folder ? ask(folder, ['verify', '--plan', '--json'], 20).then(readPlan, () => null) : null,
  ]);
  if (proof?.untested && await reached(project, c).catch(() => false)) proof.untested = false;
  return { ...effect, ...(grow ? { grow } : {}), ...(proof ? { proof } : {}) };
}

const TWIN = { minLines: 12, min: 0.8, max: 1 };
/** The two functions on main that are most alike: one job with two homes, which drift apart each time one of them changes. */
export async function twinOf(project: string): Promise<Advised[]> {
  const [names, files] = await Promise.all([namesIn(project), mainOf(project).then((m) => filesAt(project, `${m}^{tree}`, isApp))]);
  return lookAlikes(files, TWIN).filter(({ a, b }) => withoutOwnHome([{ fresh: a }, { fresh: b }], (f) => files.get(f) ?? null).length === 2).map(({ a, b, alike }): Advised => ({
    id: `twin ${a.file}:${a.name} ${b.file}:${b.name}`, do: 'one-home', kind: 'twin', weight: Math.round(alike * 100), title: 'Two pieces of your code do the same job',
    facts: [`${Math.round(alike * 100)}% alike`, nameOf(a.file, names), ...(b.file === a.file ? [] : [nameOf(b.file, names)])],
    why: 'Change one, and the other stays behind. Making them one shows you a plan first.',
    spots: [`${a.file}:${a.line} ${a.name}`, `${b.file}:${b.line} ${b.name}`],
  }));
}
