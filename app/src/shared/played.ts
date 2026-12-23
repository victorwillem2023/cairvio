/** A location that Cairvio plays to the app on the phone: a point to stand on, or a route to travel along. */

/** Latitude and longitude, in degrees. */
export type Spot = [lat: number, lon: number];
export interface Played {
  kind: 'point' | 'route';
  name: string;
  /** The route, thinned out for drawing. A point is a line of one. */
  line: Spot[];
  /** In metres. */
  length: number;
  /** How far along it was at the time `since`, in metres. While it plays, the rest follows from the clock. */
  at: number;
  since: number;
  kmh: number;
  playing: boolean;
  /** Off: the phone finds no location, as in a tunnel. */
  signal: boolean;
}
export type Play =
  | { do: 'point'; spot: Spot }
  | { do: 'route'; name: string; line: Spot[] }
  /** A route of the project, from `routes`. */
  | { do: 'file'; path: string }
  | { do: 'speed'; kmh: number }
  | { do: 'jump'; to: number }
  | { do: 'signal'; on: boolean }
  | { do: 'go' } | { do: 'pause' } | { do: 'off' };
/** What the page on the phone gets. */
export type Fix = { lat: number; lon: number; accuracy: number; heading: number | null; speed: number; at: number } | { lost: true };

export const SPEEDS = [5, 20, 60] as const;
export const MOST_SPOTS = 20_000;
export const MOST_GPX = 10_000_000;

const RAD = Math.PI / 180;
export const isSpot = (s: unknown): s is Spot => Array.isArray(s) && s.length === 2 && s.every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(s[0] as number) <= 90 && Math.abs(s[1] as number) <= 180;
export function metres(a: Spot, b: Spot): number {
  const h = Math.sin((b[0] - a[0]) * RAD / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin((b[1] - a[1]) * RAD / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** How far along each spot is, in metres. */
export function along(line: Spot[]): number[] {
  let sum = 0;
  return line.map((s, i) => (sum += i ? metres(line[i - 1]!, s) : 0));
}
/** Where someone is after so many metres, and which way they go: 0 is north, 90 is east. */
export function spotAt(line: Spot[], far: number[], at: number): { spot: Spot; heading: number | null } {
  let lo = 0, hi = line.length - 1;
  if (hi < 1) return { spot: line[0]!, heading: null };
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (far[mid]! <= at) lo = mid; else hi = mid; }
  const a = line[lo]!, b = line[hi]!, long = far[hi]! - far[lo]!, part = long ? Math.min(1, Math.max(0, (at - far[lo]!) / long)) : 0;
  const turn = (b[1] - a[1]) * RAD;
  const y = Math.sin(turn) * Math.cos(b[0] * RAD), x = Math.cos(a[0] * RAD) * Math.sin(b[0] * RAD) - Math.sin(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.cos(turn);
  return { spot: [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part], heading: long ? (Math.atan2(y, x) / RAD + 360) % 360 : null };
}
export const farNow = (p: Played, time: number) => Math.min(p.length, p.at + (p.playing ? Math.max(0, time - p.since) / 1000 * p.kmh / 3.6 : 0));
/** At most so many, evenly spread, with the first and the last. */
export const thin = (line: Spot[], most: number) => line.length <= most ? line : Array.from({ length: most }, (_, i) => line[Math.round(i * (line.length - 1) / (most - 1))]!);

/** The track in a GPX file, or else its route. Null when there is no line in it. */
export function readGpx(text: string): { name: string | null; line: Spot[] } | null {
  const plain = text.slice(0, MOST_GPX).replace(/<!--[\s\S]*?-->/g, '');
  for (const kind of ['trkpt', 'rtept']) {
    const line: Spot[] = [];
    for (const [, tag] of plain.matchAll(new RegExp(`<(?:\\w+:)?${kind}\\b([^>]*)>`, 'g'))) {
      const of = (name: string) => { const v = new RegExp(`\\b${name}\\s*=\\s*["']\\s*(-?[\\d.]+(?:[eE]-?\\d+)?)\\s*["']`).exec(tag!)?.[1]; return v === undefined ? NaN : Number(v); };
      const spot = [of('lat'), of('lon')];
      const last = line.at(-1);
      if (isSpot(spot) && !(last && last[0] === spot[0] && last[1] === spot[1])) line.push(spot);
    }
    if (line.length > 1) return { name: /<(?:\w+:)?name>\s*(?:<!\[CDATA\[)?([^<\]]{1,80})/.exec(plain)?.[1]?.trim() || null, line: thin(line, MOST_SPOTS) };
  }
  return null;
}
/** "51.2093, 3.2247", as a map gives it. */
export function readSpot(text: string): Spot | null {
  const m = /^\s*\(?\s*(-?\d{1,2}(?:\.\d+)?)°?\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)°?\s*\)?\s*$/.exec(text);
  const spot = m ? [Number(m[1]), Number(m[2])] : null;
  return isSpot(spot) ? spot : null;
}
