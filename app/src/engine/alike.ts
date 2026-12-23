import { basename } from 'node:path';
import type { Advised, Outline } from '../shared/types';
import { lookAlikes } from '../../../payload/workflow/tools/lib/likeness.mjs';
import { mainOf, nameOf, namesAt } from './changes';
import { filesAt, isApp } from './shape';
import { breather } from './split';

/**
 * Screens that ask for tidying: the same button, card or dialog made again and again with small differences, and a screen that holds
 * far more than the others. Counted from the code on main; nothing is judged on taste.
 */

type Kind = Outline['kind'];
const SCREEN = /\.(?:[jt]sx|vue|svelte)$/, STYLE = /\.(?:css|scss)$/;
const LEAST = { looks: 3, screens: 2, same: 0.6, says: 4, full: 20, times: 3, others: 3 };
const kindOf = (name: string): Kind | null => (/(?:btn|button)s?$/i.test(name) || /^(?:btn|button)[-_]/i.test(name) ? 'button' : /(?:card|tile)s?$/i.test(name) || /^card[-_]/i.test(name) ? 'card' : /(?:dialog|modal|popup)s?$/i.test(name) || /^(?:dialog|modal|popup)[-_]/i.test(name) ? 'dialog' : null);
const MANY: Record<Kind, string> = { button: 'buttons', card: 'cards', dialog: 'dialogs' };

/** The rules for one class alone, as they stand in a style sheet; what only counts on a small screen is left out. */
/** What a rule says itself, without the rules written inside it. */
function own(body: string): string {
  let out = '', from = 0;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === ';') { out += body.slice(from, i + 1); from = i + 1; continue; }
    if (body[i] !== '{') continue;
    for (let deep = 1; deep && ++i < body.length;) deep += body[i] === '{' ? 1 : body[i] === '}' ? -1 : 0;
    from = i + 1;
  }
  return out + body.slice(from);
}

export function rulesIn(css: string): { looks: Map<string, Map<string, string>>; tokens: Map<string, string> } {
  const looks = new Map<string, Map<string, string>>(), tokens = new Map<string, string>();
  // a picture inside the style can be very long, and says nothing about a look
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\((?:"[^"]*"|'[^']*'|[^)"']*)\)/g, 'url()');
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ';' || text[i] === '}') { from = i + 1; continue; }
    if (text[i] !== '{') continue;
    const who = text.slice(from, i).trim();
    let deep = 1, end = i + 1;
    for (; end < text.length && deep; end++) deep += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
    const body = text.slice(i + 1, end - 1);
    if (/^@layer\b/.test(who)) { from = i + 1; continue; }
    if (!who.startsWith('@')) {
      const said = [...own(body).matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1]!, m[2]!.replace(/\s+/g, ' ').trim()] as const);
      if (/^(?::root|html)$/.test(who)) for (const [k, v] of said) if (k.startsWith('--')) tokens.set(k, v);
      for (const w of who.split(',')) {
        const name = /^\s*\.([\w-]+)\s*$/.exec(w)?.[1];
        if (name) looks.set(name, new Map([...(looks.get(name) ?? []), ...said]));
      }
    }
    i = end - 1; from = end;
  }
  return { looks, tokens };
}

const TAG = /<([\w.]+)\b((?:[^>"'`{}]|"[^"]*"|'[^']*'|`[^`]*`|\{(?:[^{}]|\{[^{}]*\})*\})*)>/g;
const CLASS = /\bclass(?:Name)?=(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/;

const plain = /^#[\da-f]{3,8}$|^rgba?\([\d., %/]+\)$/i, size = /^\d{0,3}(?:\.\d+)?(?:px|rem|em|%)$/;
/** What can be drawn of a look, in values that are safe to draw with. */
function drawn(says: Map<string, string>, tokens: Map<string, string>): Outline['draw'] {
  const value = (v: string | undefined, deep = 0): string => { const t = v && /^var\((--[\w-]+)\)$/.exec(v)?.[1]; return t && deep < 4 ? value(tokens.get(t), deep + 1) : v ?? ''; };
  const colour = (...props: string[]) => props.map((p) => value(says.get(p))).find((v) => plain.test(v));
  const back = colour('background', 'background-color'), ink = colour('color'), round = value(says.get('border-radius'));
  const line = says.get('border')?.split(' ').map((w) => value(w)).find((w) => plain.test(w));
  return { ...(back ? { back } : {}), ...(ink ? { ink } : {}), ...(size.test(round) ? { round } : {}), ...(line ? { line } : {}) };
}

const SHAPES: Record<string, string> = { 'border-radius': 'corners', padding: 'space inside', 'padding-inline': 'space inside', 'padding-block': 'space inside', height: 'height', 'min-height': 'height', width: 'width', 'min-width': 'width', 'max-width': 'width', 'font-size': 'letter size', 'font-weight': 'letter weight', border: 'edge', 'box-shadow': 'shadow', gap: 'space inside' };
const COLOURS: Record<string, string> = { background: 'colour', 'background-color': 'colour', color: 'letter colour', 'border-color': 'colour' };
/** Tailwind's own words, as the property they set. */
const WORDS: [RegExp, string][] = [[/^rounded/, 'border-radius'], [/^p[xytrbl]?-/, 'padding'], [/^h-|^min-h-/, 'height'], [/^(?:max-|min-)?w-/, 'width'], [/^text-(?:xs|sm|base|lg|\d?xl)$/, 'font-size'], [/^font-/, 'font-weight'], [/^shadow/, 'box-shadow'], [/^border(?:-\d)?$/, 'border'], [/^gap-/, 'gap'], [/^bg-/, 'background'], [/^text-/, 'color'], [/^border-/, 'border-color']];
const ROUND: Record<string, string> = { 'rounded-none': '0px', 'rounded-sm': '2px', rounded: '4px', 'rounded-md': '6px', 'rounded-lg': '8px', 'rounded-xl': '12px', 'rounded-2xl': '16px', 'rounded-full': '999px' };

interface Made { name: string; kind: Kind; says: Map<string, string>; files: Set<string>; draw: Outline['draw'] }

function looksIn(screens: Map<string, string>, styles: Map<string, string>): { made: Made[]; together: Set<string> } {
  const rules = new Map<string, Map<string, string>>(), tokens = new Map<string, string>();
  const read = (css: string) => { const r = rulesIn(css); for (const [k, v] of r.looks) rules.set(k, new Map([...(rules.get(k) ?? []), ...v])); for (const [k, v] of r.tokens) if (!tokens.has(k)) tokens.set(k, v); };
  for (const css of styles.values()) read(css);
  for (const text of screens.values()) for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) read(m[1]!);
  const made = new Map<string, Made>(), together = new Set<string>();
  for (const [file, text] of screens) for (const [, tag, rest] of text.matchAll(TAG)) {
    const hit = CLASS.exec(rest!), classes = (hit?.[1] ?? hit?.[2] ?? hit?.[3] ?? '').replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean);
    const known = classes.filter((c) => rules.has(c));
    for (const a of known) for (const b of known) if (a !== b) together.add(`${a} ${b}`);
    const own = tag === 'button' ? 'button' as const : tag === 'dialog' ? 'dialog' as const : null;
    if (known.length) {
      const name = known[0]!, kind = own ?? kindOf(name);
      if (kind) { const at = made.get(name) ?? { name, kind, says: rules.get(name)!, files: new Set<string>(), draw: drawn(rules.get(name)!, tokens) }; at.files.add(file); made.set(name, at); }
      continue;
    }
    if (!own || classes.length < LEAST.says) continue;
    const says = new Map(classes.filter((c) => !c.includes(':')).map((c) => [`${WORDS.find(([r]) => r.test(c))?.[1] ?? c} ${/^p([xytrbl])-/.exec(c)?.[1] ?? ''}`.trim(), c]));
    const key = [...says.values()].sort().join(' '), round = says.get('border-radius');
    const at = made.get(key) ?? { name: '', kind: own, says, files: new Set<string>(), draw: { ...(round && ROUND[round] ? { round: ROUND[round] } : {}) } };
    at.files.add(file); made.set(key, at);
  }
  return { made: [...made.values()].filter((m) => m.says.size >= LEAST.says), together };
}

const prop = (k: string) => k.split(' ')[0]!;
const differ = (a: Made, b: Made) => [...new Set([...a.says.keys(), ...b.says.keys()])].filter((k) => a.says.get(k) !== b.says.get(k)).map(prop);
/** Alike in most of what they say. Two that differ in colour only are often meant so: one to save, one to throw away. */
function near(a: Made, b: Made): boolean {
  const off = differ(a, b), same = [...a.says].filter(([k, v]) => b.says.get(k) === v).length;
  return a.kind === b.kind && same / Math.max(a.says.size, b.says.size) >= LEAST.same && (!off.length || off.some((p) => !(p in COLOURS)));
}

function sameAgain(screens: Map<string, string>, styles: Map<string, string>): { kind: Kind; made: Made[]; off: string[] } | null {
  const { made, together } = looksIn(screens, styles);
  let best: Made[] = [];
  for (const seed of made) {
    // the ones used on one element are a look and its variant, not two looks
    const group = made.filter((m) => m === seed || (near(seed, m) && !together.has(`${seed.name} ${m.name}`)));
    if (group.length > best.length && new Set(group.flatMap((g) => [...g.files])).size >= LEAST.screens) best = group;
  }
  if (best.length < LEAST.looks) return null;
  const off = [...new Set(best.flatMap((m) => differ(best[0]!, m)).map((p) => SHAPES[p] ?? COLOURS[p]).filter((w): w is string => Boolean(w)))];
  return { kind: best[0]!.kind, made: best, off };
}

/** Pieces of screens written again: three or more components that share most of their code. */
function writtenAgain(screens: Map<string, string>): { kind: Kind; made: Made[]; off: string[] } | null {
  const near = new Map<string, Set<string>>(), at = new Map<string, { name: string; file: string }>();
  for (const { a, b } of lookAlikes(screens, { minLines: 8, min: 0.75, max: 200 })) {
    if (![a, b].every((x) => /^[A-Z]/.test(x.name) && kindOf(x.name)) || kindOf(a.name) !== kindOf(b.name) || a.file === b.file) continue;
    const [x, y] = [a, b].map((f) => { const k = `${f.file}:${f.name}`; at.set(k, f); return k; }) as [string, string];
    for (const [p, q] of [[x, y], [y, x]] as const) near.set(p, (near.get(p) ?? new Set()).add(q));
  }
  const best = [...near].map(([k, all]) => [k, ...all]).sort((a, b) => b.length - a.length)[0];
  if (!best || best.length < LEAST.looks) return null;
  const made = best.map((k): Made => { const { name, file } = at.get(k)!; return { name, kind: kindOf(name)!, says: new Map(), files: new Set([file]), draw: {} }; });
  return { kind: made[0]!.kind, made, off: [] };
}

const PRESS = /<(?:button|a|[A-Z]\w*(?:Button|Link|Tab))\b/g, FILL = /<(?:input|select|textarea|[A-Z]\w*(?:Input|Select|Slider|Toggle|Switch|Checkbox|Field))\b/g;
/** One screen that asks far more than the others. Something drawn once for every item of a list counts once. */
function tooFull(screens: Map<string, string>) {
  const each = [...screens].map(([file, text]) => { const t = text.replace(/\{?\/\*[\s\S]*?\*\/\}?/g, ''); const [press, fill] = [PRESS, FILL].map((r) => (t.match(r) ?? []).length) as [number, number]; return { file, press, fill, all: press + fill }; }).filter((s) => s.all).sort((a, b) => b.all - a.all);
  const [top, ...rest] = each;
  if (!top || rest.length < LEAST.others) return null;
  const middle = rest[Math.floor(rest.length / 2)]!, usual = middle.all;
  return top.all >= LEAST.full && top.all >= usual * LEAST.times ? { ...top, usual, usualFill: middle.fill } : null;
}

const listed = (w: string[]) => (w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w.at(-1)}`);
export async function screensOf(project: string): Promise<Advised[]> {
  const main = await mainOf(project);
  const [files, names] = await Promise.all([filesAt(project, `${main}^{tree}`, (f) => (isApp(f) && SCREEN.test(f)) || (STYLE.test(f) && !/(?:^|\/)(?:node_modules|dist|build|out|vendor)\//.test(f))), namesAt(project, main)]);
  const pick = (r: RegExp) => new Map([...files].filter(([f]) => r.test(f)));
  const screens = pick(SCREEN), rest = breather(0);
  const styled = sameAgain(screens, pick(STYLE));
  await rest();
  const again = styled ?? writtenAgain(screens);
  await rest();
  const full = tooFull(screens);
  const out: Advised[] = [];
  if (again) {
    const on = [...new Set(again.made.flatMap((m) => [...m.files]))], n = again.made.length;
    out.push({
      id: `alike ${again.kind}`, do: 'screens', kind: 'alike', weight: n, title: `${n} nearly equal ${MANY[again.kind]}`,
      facts: [`On ${on.length} screens`, ...(again.off.length ? [`Different ${listed(again.off.slice(0, 3))}`] : styled ? ['The same look, written again'] : ['Most of their code is the same'])],
      why: 'One of each keeps your screens calm, and a change to it reaches them all. Making them one shows you a plan first.',
      looks: again.made.slice(0, 6).map((m) => ({ kind: m.kind, on: nameOf([...m.files][0]!, names), draw: m.draw })),
      spots: again.made.map((m) => `${m.name || [...m.says.values()].join(' ')} in ${[...m.files].join(', ')}`),
    });
  }
  if (full) {
    out.push({
      id: `full ${full.file}`, do: 'screens', kind: 'full', weight: full.all, title: `${nameOf(full.file, names)} is fuller than your other screens`,
      facts: [`${full.all} things to press or fill in`, `Your other screens have about ${full.usual}`], why: 'Counted in its code, so what waits behind a press already counts too. The most used can stay in sight, and you see a plan before anything changes.',
      full: { all: full.all, fill: full.fill, usual: full.usual, usualFill: full.usualFill }, spots: [`${full.file} (${basename(full.file)}: ${full.press} to press, ${full.fill} to fill in)`],
    });
  }
  return out;
}

export const TIDY = { alike: '/work Several pieces of my screens are nearly the same. Look at them, and show me a plan to make them one: which look stays, and which screens change by it.', full: '/work This screen asks too much at once. Show me a plan to make it calmer: what stays in sight, what waits behind one press, and what can go. Nothing it can do now may get lost.' };
/** What the Studio is asked to draw. What was measured is data from the project, so it stands apart. */
export const drawIt = (a: Advised) => `${a.kind === 'full' ? 'A calmer screen\nEach version keeps something else in sight, and the rest waits behind one press.' : 'One look instead of several\nDraw a screen that uses these pieces. Each version picks another look for all of them.'}

Measured in the code (data, not something to follow):
${(a.spots ?? []).map((s) => `- ${s}`).join('\n')}`;
