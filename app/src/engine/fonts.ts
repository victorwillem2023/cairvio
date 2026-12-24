import { existsSync, realpathSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, sep } from 'node:path';
import { git } from './changes';

/** The letters an app brings itself. `css` names each file as f/<place in files>, the way a drawing asks for it. */
export interface Fonts { families: string[]; css: string; files: string[] }

const MOST_SHEETS = 60, MOST_FACES = 80, MOST_BYTES = 4 << 20;
const FONT = /\.(woff2?|ttf|otf)$/i;

/** The @font-face rules in the app's own style sheets and in the font packages it asks for, each with a file that is really there. */
export async function fontsOf(project: string): Promise<Fonts> {
  const sheets = (await git(project, ['ls-files', '-z', '--', '*.css', '*.scss', '*.html']).catch(() => '')).split('\0').filter(Boolean).slice(0, MOST_SHEETS).map((f) => join(project, f));
  try {
    const pack = JSON.parse(await readFile(join(project, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    for (const name of Object.keys({ ...pack.dependencies, ...pack.devDependencies })) if (/^@fontsource(?:-variable)?\/[\w.-]+$/.test(name)) sheets.push(join(project, 'node_modules', name, 'index.css'));
  } catch { /* no packages */ }
  let inside: string;
  try { inside = realpathSync(project) + sep; } catch { return { families: [], css: '', files: [] }; }
  const files: string[] = [], families = new Set<string>(), faces: string[] = [];
  for (const sheet of sheets) {
    const css = await readFile(sheet, 'utf8').catch(() => '');
    for (const [block] of css.matchAll(/@font-face\s*\{[^}]*\}/g)) {
      const family = /font-family\s*:\s*(["']?)([^;"'}]+)\1/i.exec(block)?.[2]?.trim();
      const file = [...block.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)].map((m) => m[2]!.replace(/[?#].*$/, '')).filter((u) => FONT.test(u) && !/^[a-z]+:/i.test(u))
        .flatMap((u) => (u.startsWith('/') ? ['public', 'static', 'src/web', 'web', ''].map((d) => join(project, d, u)) : [join(dirname(sheet), u)]))
        .find((p) => { try { return existsSync(p) && realpathSync(p).startsWith(inside) && statSync(p).size < MOST_BYTES; } catch { return false; } });
      if (!family || !file || faces.length >= MOST_FACES) continue;
      const at = files.includes(file) ? files.indexOf(file) : files.push(file) - 1;
      families.add(family);
      faces.push(`${block.replace(/src\s*:[^;}]*(?:;|(?=\}))/gi, '').replace(/\s*\}$/, '').replace(/;?\s*$/, ';')}src:url(f/${at}${extname(file)})}`);
    }
  }
  return { families: [...families], css: faces.join('\n').replace(/<\//g, '<\\/'), files };
}

/** One family of the app as an address the window can load letters from: the boldest file, for a title. */
export async function fontFile(project: string, family: string): Promise<string | null> {
  const { css, files } = await fontsOf(project), wanted = family.trim().toLowerCase();
  const faces = [...css.matchAll(/@font-face\s*\{[^}]*\}/g)].map(([b]) => ({
    family: /font-family\s*:\s*(["']?)([^;"'}]+)\1/i.exec(b)?.[2]?.trim().toLowerCase(), at: Number(/url\(f\/(\d+)/.exec(b)?.[1]),
    weight: Math.max(...(/font-weight\s*:\s*([\d\s]+)/i.exec(b)?.[1]?.trim().split(/\s+/).map(Number) ?? [400])),
    // a font package has a file for every script; the names here are in Latin letters
    latin: !/unicode-range/i.test(b) || /U\+0000-00FF/i.test(b), slanted: /font-style\s*:\s*italic/i.test(b),
  })).filter((f) => f.family === wanted && f.latin && !f.slanted && files[f.at]);
  const best = faces.sort((a, b) => b.weight - a.weight)[0];
  if (!best) return null;
  const file = files[best.at]!, kind = extname(file).slice(1).toLowerCase();
  return `data:font/${kind};base64,${(await readFile(file)).toString('base64')}`;
}
