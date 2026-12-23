import { clock } from './reel';

/**
 * What can be measured in a song somebody likes, so another one can be made in that spirit: numbers and words about it, never its
 * melody or a piece of it. The song itself isn't kept.
 */
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** How often each step of the scale is heard in a piece in major and in minor (Krumhansl and Kessler). */
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const mean = (l: ArrayLike<number>) => { let n = 0; for (let i = 0; i < l.length; i++) n += l[i]!; return n / Math.max(1, l.length); };
function alike(a: number[], b: number[]): number { const x = mean(a), y = mean(b); let up = 0, p = 0, q = 0; for (let i = 0; i < a.length; i++) { up += (a[i]! - x) * (b[i]! - y); p += (a[i]! - x) ** 2; q += (b[i]! - y) ** 2; } return up / Math.sqrt(p * q || 1); }

/** How strong each pitch is in a piece of 2^n samples. */
function spectrum(re: Float64Array): Float64Array {
  const n = re.length, im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const t = re[i]!; re[i] = re[j]!; re[j] = t; } }
  for (let size = 2; size <= n; size <<= 1) {
    const turn = (-2 * Math.PI) / size, half = size >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(turn * k), s = Math.sin(turn * k);
      for (let i = k; i < n; i += size) { const j = i + half, x = re[j]! * c - im[j]! * s, y = re[j]! * s + im[j]! * c; re[j] = re[i]! - x; im[j] = im[i]! - y; re[i]! += x; im[i]! += y; }
    }
  }
  return Float64Array.from({ length: n / 2 }, (_, i) => Math.hypot(re[i]!, im[i]!));
}

export interface Measured { long: number; tempo: number | null; key: string | null; /** 0 is dark, 1 is bright. */ bright: number; /** How much of it is low. */ low: number; /** How loud each eighth of it is, next to its loudest. */ grows: number[] }
export function listen(samples: Float32Array, rate: number): Measured {
  // a few thousand samples a second say enough about beat and pitch
  const every = Math.max(1, Math.round(rate / 11025)), slow = rate / every, few = new Float32Array(Math.floor(samples.length / every));
  for (let i = 0; i < few.length; i++) { let n = 0; for (let j = 0; j < every; j++) n += samples[i * every + j]!; few[i] = n / every; }
  const size = 4096, hop = 256, jumps = Math.max(0, Math.floor((few.length - 1024) / hop));
  // where it gets louder at once, in any part of the sound, something is hit
  const rises = new Float64Array(jumps);
  let was: Float64Array | null = null;
  for (let i = 0; i < jumps; i++) {
    const s = spectrum(Float64Array.from({ length: 1024 }, (_, j) => few[i * hop + j]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / 1024)))).map((x) => Math.log1p(x * 20));
    if (was) for (let k = 0; k < s.length; k++) rises[i]! += Math.max(0, s[k]! - was[k]!);
    was = s;
  }
  const flat = rises.map((x, i) => Math.max(0, x - mean(rises.subarray(Math.max(0, i - 16), i + 17)))), a = slow / hop;
  let tempo: number | null = null, best = 0;
  const same = (lag: number) => { const at = Math.floor(lag), part = lag - at; let n = 0; for (let i = 0; i + at + 1 < flat.length; i++) n += flat[i]! * (flat[i + at]! * (1 - part) + flat[i + at + 1]! * part); return n / Math.max(1, flat.length - at); };
  const power = mean(flat.map((x) => x * x));
  if (few.length / slow > 4 && power > 1e-4) for (let t = 55; t <= 190; t += 0.5) {
    const lag = (a * 60) / t, all = (same(lag) + 0.5 * same(lag * 2) + 0.25 * same(lag * 4)) * Math.exp(-0.5 * (Math.log2(t / 110) / 0.9) ** 2);
    if (all > best) { best = all; tempo = t; }
  }
  if (best < power * 0.8) tempo = null;
  const steps = Array<number>(12).fill(0);
  let all = 0, weight = 0, low = 0;
  const looks = Math.min(160, Math.floor(few.length / size));
  for (let i = 0; i < looks; i++) {
    const at = Math.floor((i * (few.length - size)) / Math.max(1, looks - 1 || 1)), s = spectrum(Float64Array.from({ length: size }, (_, j) => (few[at + j] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / size))));
    for (let k = 2; k < s.length; k++) {
      const hz = (k * slow) / size, loud = s[k]! * s[k]!;
      all += loud; weight += loud * Math.log2(hz / 60); if (hz < 150) low += loud;
      if (hz > 100 && hz < 2000 && s[k]! > s[k - 1]! && s[k]! >= (s[k + 1] ?? 0)) steps[((Math.round(12 * Math.log2(hz / 440)) + 9) % 12 + 12) % 12]! += s[k]!;
    }
  }
  let key: string | null = null, fit = 0.6;
  if (steps.some((x) => x > 0)) for (let i = 0; i < 12; i++) for (const [how, scale] of [['major', MAJOR], ['minor', MINOR]] as const) { const x = alike(scale.map((_, j) => steps[(i + j) % 12]!), scale); if (x > fit) { fit = x; key = `${NAMES[i]} ${how}`; } }
  const parts = Array.from({ length: 8 }, (_, i) => { const s = samples.subarray(Math.floor((i * samples.length) / 8), Math.floor(((i + 1) * samples.length) / 8)); let n = 0; for (const x of s) n += x * x; return Math.sqrt(n / Math.max(1, s.length)); });
  const top = Math.max(...parts, 1e-9);
  return { long: samples.length / rate, tempo, key, bright: all ? Math.min(1, Math.max(0, weight / all / 6)) : 0, low: all ? low / all : 0, grows: parts.map((x) => Math.round((x / top) * 100) / 100) };
}
/** One line in plain words, for the person and for the agent. */
export function measure(samples: Float32Array, rate: number): string {
  const m = listen(samples, rate), g = m.grows, first = mean(g.slice(0, 3)), last = mean(g.slice(5)), middle = mean(g.slice(2, 6));
  if (!samples.some((x) => Math.abs(x) > 0.001)) return `${clock(m.long)} long, and silent`;
  const grows = first < last * 0.65 ? 'starts soft and grows' : last < first * 0.65 ? 'starts loud and gets softer' : middle > Math.max(g[0]!, g[7]!) * 1.5 ? 'is loudest in the middle' : 'stays about as loud all along';
  return [`${clock(m.long)} long`, m.tempo ? `about ${Math.round(m.tempo)} beats a minute` : 'no clear beat', m.key ? `probably in ${m.key}` : 'no clear key', m.bright < 0.35 ? 'dark and warm' : m.bright < 0.58 ? 'neither dark nor bright' : 'bright', m.low > 0.4 ? 'with a lot of bass' : m.low < 0.08 ? 'with little bass' : 'with some bass', `it ${grows} (${g.map((x) => Math.round(x * 100)).join(', ')} percent, in eight equal parts)`].join(', ');
}
