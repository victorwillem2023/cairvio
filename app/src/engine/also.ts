import type { Also, Changes } from '../shared/types';
import { git, type Names } from './changes';

const read = (project: string, tree: string, path: string) => git(project, ['show', `${tree}:${path}`]).catch(() => '');
const VERSION = /^\s*"?version"?\s*[:=]\s*"([^"]+)"/m;
const OWN = /(?:^|\/)(?:package\.json|Cargo\.toml|pyproject\.toml)$/;
const DECISION = /^docs\/(?:.*\/)?(?:decisions|adr)\/(?!README)[^/]+\.md$/i;
const NAMES = /^(?:\.cairvio|workflow)\/names\.json$/;

const named = (n: Names, at = ''): [string, string][] => Object.entries(n).flatMap(([k, v]): [string, string][] => (typeof v === 'string' ? [[k === 'name' ? at : at ? `${at}/${k}` : k, v]] : v && typeof v === 'object' ? named(v, at ? `${at}/${k}` : k) : []));
const namesOf = (text: string) => { try { return new Map(named(JSON.parse(text) as Names)); } catch { return new Map<string, string>(); } };

/** The repos this one asks for with a version, like github:me/engine#v1.2.0. */
const needs = (text: string) => new Map([...text.matchAll(/"([^"\n]+)"\s*:\s*"[^"\n]*#(v?\d[^"\n]*)"/g)].map((m) => [m[1]!, m[2]!]));

const plain = (line: string) => line.replace(/\s*\(`[^`]*`\)/g, '').replace(/^[#>*\-\s]+|[*_`]|\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
const titleOf = (text: string, path: string) => plain(/^#\s+(.+)$/m.exec(text)?.[1] ?? path.split('/').at(-1)!.replace(/\.md$/, ''));
const firstWords = (text: string) => (text.replace(/^\uFEFF?\s*#.*$/m, '').split(/\r?\n\s*\r?\n/).map((p) => plain(p.replace(/\s+/g, ' '))).find((p) => p.length > 12 && !p.startsWith('|')) ?? '').slice(0, 280);

/** The first sentence a page lost and the first one it gained. */
function turned(patch: string): { before?: string; after?: string } {
  const line = (mark: string) => plain(patch.split('\n').filter((l) => l.startsWith(mark) && !l.startsWith(mark.repeat(3))).map((l) => l.slice(1)).find((l) => plain(l).length > 12 && !/^\s*[|`<]/.test(l)) ?? '').slice(0, 240);
  const [before, after] = [line('-'), line('+')];
  return { ...(before ? { before } : {}), ...(after ? { after } : {}) };
}

/** What a change also moved around the code: names, versions, decisions and pages. Read from git, like the change itself. */
export async function alsoIn(project: string, c: Changes): Promise<Also[]> {
  const files = c.areas.flatMap((a) => a.files).filter((f) => f.kind !== 'gone');
  const both = (path: string) => Promise.all([read(project, c.base, path), read(project, c.tree, path)]);
  const found = await Promise.all(files.map(async (f): Promise<Also[]> => {
    if (NAMES.test(f.path)) {
      const [was, now] = (await both(f.path)).map(namesOf) as [Map<string, string>, Map<string, string>];
      const fresh = [...now].filter(([path, name]) => was.get(path) !== name).map(([path, name]) => { const old = was.get(path); return { path, name, ...(old ? { was: old } : {}) }; });
      return fresh.length ? [{ kind: 'words', words: fresh }] : [];
    }
    if (OWN.test(f.path)) {
      const [was, now] = await both(f.path);
      const [before, after] = [VERSION.exec(was)?.[1], VERSION.exec(now)?.[1]];
      const asked = needs(was);
      const engines = [...needs(now)].filter(([name, v]) => asked.has(name) && asked.get(name) !== v).map(([name, v]): Also => ({ kind: 'version', name, before: asked.get(name)!, after: v, past: [] }));
      if (!after || before === after) return engines;
      const log = await git(project, ['log', '-12', '--format=%x01%cs', '-p', '--no-color', '-G"?version"?[[:space:]]*[:=]', c.base, '--', f.path]).catch(() => '');
      const past = log.split('\x01').flatMap((p) => { const v = /^\+\s*"?version"?\s*[:=]\s*"([^"]+)"/m.exec(p)?.[1]; return v ? [{ version: v, on: p.slice(0, 10) }] : []; });
      return [{ kind: 'version', name: /^\s*"?name"?\s*[:=]\s*"([^"]+)"/m.exec(now)?.[1] ?? 'This app', ...(before ? { before } : {}), after, past: past.slice(0, 3).reverse() }, ...engines];
    }
    if (!/^docs\/.+\.md$/i.test(f.path)) return [];
    const text = await read(project, c.tree, f.path);
    if (DECISION.test(f.path)) return f.kind === 'new' ? [{ kind: 'decision', path: f.path, title: titleOf(text, f.path), text: firstWords(text) }] : [];
    const patch = await git(project, ['diff', '--no-ext-diff', '--no-color', c.base, c.tree, '--', `:(top,literal)${f.path}`]).catch(() => '');
    return [{ kind: 'page', path: f.path, title: titleOf(text, f.path), fresh: f.kind === 'new', ...(f.kind === 'new' ? { after: firstWords(text) } : turned(patch)) }];
  }));
  const order = ['words', 'version', 'decision', 'page'];
  return found.flat().sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).slice(0, 12);
}
