import { lstatSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, posix } from 'node:path';

// Which files the Android part of an Expo app is made from. The settings of the app can be a program, and that can bring in others, so this
// follows what they name. It never runs them. Null: it can't be sure, and then every file counts: slower is better than an app without a change.

const CODE = /\.[cm]?[jt]sx?$/, ENDS = ['.js', '.cjs', '.mjs', '.ts', '.cts', '.mts', '.tsx', '.jsx', '.json'];
/** It can read files that it doesn't name. */
const LOOSE = /\b(?:fs|child_process|glob|fast-glob|readFile\w{0,20}|readdir\w{0,20}|__dirname|__filename|import\.meta|createRequire)\b|\brequire\s*\(\s*[^'"\s]|\bimport\s*\(\s*[^'"\s]|\brequire\.resolve\b/;

export function configReads(root: string, part: string, files: string[]): string[] | null {
  const app = part.replaceAll('\\', '/'), has = new Set(files), counts = new Set<string>(), todo: string[] = [];
  const add = (found: string[]) => { for (const f of found) if (!counts.has(f)) { counts.add(f); if (CODE.test(f) || f.endsWith('.json')) todo.push(f); } };
  /** What a name leads to, seen from a folder: a file, with its end left out or not, or all of a folder. */
  const find = (name: string, from: string): string[] => {
    const at = posix.normalize(posix.join(from || '.', name)).replace(/\/$/, '');
    if (at.startsWith('..') || at === '.') return [];
    const one = [at, ...ENDS.map((e) => at + e)].find((f) => has.has(f));
    return one ? [one] : files.filter((f) => f.startsWith(`${at}/`));
  };
  /** A package of the project itself stands in node_modules as a link, and its files can change like any other. */
  const packed = (name: string): 'there' | 'link' | null => {
    const id = /^(?:@[\w.-]+\/)?[\w.-]+/.exec(name)?.[0];
    if (id) for (let at = app; ; at = posix.dirname(at)) {
      try { return lstatSync(join(root, at, 'node_modules', id)).isSymbolicLink() ? 'link' : 'there'; } catch { /* higher up */ }
      if (!at || at === '.') break;
    }
    return null;
  };
  const config = files.filter((f) => posix.dirname(f) === (app || '.') && /^app(?:\.config)?\.(?:json|[cm]?[jt]s)$/.test(posix.basename(f)));
  add(config);
  for (let f = todo.pop(); f !== undefined; f = todo.pop()) {
    const text = readFileSync(join(root, f), 'utf8'), from = posix.dirname(f), main = config.includes(f);
    if (!CODE.test(f)) {
      const strings: string[] = [], walk = (v: unknown) => { if (typeof v === 'string') strings.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
      try { walk(JSON.parse(text)); } catch { if (main) return null; }
      for (const s of strings) {
        if (s.length > 500) continue;
        const found = [...find(s, from), ...find(s, app)];
        if (found.length) add(found); else if (main && (/^\.\.?\//.test(s) || packed(s) === 'link')) return null;
      }
      continue;
    }
    if (text.length > 1_000_000 || LOOSE.test(text) || /\/[^\n`/]{0,200}\$\{|\$\{[^}\n]{0,200}\}[^\n`/]{0,200}\//.test(text)) return null;
    for (const [, , name] of text.matchAll(/\b(?:from|import|require)\s*\(?\s*(['"])([^'"\n]{1,500})\1/g)) {
      const found = name!.startsWith('.') ? find(name!, from) : [];
      if (found.length) { add(found); continue; }
      if (name!.startsWith('.')) return null;
      if (name!.startsWith('node:') || builtinModules.includes(name!)) continue;
      const pack = packed(name!);
      if (pack === 'there') continue;
      const own = pack ? [] : find(name!, app);
      if (!own.length) return null;
      add(own);
    }
    for (const [word] of text.matchAll(/[\w@.$~\-/]{2,500}/g)) {
      if (!/[./]/.test(word)) continue;
      const found = [...find(word, from), ...find(word, app)];
      if (found.length) add(found); else if (/^\.\.?\//.test(word)) return null;
    }
  }
  return [...counts];
}
