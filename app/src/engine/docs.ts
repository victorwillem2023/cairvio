import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Doc, Point } from '../shared/types';
import { findStaleRefs } from '../../../payload/workflow/tools/lib/docrefs.mjs';
import { git, nameOf, namesIn, words } from './changes';

/** Records of a choice, a plan or a request: they say what was true then, so the code moving on doesn't make them wrong. */
const RECORD = /^docs\/(?:.*\/)?(?:decisions|requests|design|plans|proposals|media)\/|^CHANGELOG\.md$/;
const GROUPS: Record<string, string> = {
  '': 'The project', guide: 'For people who use it', anatomy: 'How it works, step by step', code: 'The code', architecture: 'Architecture', decisions: 'Why it is built this way',
  design: 'Designs', requests: 'What people ask', company: 'The company', flow: 'The app map', sources: 'Sources', plans: 'Plans',
};
const MADE = /^docs\/MAP\.md$/;

export const isDoc = (path: string) => /^(?:docs\/.+|README|CONTRIBUTING|SECURITY|CHANGELOG)\.md$/.test(path);

const titleIn = (text: string, path: string) =>
  /^#\s+(.+?)\s*#*$/m.exec(text)?.[1]?.replace(/[*_`]|\[([^\]]+)\]\([^)]*\)/g, '$1') ?? words(basename(path));

/** The code files a page names in backticks: a whole path, or the end of one that only one file has. */
export function namedIn(text: string, ends: Map<string, string | null>): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/`([^`\s]+)`/g)) {
    const path = ends.get(m[1]!.replace(/(?::\d+(?:-\d+)?|#.*)$/, ''));
    if (path && !path.endsWith('.md')) out.add(path);
  }
  return [...out];
}

/** Every way to name a tracked file, with null where two files share it. */
export function endsOf(files: string[]): Map<string, string | null> {
  const ends = new Map<string, string | null>();
  const all = new Set(files);
  for (const f of files) {
    const parts = f.split('/');
    for (let i = 0; i < parts.length; i++) {
      const end = parts.slice(i).join('/');
      // a file at the top is named by its whole path, whatever else ends that way
      if (i === 0 || !ends.has(end)) ends.set(end, f); else if (!all.has(end)) ends.set(end, null);
    }
  }
  return ends;
}

/** The pages of a project, and for each one what moved on in the code since the page was last written. Read from git, so it is never a guess. */
export async function listDocs(project: string): Promise<Doc[]> {
  const [tracked, log, names, scripts] = await Promise.all([
    git(project, ['ls-files', '-z']).then((s) => s.split('\0').filter(Boolean)),
    git(project, ['log', '--format=%x01%ct', '--name-only', '--no-renames', '-z']),
    namesIn(project),
    readFile(join(project, 'package.json'), 'utf8').then((s) => Object.keys((JSON.parse(s) as { scripts?: object }).scripts ?? {})).catch(() => null),
  ]);
  /** Where each file was last changed: 0 is the newest commit. */
  const age = new Map<string, number>();
  const times: number[] = [];
  for (const commit of log.split('\x01').slice(1)) {
    const [time, ...files] = commit.split(/[\0\n]+/);
    for (const f of files) if (f && !age.has(f)) age.set(f, times.length);
    times.push(Number(time) * 1000);
  }
  const ends = endsOf(tracked);
  const pages = await Promise.all(tracked.filter(isDoc).map(async (path) => ({ path, text: await readFile(join(project, path), 'utf8').catch(() => '') })));
  const gone = new Map<string, string[]>();
  for (const s of findStaleRefs(new Map(pages.map((p) => [p.path, p.text])), (p) => existsSync(join(project, p)), scripts ?? [], { tracked })) {
    if (s.ref.startsWith('npm run') && !scripts) continue;
    const refs = gone.get(s.doc) ?? [];
    if (!refs.includes(s.ref)) gone.set(s.doc, [...refs, s.ref]);
  }
  return pages.filter((p) => p.text).map(({ path, text }) => {
    const folder = /^docs\/([^/]+)\//.exec(path)?.[1] ?? '';
    const own = age.get(path);
    const kind = RECORD.test(path) ? 'record' : MADE.test(path) || /^(?:<!--\s*generated|made by\b.*\bdo not edit)/im.test(text.slice(0, 400)) ? 'made' : 'page';
    const named = kind === 'page' ? namedIn(text, ends) : [];
    return {
      path, title: titleIn(text, path), group: GROUPS[folder] ?? words(folder), kind, named: named.length,
      moved: named.filter((f) => own !== undefined && (age.get(f) ?? Infinity) < own).map((f) => ({ path: f, name: nameOf(f, names) })),
      gone: kind === 'page' ? gone.get(path) ?? [] : [],
      ...(own !== undefined ? { written: times[own]! } : {}),
    };
  });
}

/** The code an earlier comparison pointed at was committed again after it, so its answer may be old. */
export async function movedSince(project: string, points: Point[], at: number): Promise<boolean> {
  const files = [...new Set(points.map((p) => (p.where ?? '').replace(/:\d.*$/, '').replaceAll('\\', '/')))].filter((f) => f && !/^(?:\/|\.\.|[a-z]:)/i.test(f));
  if (!files.length) return false;
  return Boolean((await git(project, ['log', '-1', '--format=%h', `--since=${new Date(at).toISOString()}`, '--', ...files.map((f) => `:(top,literal)${f}`)]).catch(() => '')).trim());
}

export async function readDoc(project: string, path: string): Promise<string> {
  if (!isDoc(path) || path.split(/[\\/]/).includes('..')) throw Error('This is not a page of the docs.');
  if (!(await git(project, ['ls-files', '--', `:(top,literal)${path}`])).trim()) throw Error('This page is not in the project.');
  return readFile(join(project, path), 'utf8');
}
