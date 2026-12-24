import type { Colours, Mix, Shape, Style } from '../shared/style';
import { contrast, fromLab, readable, toLab, towards, type Lab } from './style-colours';
import type { PageRule, PageStyle } from './style-page';

/** Below this a colour counts as calm: white, black, grey, and what is only a little tinted. */
const CALM = 0.05;
/** Two styles this far apart in lightness are a dark and a light one. */
const APART = 0.35;
/** How much of the way each step of "how far" goes. */
const FAR = [0.5, 0.8, 1] as const;
const strong = ([, a, b]: Lab) => Math.hypot(a, b);
/** Red says "wrong" and green says "right" in nearly every app, so those keep their meaning. */
const tells = (c: Lab) => { const h = Math.atan2(c[2], c[1]) * 180 / Math.PI; return (h > -15 && h < 50 && strong(c) > 0.13) || (h > 125 && h < 170); };

export interface Changed { name: string; was: string; now: string }
/** `reached`: how many colours of the app the style can get at. */
export interface Dress { css: string; changed: Changed[]; reached: number }

interface Range { low: number; high: number }
const rangeOf = (r: PageRule): Range | null => {
  const ls = r.named.filter((n) => n.solid > 0.9).map((n) => toLab(n.hex)).filter((c) => strong(c) < CALM).map((c) => c[0]);
  return ls.length < 3 ? null : { low: Math.min(...ls), high: Math.max(...ls) };
};
const written = (hex: string, solid: number, form: PageRule['named'][number]['form'], commas = false) => {
  const between = commas ? ', ' : ' ';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  if (form === 'rgb') return [r, g, b].join(between);
  if (form === 'colour') return solid > 0.99 ? hex : `${hex}${Math.round(solid * 255).toString(16).padStart(2, '0')}`;
  const [x, y, z] = [r / 255, g / 255, b / 255], top = Math.max(x, y, z), low = Math.min(x, y, z), d = top - low, l = (top + low) / 2;
  const h = !d ? 0 : top === x ? ((y - z) / d + 6) % 6 : top === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [`${Math.round(h * 600) / 10}`, `${Math.round((d ? d / (1 - Math.abs(2 * l - 1)) : 0) * 1000) / 10}%`, `${Math.round(l * 1000) / 10}%`].join(between);
};

/** The colours of both styles for this part of the app. When the one that leads is dark there, the other one brings its dark colours too: a light one mixed in would only turn it muddy. */
function sidesOf(dark: boolean, first: Style, second: Style, last: boolean): (Colours | null)[] {
  const own = (s: Style) => (dark ? s.dark : s.light), lead = own(last ? second : first);
  if (!lead) return [own(first), own(second)];
  const like = (s: Style) => { const l = toLab(lead.paper)[0]; return [own(s), s.dark, s.light].filter((c): c is Colours => c !== null).sort((a, b) => Math.abs(toLab(a.paper)[0] - l) - Math.abs(toLab(b.paper)[0] - l))[0] ?? null; };
  return last ? [like(first), lead] : [lead, like(second)];
}

/** Gives every named colour of one rule its place in the style: calm ones between paper and ink by how light they are, strong ones to the accent they are nearest to. */
function recolour(rule: PageRule, range: Range, sides: (Colours | null)[], mix: Mix): Map<string, string> {
  const t = mix.blend / 100, k = FAR[mix.far], wide = range.high - range.low || 1;
  const all = rule.named.map((n) => ({ ...n, lab: toLab(n.hex) })), place = (c: Lab) => { const p = Math.max(0, Math.min(1, (c[0] - range.low) / wide)); return rule.dark ? p : 1 - p; };
  const paperL = rule.dark ? range.low : range.high;
  const aim = (side: Colours | null, c: Lab): Lab => {
    if (!side) return c;
    const paper = toLab(side.paper), ink = toLab(side.ink);
    if (strong(c) < CALM) return towards(paper, ink, place(c));
    const near = side.accents.map(toLab).sort((a, b) => Math.hypot(a[1] - c[1], a[2] - c[2]) - Math.hypot(b[1] - c[1], b[2] - c[2]))[0]!;
    // a tint for behind text stays nearly as light or as dark as the paper
    return Math.abs(c[0] - paperL) < 0.14 ? towards(paper, near, 0.16) : near;
  };
  const papers = sides.map((s) => (s ? toLab(s.paper)[0] : paperL)), flip = Math.abs(papers[0]! - papers[1]!) > APART, lead = t > 0.5 ? 1 : 0;
  const sheet = flip ? papers[lead]! : papers[0]! + (papers[1]! - papers[0]!) * t, turned = Math.abs(sheet - paperL) > APART;
  const out = new Map<string, string>();
  for (const n of all) {
    if (strong(n.lab) >= CALM && tells(n.lab)) { out.set(n.name, n.hex); continue; }
    const [a, b] = sides.map((s) => aim(s, n.lab)) as [Lab, Lab], both = towards(a, b, t);
    if (flip) both[0] = (lead ? b : a)[0];
    const done = towards(n.lab, both, k);
    // halfway between a dark and a light screen is grey, so then the style decides how light it is
    if (turned) done[0] = both[0];
    out.set(n.name, fromLab(done));
  }
  const solid = all.filter((n) => n.solid > 0.9), grounds = solid.filter((n) => strong(n.lab) < CALM && place(n.lab) <= 0.2);
  // a little more than text needs, for what a pattern behind it takes away
  const least = (was: number) => (was >= 3 ? Math.min(5.5, was) : 0);
  for (const n of solid) {
    if (grounds.includes(n) || !grounds.length) continue;
    const need = least(Math.min(...grounds.map((g) => contrast(n.hex, g.hex))));
    if (need && (strong(n.lab) >= CALM || place(n.lab) >= 0.45)) out.set(n.name, readable(out.get(n.name)!, grounds.map((g) => out.get(g.name)!), need));
  }
  // the letters on a coloured button: "accent-ink", "primary-foreground" or "on-accent"
  for (const n of solid) {
    const base = /^--(?:(?:color|clr)-)?(?:on-(.+)|(.+?)-(?:ink|text|foreground|fg|contrast|content))$/.exec(n.name), of = base?.[1] ?? base?.[2];
    const under = of && solid.find((x) => x.name.replace(/^--(?:(?:color|clr)-)?/, '') === of && strong(x.lab) >= CALM);
    const need = under ? least(contrast(n.hex, under.hex)) : 0;
    if (!under || !need) continue;
    const on = out.get(under.name)!, dark = contrast('#101014', on) >= contrast('#ffffff', on);
    if (contrast(out.get(n.name)!, on) < need) out.set(n.name, dark ? (contrast('#101014', on) >= need ? '#101014' : '#000000') : '#ffffff');
  }
  return out;
}

/** For an app that gives its colours no names: from nearly black to white. */
const ANY: Range = { low: 0.16, high: 1 };
/** Every part of a list of selectors, each with something behind it. What the app's own code puts on one element by hand always wins that way. */
export function guarded(selector: string, by: string): string {
  const parts: string[] = [];
  let deep = 0, from = 0;
  for (let i = 0; i < selector.length; i++) { const c = selector[i]!; if (c === '(' || c === '[') deep++; else if (c === ')' || c === ']') deep--; else if (c === ',' && !deep) { parts.push(selector.slice(from, i)); from = i + 1; } }
  return [...parts, selector.slice(from)].map((p) => `${p.trim()}:not([style*="${by}"])`).join(',');
}

const CORNER: Record<Shape['corners'], string> = { own: '', square: '0', small: '4px', round: '18px', wavy: '26px 10px 30px 12px / 12px 28px 10px 26px' };
const ACCENTS: [string, string, string] = ['currentColor', 'currentColor', 'currentColor'];
const faint = (c: string, much: number) => `color-mix(in srgb, ${c} ${much}%, transparent)`;
const shadowOf = (s: Shape, [a, b]: string[]): string => {
  const edge = { own: '', thin: `0 0 0 1px ${faint(a!, 45)}`, thick: '0 0 0 2px currentColor', bevel: `inset 0 1px 0 #ffffff55, inset 1px 0 0 #ffffff2b, inset 0 -3px 0 #00000066, 0 0 0 1px ${faint(a!, 40)}`, shifting: `0 0 0 2px ${a}` }[s.edge];
  const depth = { own: '', flat: '', hard: `4px 4px 0 1px ${faint('currentColor', 45)}`, soft: '0 8px 28px #00000038', glow: `0 0 18px ${faint(b!, 55)}` }[s.depth];
  return [edge, depth].filter(Boolean).join(', ') || (s.depth === 'flat' ? 'none' : '');
};
const GROUND: Record<Shape['ground'], (accents: string[]) => string> = {
  own: () => '',
  mist: ([a, b]) => `radial-gradient(120% 70% at 15% 0%, ${faint(a!, 15)}, transparent), radial-gradient(90% 60% at 95% 100%, ${faint(b!, 12)}, transparent)`,
  lines: () => 'repeating-linear-gradient(0deg, #00000014 0 1px, transparent 1px 3px)',
  waves: ([a, b, c]) => `repeating-radial-gradient(130% 90% at 20% 10%, ${faint(a!, 17)} 0 34px, ${faint(b!, 15)} 34px 68px, ${faint(c!, 13)} 68px 102px)`,
  grain: () => 'repeating-linear-gradient(37deg, #6b4a2009 0 2px, transparent 2px 5px), repeating-linear-gradient(-52deg, #6b4a200b 0 1px, transparent 1px 4px)',
};
/** Letters of these kinds are for a few words, not for a page of text. */
const FEW = ['pixel', 'poster'];
const SHOUT = ':is(h1, h2, h3, h4, button, summary, legend, th, [role=tab], [role=button])';
export const FAMILY: Record<Exclude<Style['letters'], 'own'>, { name: string; css: string; free: string }> = {
  pixel: { name: 'cairvio-pixel', css: "'cairvio-pixel', 'Courier New', monospace", free: 'Pixelify Sans' },
  book: { name: 'cairvio-book', css: "'cairvio-book', Georgia, serif", free: 'Alegreya' },
  soft: { name: 'cairvio-soft', css: "'cairvio-soft', 'Trebuchet MS', sans-serif", free: 'Nunito' },
  tech: { name: 'cairvio-tech', css: "'cairvio-tech', Bahnschrift, sans-serif", free: 'Oxanium' },
  poster: { name: 'cairvio-poster', css: "'cairvio-poster', 'Cooper Black', serif", free: 'Shrikhand' },
};

/** The rules that lay a mix over the app. The app's own rules stay as they are: take these away and it is as it was. `face`: the letters themselves. */
export function dress(page: PageStyle, mix: Mix, all: Style[], face: (kind: Exclude<Style['letters'], 'own'>) => string = () => ''): Dress {
  const [first, second] = [0, 1].map((i) => all.find((s) => s.id === (mix.styles[i] ?? mix.styles[0]))!) as [Style, Style];
  const { shape } = mix.shape ? second : first, { letters } = mix.letters ? second : first;
  const main = { dark: null, light: null } as Record<'dark' | 'light', Range | null>, most = { dark: 0, light: 0 };
  for (const r of page.rules) { const range = rangeOf(r), side = r.dark ? 'dark' : 'light'; if (range && r.named.length > most[side]) { main[side] = range; most[side] = r.named.length; } }
  const changed = new Map<string, Changed>(), papers = new Set<string>(), css: string[] = [], colours = (first.dark ?? first.light ?? second.dark ?? second.light) !== null;
  const write = (r: PageRule, body: string) => { if (body) css.push(`${r.around.map((a) => `${a}{`).join('')}${r.selector}{${body}}${'}'.repeat(r.around.length)}`); };
  let reached = 0;
  const palette = (dark: boolean) => sidesOf(dark, first, second, mix.blend > 50);
  for (const r of page.rules) {
    const range = rangeOf(r) ?? main[r.dark ? 'dark' : 'light'];
    reached += r.named.length;
    if (!range) continue;
    for (const n of r.named) { const c = toLab(n.hex); if (strong(c) < CALM && Math.abs(c[0] - (r.dark ? range.low : range.high)) < 0.03) papers.add(n.name); }
    if (!colours) continue;
    const now = recolour(r, range, palette(r.dark), mix);
    write(r, r.named.flatMap((n) => { const to = now.get(n.name)!; if (to === n.hex) return []; changed.set(`${r.selector} ${n.name}`, { name: n.name, was: n.hex, now: to }); return [`${n.name}:${written(to, n.solid, n.form, n.commas)}!important`]; }).join(';'));
  }
  /** A colour that stands loose in a rule. Only the calm ones change: a strong one there is often what something means, such as the colour of a route. */
  const loosened = (p: NonNullable<PageRule['paint']>[number]) => {
    let v = p.value;
    for (const l of p.loose) {
      const c = toLab(l.hex);
      if (strong(c) >= CALM) continue;
      reached++;
      // dark behind something is the ground of a dark part, and light text stands on one
      const dark = p.what === 'back' ? c[0] < 0.55 : p.what === 'color' ? c[0] > 0.6 : page.dark, side = dark ? 'dark' : 'light';
      if (colours) v = v.replaceAll(l.text, written(recolour({ around: [], selector: '', dark, named: [{ name: '', hex: l.hex, solid: l.solid, form: 'colour' }] }, main[side] ?? ANY, palette(dark), mix).get('')!, l.solid, 'colour'));
    }
    return v;
  };
  // the shapes are drawn in the colours of the style that gives them, or else of the other one
  const from = [mix.shape ? second : first, first, second].map((s) => s.dark ?? s.light).find(Boolean), accents = from?.accents ?? ACCENTS;
  const corner = CORNER[shape.corners], shadow = shadowOf(shape, accents), ground = mix.far ? GROUND[shape.ground](accents) : '', shifts = shape.edge === 'shifting' && mix.far > 0;
  const kind = letters === 'own' ? null : letters, family = kind && FAMILY[kind].css;
  for (const r of page.rules) {
    const round = /50%|100%/.test(r.corner ?? ''), sharp = /^0(?:px)?$/.test(r.corner ?? ''), pill = /\b9{2,}|\b[1-9]\d{2,}px/.test(r.corner ?? ''), bare = /^(?:none|transparent|0(?:px)?(?: 0(?:px)?)?)$/.test(r.back ?? '');
    const paint = (r.paint ?? []).map((p) => ({ what: p.what, value: loosened(p) })), back = paint.find((p) => p.what === 'back')?.value;
    const plain = /^(?:var\(--[\w-]+\)|#[\da-f]{3,8}|[a-z]+\([^()]*\))$/i.test(back ?? '') && !r.picture, panel = Boolean(r.back && !bare && r.corner && !round && !sharp), paper = /^var\((--[\w-]+)\)$/.exec(r.back ?? '')?.[1];
    // what the app says about the same thing further on is said again as firmly, so it still wins there: a round face in a square card, a filled button beside a plain one
    const stays = !r.corner || round || sharp || (pill && shape.corners === 'round');
    write(r, [
      corner && r.corner ? `border-radius:${stays ? r.corner : corner}!important` : '',
      shadow && r.shadow === 'none' ? 'box-shadow:none!important' : shadow && (panel || r.shadow) ? `box-shadow:${shadow}!important` : '',
      family && !FEW.includes(kind!) && r.letters && !/icon|symbol|awesome|glyph|mono|code/i.test(r.letters) ? `font-family:${family}!important` : '',
    ].filter(Boolean).join(';'));
    for (const p of paint) {
      if (p.what === 'back' ? !(shape.glass || colours) : !colours) continue;
      const glass = p.what === 'back' && shape.glass && panel && plain;
      write({ ...r, selector: guarded(r.selector, p.what === 'back' ? 'background' : p.what === 'color' ? 'color' : 'border') },
        p.what !== 'back' ? `${p.what}:${p.value}!important` : glass ? `background-color:color-mix(in srgb,${p.value} 82%,transparent)!important;backdrop-filter:blur(9px)` : `${plain ? 'background-color' : 'background'}:${p.value}!important`);
    }
    if (ground && !r.picture && !panel && (/^(?:html|body|#root|#app)$/.test(r.selector) || (paper && papers.has(paper)))) write({ ...r, selector: guarded(r.selector, 'background') }, `background-image:${ground}!important;background-attachment:fixed!important`);
    if (shifts && panel) write({ ...r, around: [...r.around, '@media (prefers-reduced-motion: no-preference)'] }, 'animation:cairvio-shift 14s linear infinite');
  }
  if (family) { css.push(face(kind!)); css.push(FEW.includes(kind!) ? `${SHOUT}{font-family:${family}!important}` : `html,body,button,input,select,textarea{font-family:${family}!important}`); }
  if (shape.corners === 'square' && shape.depth === 'hard') css.push('img{image-rendering:pixelated}');
  if (shifts) css.push(`@keyframes cairvio-shift{${[0, 1, 2, 0].map((n, i) => `${Math.round(i * 33.33)}%{box-shadow:0 0 0 2px ${accents[n]},0 0 14px ${faint(accents[(n + 1) % 3]!, 40)}}`).join('')}}`);
  return { css: css.filter(Boolean).join('\n'), changed: [...changed.values()], reached };
}
