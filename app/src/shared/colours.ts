// The colours of a drawing: one for all of it, and one for each part that has a name.

/** A part of a line, from this point on. */
export interface Part { name: string; from: number; hue?: string; /** The pencil came up before it: no line runs to it from the part before. */ up?: true }
export interface Coloured { hue?: string; parts?: Part[] }
export const MOST_PARTS = 24;
export const isHue = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

const rgb = (hue: string) => [1, 3, 5].map((i) => parseInt(hue.slice(i, i + 2), 16));
const light = (all: number[]) => all.map((n) => { const c = n / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i]!, 0);
/** The map is dark, so a line has to be this light to be seen: three to one. */
const SEEN = .12;
/** The same colour, as light as it has to be on a dark map. */
export function onDark(hue: string): string {
  let now = rgb(hue);
  for (let i = 0; i < 40 && light(now) < SEEN; i++) now = now.map((n) => Math.min(255, Math.round(n + (255 - n) * .06)));
  return `#${now.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}
/** Only what really is a part of this line. `points`: how many it has. */
export function partsIn(v: unknown, points: number): Part[] {
  const all = (Array.isArray(v) ? v : []).flatMap((p: unknown): Part[] => { const r = (p ?? {}) as Partial<Part>, name = typeof r.name === 'string' ? r.name.trim().slice(0, 40) : ''; return name && Number.isInteger(r.from) && r.from! >= 0 && r.from! < points ? [{ name, from: r.from!, ...(isHue(r.hue) ? { hue: r.hue } : {}), ...(r.up === true ? { up: true as const } : {}) }] : []; });
  return all.slice(0, MOST_PARTS).sort((a, b) => a.from - b.from);
}
/** The line in stretches of one colour. The way to the next part belongs to the one before it, so nothing is open between them, unless the pencil came up there. */
/** A drawing in colours they asked for shows the rest in plain ink, so the colour of who drew it doesn't look like one more colour. */
export const PLAIN = '#d9d4c7';
const asked = ({ hue, parts = [] }: Coloured) => Boolean(hue) || parts.some((p) => p.hue);
/** `full`: this stretch has a colour they asked for and comes back to where it began, so it can be coloured inside. */
export function stretches<P>(points: P[], all: Coloured, by: string): { points: P[]; hue: string; full?: true }[] {
  const { hue, parts = [] } = all as { hue?: string; parts?: Part[] }, own = asked(all) ? PLAIN : by, at = (p: P) => (Array.isArray(p) ? p : [(p as { x: number }).x, (p as { y: number }).y]) as number[];
  const round = (some: P[]) => { const xs = some.map((p) => at(p)[0]!), ys = some.map((p) => at(p)[1]!), big = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), a = at(some[0]!); /* the way on to the next part may hang behind it, so any return to the start counts */ return some.slice(3).some((p) => Math.hypot(a[0]! - at(p)[0]!, a[1]! - at(p)[1]!) < big * .15); };
  const cuts: { from: number; hue?: string | undefined; up?: true }[] = [...(parts[0]?.from ? [{ from: 0, hue: undefined }] : []), ...(parts.length ? parts : [{ from: 0, hue: undefined }])];
  return cuts.flatMap((c, i) => { const next = cuts[i + 1], some = points.slice(c.from, (next?.from ?? points.length) + (next?.up ? 0 : 1)); const inked = c.hue ?? hue; return some.length > 1 ? [{ points: some, hue: inked ?? own, ...(inked && round(some) ? { full: true as const } : {}) }] : []; });
}
const same = (a: string, b: string) => a === b || a === `${b}s` || b === `${a}s`;
/** Another colour, for all of it or for one part. Nothing: it has no part with that name. */
export function recoloured({ hue, parts }: Coloured, to: string, part?: string): Coloured | null {
  if (!part) return { hue: to, ...(parts ? { parts: parts.map(({ hue: _was, ...p }) => p) } : {}) };
  const word = part.toLowerCase().trim(), one = (n: string) => n.toLowerCase().split(' ').some((w) => same(w, word)) || same(n.toLowerCase(), word);
  return parts?.some((p) => one(p.name)) ? { ...(hue ? { hue } : {}), parts: parts.map((p) => (one(p.name) ? { ...p, hue: to } : p)) } : null;
}
