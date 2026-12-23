import type { Look, Taste } from '../shared/types';
import { git, mainOf } from './changes';
import { plainly } from './shipped';

const COLOUR = /^(?:#[\da-f]{3,8}|(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\([^)]*\))$/i;
const DARK = /@media[^{]*prefers-color-scheme:\s*dark[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
/** The colours a style sheet gives a name, by day and by night. */
export function coloursOf(css: string): Taste['colours'] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const named = (from: string, night: boolean | null) => [...from.matchAll(/:root([^{},]*)\{([^}]*)\}/g)].filter((m) => night === null || /data-theme=['"]?dark/.test(m[1]!) === night)
    .flatMap((m) => [...m[2]!.matchAll(/--([\w-]+)\s*:\s*([^;]+)/g)].map((v) => [v[1]!, v[2]!.trim()] as const)).filter(([, v]) => COLOUR.test(v));
  const day = new Map(named(text.replace(DARK, ''), false));
  const night = new Map([...[...text.matchAll(DARK)].flatMap((m) => named(m[1]!, null)), ...named(text.replace(DARK, ''), true)]);
  return [...day].slice(0, 12).map(([name, value]) => ({ name, day: value, ...(night.has(name) ? { night: night.get(name)! } : {}) }));
}

export const STYLE = 'docs/STYLE.md';
/** "2026-12-01 · board 4 signpost · the tall one · a sign stands out": when, the pick and what it teaches. */
export interface TasteLine { at: string; pick: string; teaches: string }
/** The lines Cairvio writes on the style page each time the person picks a look. It keeps the newest last. */
export function tasteLines(page: string): TasteLine[] {
  const part = /^## Taste lines\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(page.replace(/\r\n/g, '\n'))?.[1] ?? '';
  return [...part.matchAll(/^- (.+(?:\n {2,}\S.*)*)/gm)].flatMap(([, line]) => {
    const [at, ...rest] = line!.replace(/\s*\n\s*/g, ' ').replace(/[*_`]/g, '').split(' · ').map((s) => s.trim());
    if (!/^\d{4}-\d\d-\d\d/.test(at ?? '') || !rest.length) return [];
    const teaches = rest.at(-1)!, pick = rest.length > 1 ? rest.at(-2)! : '';
    return [{ at: at!.slice(0, 10), pick, teaches }];
  });
}

const tokensOf = (settings: string): string[] => {
  try { const t = (JSON.parse(settings) as { drift?: { tokens?: unknown } }).drift?.tokens; const l = [t].flat().filter((x): x is string => typeof x === 'string' && !x.startsWith('-') && !x.startsWith(':')); if (l.length) return l; } catch { /* the usual place */ }
  return ['src/web/styles.css'];
};
const SHOWN = 8;
/** A line that gives a name a colour, or a taste line. */
const LINE = '--[a-z0-9-]+ *: *(#|rgb|hsl|hwb|lab|lch|okl)|^- [0-9]{4}-[0-9]{2}-[0-9]{2} · ';

/** How the look of the app came to be: every time its colours or its taste changed on main, the first one first. */
export async function looksOf(project: string): Promise<Look[]> {
  const main = await mainOf(project);
  const show = (commit: string, path: string) => git(project, ['show', `${commit}:${path}`]).catch(() => '');
  const asked = tokensOf(await show(main, 'cairvio.json') || await show(main, 'workflow/config/rules.json'));
  // a style that was cut up or moved since is found by what it holds
  const held = await git(project, ['grep', '-lE', ':root *\\{', main, '--', '*.css', ':!dist', ':!node_modules', ':!tests']).catch(() => '');
  const sheets = [...new Set([...asked, ...held.split('\n').filter(Boolean).map((l) => l.slice(l.indexOf(':') + 1)).slice(0, 4)])];
  const log = await git(project, ['log', main, '--first-parent', '-m', '-60', `-G${LINE}`, '--no-renames', '-s', '--format=%x01%H%x02%ct%x02%s%x02', '--', STYLE, ...sheets]).catch(() => '');
  const said = log.split('\x01').slice(1).map((b) => b.split('\x02') as [string, string, string]);
  const read = await Promise.all(said.slice(0, SHOWN * 2).reverse().map(async ([commit, at, subject]) => {
    const [page, ...css] = await Promise.all([show(commit, STYLE), ...sheets.map((s) => show(commit, s))]);
    return { commit, at: Number(at) * 1000, name: plainly(subject), colours: coloursOf(css.join('\n')), lines: tasteLines(page!) };
  }));
  const looks = read.flatMap((r, i): Look[] => {
    const was = read[i - 1];
    const colour = (c: Taste['colours'][number]) => `${c.name} ${c.day} ${c.night ?? ''}`;
    const before = new Set(was?.colours.map(colour)), lines = new Set(was?.lines.map((l) => JSON.stringify(l)));
    const changed = was ? r.colours.filter((c) => !before.has(colour(c))).map((c) => c.name) : [];
    const taught = r.lines.filter((l) => !lines.has(JSON.stringify(l))).map((l) => l.teaches);
    const less = was ? was.colours.filter((c) => !r.colours.some((x) => x.name === c.name)).length : 0;
    return !was || changed.length || taught.length || less ? [{ commit: r.commit, at: r.at, name: r.name, colours: r.colours, changed, taught: taught.slice(-4) }] : [];
  });
  return looks.filter((l) => l.colours.length || l.taught.length).slice(-SHOWN);
}
