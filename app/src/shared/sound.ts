import { clock, DRUMS, pitchOf, readNotes, type Instrument, type MusicClip, type Noise, type Reel, type SoundClip, type Track } from './reel';

/**
 * Makes everything you hear in a reel, out of numbers: no recordings, no service and no web. The same reel always gives the same sound,
 * so what you hear while you work is what you save. Each track is made by itself, which is why one can change and the rest stays.
 */
const TAU = Math.PI * 2;
/** The same row of chance each time. */
function chance(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const seedOf = (s: string) => [...s].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7);

/** Lets through what is below, around or above a pitch. */
function filter(rate: number) {
  let low = 0, band = 0;
  return (x: number, hz: number, narrow = 0.7): { low: number; band: number; high: number } => {
    const g = Math.tan(Math.PI * Math.min(hz, rate * 0.45) / rate), k = 1 / narrow, a = 1 / (1 + g * (g + k));
    const high = (x - (g + k) * band - low) * a, b = g * high + band, l = g * b + low;
    band = g * high + b; low = g * b + l;
    return { low: l, band: b, high };
  };
}
/** Up in `rise` seconds, and away in `fall` once the note is let go. */
const shaped = (t: number, long: number, rise: number, fall: number) => Math.min(1, t / rise) * (t > long ? Math.max(0, 1 - (t - long) / fall) ** 2 : 1);
/** A saw without the hard edge that would sound false. */
function saw(phase: number, step: number) { const p = phase - Math.floor(phase); let v = 2 * p - 1; if (p < step) { const x = p / step; v -= x + x - x * x - 1; } else if (p > 1 - step) { const x = (p - 1) / step; v -= x * x + x + x + 1; } return v; }

type Voice = (hz: number, long: number, rate: number) => Float32Array;
const fill = (seconds: number, rate: number, how: (t: number, i: number) => number) => { const out = new Float32Array(Math.ceil(seconds * rate)); for (let i = 0; i < out.length; i++) out[i] = how(i / rate, i); return out; };
/** A string that is plucked: a short burst of chance that goes round and gets softer. */
const plucked = (bright: number, ring: number): Voice => (hz, long, rate) => {
  const next = chance(Math.round(hz * 10)), size = rate / hz - 0.5, line = new Float32Array(Math.max(2, Math.ceil(size))), part = line.length - size;
  let was = 0;
  for (let i = 0; i < line.length; i++) { was += bright * (next() * 2 - 1 - was); line[i] = was; }
  const middle = line.reduce((a, b) => a + b, 0) / line.length;
  for (let i = 0; i < line.length; i++) line[i]! -= middle;
  const keep = 0.001 ** (1 / (hz * ring)), all = Math.min(ring * 0.8, long + 1.2);
  let at = 0, last = 0;
  return fill(all, rate, (t) => {
    const a = line[at]!, b = line[(at + 1) % line.length]!, x = a + (b - a) * part;
    line[at] = keep * (x + last) * 0.5; last = x; at = (at + 1) % line.length;
    return a * 0.95 * shaped(t, all - 0.4, 0.001, 0.4);
  });
};
const VOICES: Record<Exclude<Instrument, 'drums'>, Voice> = {
  bass: (hz, long, rate) => { const f = filter(rate); return fill(long + 0.12, rate, (t) => (f(saw(hz * t, hz / rate) * 0.5 + Math.sin(TAU * hz * t) * 0.7, 160 + 900 * Math.exp(-t * 7), 0.8).low) * shaped(t, long, 0.006, 0.12) * (0.7 + 0.3 * Math.exp(-t * 4)) * 0.9); },
  piano: (hz, long, rate) => {
    const parts = [1, 2, 3, 4, 5, 6, 7].filter((n) => hz * n < rate * 0.45).map((n) => ({ hz: hz * n * Math.sqrt(1 + 0.0004 * n * n), loud: [0, 1, 0.55, 0.32, 0.2, 0.12, 0.07, 0.04][n]!, down: 0.9 + n * 0.55 + hz / 500 }));
    return fill(Math.min(long + 0.35, 7), rate, (t) => { let v = 0; for (const p of parts) v += Math.sin(TAU * p.hz * t) * p.loud * Math.exp(-t * p.down); return v * shaped(t, long, 0.003, 0.35) * 0.42; });
  },
  harp: plucked(0.55, 3.2),
  guitar: plucked(0.85, 2.2),
  strings: (hz, long, rate) => {
    const f = filter(rate), off = [0.9955, 1, 1.0047], start = [0.1, 0.43, 0.77];
    return fill(long + 0.5, rate, (t) => { const sway = t + 0.006 / (TAU * 5.2) * Math.sin(TAU * 5.2 * t) * Math.min(1, t * 1.5); let v = 0; for (let i = 0; i < 3; i++) v += saw(start[i]! + hz * off[i]! * sway, hz / rate); return f(v, Math.min(3200, 700 + hz * 2.2)).low * shaped(t, long, Math.min(0.28, long * 0.5), 0.5) * 0.2; });
  },
  pad: (hz, long, rate) => fill(long + 1, rate, (t) => (Math.sin(TAU * hz * t) + 0.6 * Math.sin(TAU * hz * 1.004 * t + 1) + 0.35 * Math.sin(TAU * hz * 2.003 * t + 2) + 0.15 * Math.sin(TAU * hz * 3 * t)) * shaped(t, long, Math.min(0.7, long * 0.6), 1) * (0.85 + 0.15 * Math.sin(TAU * 0.3 * t)) * 0.24),
  flute: (hz, long, rate) => { const next = chance(5), f = filter(rate); return fill(long + 0.14, rate, (t) => { const p = TAU * hz * t + 0.045 * hz / 440 * 6 * Math.sin(TAU * 5 * t) * Math.min(1, t * 2); return ((Math.sin(p) + 0.22 * Math.sin(2 * p) + 0.07 * Math.sin(3 * p)) * 0.3 + f(next() * 2 - 1, Math.min(hz * 2, rate * 0.4), 3).band * 0.05) * shaped(t, long, 0.06, 0.14); }); },
  lead: (hz, long, rate) => { const f = filter(rate); return fill(long + 0.12, rate, (t) => { const p = hz * (t + 0.008 / (TAU * 5.5) * Math.sin(TAU * 5.5 * t) * Math.min(1, t * 2)); return f(saw(p, hz / rate) + saw(p * 1.006 + 0.3, hz / rate), 900 + 3200 * Math.exp(-t * 3), 1.1).low * shaped(t, long, 0.01, 0.12) * 0.24; }); },
  bell: (hz, _long, rate) => fill(2.6, rate, (t) => (Math.sin(TAU * hz * t + 1.8 * Math.exp(-t * 3) * Math.sin(TAU * hz * 3.5 * t)) * Math.exp(-t * 2.2) + 0.3 * Math.sin(TAU * hz * 2.76 * t) * Math.exp(-t * 5)) * shaped(t, 2.2, 0.002, 0.4) * 0.38),
  chip: (hz, long, rate) => { const f = filter(rate); return fill(long + 0.03, rate, (t) => f((hz * t) % 1 < 0.25 ? 0.75 : -0.25, 6000).low * shaped(t, long, 0.002, 0.03) * 0.34); },
};
const DRUM: Record<(typeof DRUMS)[number], (rate: number) => Float32Array> = {
  kick: (rate) => { let p = 0; return fill(0.42, rate, (t) => { p += (46 + 130 * Math.exp(-t * 32)) / rate; return (Math.sin(TAU * p) * Math.exp(-t * 8.5) + 0.25 * Math.exp(-t * 400)) * 0.95; }); },
  snare: (rate) => { const next = chance(11), f = filter(rate); return fill(0.26, rate, (t) => (f(next() * 2 - 1, 1500).high * 0.55 * Math.exp(-t * 19) + Math.sin(TAU * 185 * t) * 0.45 * Math.exp(-t * 26)) * 0.85); },
  clap: (rate) => { const next = chance(12), f = filter(rate); return fill(0.24, rate, (t) => f(next() * 2 - 1, 1300, 1.4).band * (t < 0.03 ? Math.exp(-(t % 0.01) * 260) : Math.exp(-(t - 0.03) * 22)) * 1.1); },
  hat: (rate) => { const next = chance(13), f = filter(rate); return fill(0.07, rate, (t) => f(next() * 2 - 1, Math.min(8000, rate * 0.35)).high * Math.exp(-t * 75) * 0.42); },
  open: (rate) => { const next = chance(14), f = filter(rate); return fill(0.42, rate, (t) => f(next() * 2 - 1, Math.min(7500, rate * 0.35)).high * Math.exp(-t * 9) * 0.34); },
  tom: (rate) => { let p = 0; return fill(0.5, rate, (t) => { p += (92 + 60 * Math.exp(-t * 18)) / rate; return Math.sin(TAU * p) * Math.exp(-t * 7) * 0.75; }); },
  shaker: (rate) => { const next = chance(15), f = filter(rate); return fill(0.1, rate, (t) => f(next() * 2 - 1, Math.min(6000, rate * 0.35), 1.5).band * Math.sin(Math.PI * Math.min(1, t / 0.1)) * 0.34); },
  cymbal: (rate) => { const next = chance(16), f = filter(rate); return fill(1.9, rate, (t) => f(next() * 2 - 1, Math.min(5200, rate * 0.35)).high * Math.exp(-t * 2.3) * shaped(t, 1.6, 0.003, 0.3) * 0.36); },
};

/** `long`: how long the sound goes on. The short ones stop by themselves. */
const NOISE: Record<Noise, (long: number, pitch: number, rate: number) => Float32Array> = {
  wind: (long, pitch, rate) => { const next = chance(21), a = filter(rate), b = filter(rate); return fill(long, rate, (t) => { const gust = 0.5 + 0.3 * Math.sin(t * 0.7) + 0.2 * Math.sin(t * 1.9 + 1), x = next() * 2 - 1; return (a(x, (240 + 420 * gust) * pitch, 2.2).band * 0.75 + b(x, 150 * pitch).low * 0.7) * (0.25 + 0.75 * gust) * 0.8; }); },
  rain: (long, pitch, rate) => { const next = chance(22), a = filter(rate); let drop = 0; return fill(long, rate, () => { if (next() < 140 / rate) drop = 0.5 + next() * 0.5; drop *= 1 - 700 / rate; return a((next() * 2 - 1) * (0.32 + drop), 3200 * pitch, 0.6).band * 0.6; }); },
  water: (long, pitch, rate) => {
    const next = chance(23), bed = chance(123), a = filter(rate), out = fill(long, rate, (t) => a(bed() * 2 - 1, (500 + 180 * Math.sin(t * 2.3)) * pitch, 1.2).band * 0.16);
    for (let t = 0; t < long; t += 0.02 + next() * 0.09) { const hz = (380 + next() * 900) * pitch, loud = 0.05 + next() * 0.14; put(out, fill(0.07, rate, (x) => Math.sin(TAU * hz * x * (1 + x * 6)) * Math.sin(Math.PI * x / 0.07)), t, loud, rate); }
    return out;
  },
  fire: (long, pitch, rate) => {
    const next = chance(24), bed = chance(124), a = filter(rate), out = fill(long, rate, (t) => a(bed() * 2 - 1, 260 * pitch).low * (0.5 + 0.2 * Math.sin(t * 5) + 0.15 * Math.sin(t * 8.3)) * 0.5);
    for (let t = 0; t < long; t += -Math.log(1 - next()) / 11) { const down = 300 + next() * 900, f = filter(rate); put(out, fill(0.02, rate, (x) => f(next() * 2 - 1, (1200 + down * 3) * pitch, 2).band * Math.exp(-x * down)), t, 0.15 + next() ** 3 * 0.7, rate); }
    return out;
  },
  hum: (long, pitch, rate) => fill(long, rate, (t) => (Math.sin(TAU * 55 * pitch * t) + 0.6 * Math.sin(TAU * 110.4 * pitch * t) + 0.25 * Math.sin(TAU * 165 * pitch * t + Math.sin(t))) * (0.8 + 0.2 * Math.sin(t * 1.3)) * 0.28),
  birds: (long, pitch, rate) => {
    const next = chance(26), out = new Float32Array(Math.ceil(long * rate));
    for (let t = 0.1; t < long; t += 0.5 + next() * 1.3) { const hz = (2300 + next() * 1500) * pitch, times = 2 + Math.floor(next() * 4), loud = 0.1 + next() * 0.16; for (let i = 0; i < times; i++) { let p = 0; put(out, fill(0.08, rate, (x) => { p += hz * (1 + 0.22 * Math.sin(x * 60 + i)) / rate; return Math.sin(TAU * p) * Math.sin(Math.PI * x / 0.08) ** 2; }), t + i * 0.12, loud, rate); } }
    return out;
  },
  steps: (long, pitch, rate) => {
    const next = chance(27), out = new Float32Array(Math.ceil(long * rate));
    for (let t = 0.02, i = 0; t < long; t += 0.54 / Math.sqrt(pitch), i++) { const f = filter(rate); put(out, fill(0.16, rate, (x) => f(next() * 2 - 1, (i % 2 ? 420 : 340) * pitch, 1).low * (Math.exp(-x * 45) + 0.35 * Math.exp(-Math.abs(x - 0.07) * 90)) * 3), t, 0.55 + next() * 0.15, rate); }
    return out;
  },
  heart: (long, pitch, rate) => { const out = new Float32Array(Math.ceil(long * rate)), beat = fill(0.2, rate, (x) => Math.sin(TAU * (48 + 26 * Math.exp(-x * 30)) * x) * Math.exp(-x * 17)); for (let t = 0; t < long; t += 0.95 / pitch) { put(out, beat, t, 1, rate); put(out, beat, t + 0.27 / pitch, 0.65, rate); } return out; },
  whoosh: (_long, pitch, rate) => { const next = chance(29), f = filter(rate); return fill(0.9, rate, (t) => { const x = t / 0.9; return f(next() * 2 - 1, (300 + 2600 * Math.sin(Math.PI * x ** 0.8)) * pitch, 1.8).band * Math.sin(Math.PI * x) ** 2 * 0.75; }); },
  riser: (long, pitch, rate) => { const next = chance(30), f = filter(rate); let p = 0; return fill(long, rate, (t) => { const x = t / long; p += 110 * pitch * 2 ** (x * 3) / rate; return (f(next() * 2 - 1, (300 + 5200 * x * x) * pitch, 2).band * 0.6 + saw(p, 0.02) * 0.1) * x * x; }); },
  boom: (_long, pitch, rate) => { const next = chance(31), f = filter(rate); let p = 0; return fill(2.2, rate, (t) => { p += (34 + 60 * Math.exp(-t * 9)) * pitch / rate; return (Math.sin(TAU * p) * Math.exp(-t * 2) + f(next() * 2 - 1, 500 * Math.exp(-t * 4) + 60).low * Math.exp(-t * 4) * 0.7) * shaped(t, 1.8, 0.002, 0.4) * 0.85; }); },
  hit: (_long, pitch, rate) => { const next = chance(32), f = filter(rate); return fill(0.3, rate, (t) => (f(next() * 2 - 1, 900 * pitch, 1).band * Math.exp(-t * 40) * 1.3 + Math.sin(TAU * 120 * pitch * t) * Math.exp(-t * 20) * 0.6) * 0.9); },
  click: (_long, pitch, rate) => fill(0.05, rate, (t) => (Math.sin(TAU * 1900 * pitch * t) * Math.exp(-t * 180) + Math.sin(TAU * 700 * pitch * t) * Math.exp(-t * 120) * 0.5) * 0.6),
  chime: (_long, pitch, rate) => { const out = new Float32Array(Math.ceil(2.8 * rate)); for (const [i, hz] of [1046.5, 1318.5, 1568, 2093].entries()) put(out, VOICES.bell(hz * pitch, 1, rate), i * 0.09, 0.5, rate); return out; },
  drop: (_long, pitch, rate) => { let p = 0; return fill(0.16, rate, (t) => { p += (500 + 1500 * (t / 0.16) ** 2) * pitch / rate; return Math.sin(TAU * p) * Math.exp(-t * 22) * Math.min(1, t * 400) * 0.6; }); },
};
/** Puts one sound in a longer one. */
function put(out: Float32Array, sound: Float32Array, at: number, loud: number, rate: number) {
  const from = Math.round(at * rate);
  for (let i = Math.max(0, -from); i < sound.length && from + i < out.length; i++) out[from + i]! += sound[i]! * loud;
}

/** The notes of a clip over its own seconds, with those that began before it and still sound. */
function music(c: MusicClip, instrument: Instrument, tempo: number, rate: number, made: Map<string, Float32Array>): Float32Array {
  const out = new Float32Array(Math.ceil((c.to - c.from) * rate)), beat = 60 / tempo, all = readNotes(c.notes, instrument === 'drums'), end = c.skip + c.to - c.from;
  const sound = (what: string, long: number) => {
    const key = instrument === 'drums' ? what : `${what} ${long}`;
    let s = made.get(key);
    if (!s) { s = instrument === 'drums' ? DRUM[what as (typeof DRUMS)[number]](rate) : VOICES[instrument](pitchOf(what), long * beat, rate); made.set(key, s); }
    return s;
  };
  // rounds that stopped sounding before it starts are left out
  const tail = Math.max(0, ...all.map((n) => n.at + n.long)) * beat + 8, first = c.every ? Math.max(0, Math.floor((c.skip - tail) / (c.every * beat))) : 0;
  for (let round = first; round * c.every * beat < end && (round === 0 || c.every); round++) {
    for (const n of all) {
      if (c.every && n.at >= c.every) continue;
      const at = (n.at + round * c.every) * beat;
      if (at >= end) continue;
      for (const what of n.what) { const s = sound(what, n.long); if (at + s.length / rate > c.skip) put(out, s, at - c.skip, n.loud ** 1.5, rate); }
    }
  }
  return out;
}
const SHORT_FADE = 0.004;
/** Files of the person's own, as one row of samples at the asked rate. */
export type Files = ReadonlyMap<string, Float32Array>;

/** One track over the whole length, before its loudness and side. */
export function trackSound(t: Track, reel: Pick<Reel, 'long' | 'tempo'>, rate: number, files: Files = new Map()): Float32Array {
  const out = new Float32Array(Math.ceil(reel.long * rate)), made = new Map<string, Float32Array>();
  if (t.kind === 'title') return out;
  for (const c of t.clips) {
    const long = c.to - c.from;
    let s: Float32Array | undefined;
    if (c.file) s = files.get(c.file)?.subarray(Math.round(c.skip * rate), Math.round((c.skip + long) * rate));
    else if (t.kind === 'music') s = music(c as MusicClip, t.instrument, reel.tempo, rate, made);
    else if (t.kind === 'sound') {
      const x = c as SoundClip, whole = Math.max(x.whole ?? 0, c.skip + long), key = `${x.sound} ${x.pitch} ${whole}`, all = made.get(key) ?? NOISE[x.sound!](whole, x.pitch, rate);
      made.set(key, all);
      s = all.subarray(Math.round(c.skip * rate), Math.round((c.skip + long) * rate));
    }
    if (!s) continue;
    const from = Math.round(c.from * rate), n = Math.round(long * rate), rise = Math.max(1, Math.max(SHORT_FADE, c.fadeIn) * rate), fall = Math.max(1, Math.max(SHORT_FADE, c.fadeOut) * rate);
    for (let i = 0; i < s.length && i < n && from + i < out.length; i++) out[from + i]! += s[i]! * c.loud * Math.min(1, i / rise, (n - i) / fall);
  }
  return t.room > 0 ? echo(out, t.room, rate) : out;
}
/** The room it is played in: many small echoes that die out. */
function echo(dry: Float32Array, room: number, rate: number): Float32Array {
  const out = new Float32Array(dry.length), wet = new Float32Array(dry.length);
  for (const [ms, i] of [[29.7, 0], [37.1, 1], [41.1, 2], [43.7, 3]] as const) {
    const line = new Float32Array(Math.round((ms * rate) / 1000)), keep = 0.001 ** (ms / 1000 / (0.8 + room * 2.2));
    for (let n = 0, at = 0, soft = 0; n < dry.length; n++, at = (at + 1) % line.length) { const x = line[at]!; soft += 0.55 * (x - soft); line[at] = dry[n]! + soft * keep; wet[n]! += i % 2 ? -x : x; }
  }
  for (const ms of [5, 1.7]) { const line = new Float32Array(Math.round((ms * rate) / 1000)); for (let n = 0, at = 0; n < wet.length; n++, at = (at + 1) % line.length) { const x = line[at]!, y = wet[n]! - 0.7 * x; line[at] = y; wet[n] = x + 0.7 * y; } }
  for (let n = 0; n < out.length; n++) out[n] = dry[n]! * (1 - room * 0.3) + wet[n]! * room * 0.28;
  return out;
}

/** All tracks together, for two ears. Above a certain loudness it bends instead of breaking. */
export function mix(tracks: { sound: Float32Array; loud: number; side: number }[], length: number): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length), right = new Float32Array(length);
  for (const { sound, loud, side } of tracks) {
    const l = loud * Math.cos(((side + 1) * Math.PI) / 4) * Math.SQRT2 * 0.6, r = loud * Math.sin(((side + 1) * Math.PI) / 4) * Math.SQRT2 * 0.6;
    for (let i = 0; i < length && i < sound.length; i++) { left[i]! += sound[i]! * l; right[i]! += sound[i]! * r; }
  }
  for (const ear of [left, right]) for (let i = 0; i < length; i++) { const x = ear[i]!, a = Math.abs(x); if (a > 0.7) ear[i] = Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); }
  return { left, right };
}

/** How loud it is in each of so many pieces: the highest point, from 0 to 1. */
export function peaks(sound: Float32Array, points: number): number[] {
  const out = Array<number>(points).fill(0), each = sound.length / points;
  for (let i = 0; i < sound.length; i++) { const p = Math.min(points - 1, Math.floor(i / each)), a = Math.abs(sound[i]!); if (a > out[p]!) out[p] = a; }
  return out.map((x) => Math.round(Math.min(1, x) * 1000) / 1000);
}
export const strength = (s: Float32Array) => { let n = 0; for (const x of s) n += x * x; return Math.sqrt(n / Math.max(1, s.length)); };

/** What an agent, which can't hear, gets told about its sound: how loud each track is over time, and what is wrong. The program can do other things between two tracks. */
export async function heard(reel: Reel): Promise<string> {
  const rate = 11025, step = Math.max(1, Math.ceil(reel.long / 12)), tracks = reel.tracks.filter((t) => t.kind === 'music' || t.kind === 'sound');
  if (!tracks.length) return 'It has no sound yet.';
  const made: { t: (typeof tracks)[number]; sound: Float32Array; loud: number; side: number }[] = [];
  for (const t of tracks) { made.push({ t, sound: trackSound(t, reel, rate), loud: t.on ? t.loud : 0, side: t.side }); await new Promise((go) => setTimeout(go)); }
  const level = (s: Float32Array, loud: number, i: number) => strength(s.subarray(i * step * rate, (i + 1) * step * rate)) * loud * 0.6;
  const db = (x: number) => (x < 0.001 ? '--' : String(Math.round(20 * Math.log10(x))));
  const cells = Array.from({ length: Math.ceil(reel.long / step) }, (_, i) => i);
  const { left, right } = mix(made, Math.ceil(reel.long * rate));
  const bent = [left, right].reduce((n, e) => n + e.reduce((m, x) => m + (Math.abs(x) > 0.85 ? 1 : 0), 0), 0) / (left.length * 2);
  const said = [`How loud it is, in dB, for each ${step} s from 0:00 (-- is silent, -30 soft, -18 normal, -10 very loud):`, ...made.map(({ t, sound, loud }) => `${t.name}: ${cells.map((i) => db(level(sound, loud, i))).join(' ')}`), `Together: ${cells.map((i) => db(Math.max(...[left, right].map((ear) => strength(ear.subarray(i * step * rate, (i + 1) * step * rate)))))).join(' ')}`];
  if (bent > 0.002) said.push('Together it is too loud in places and gets distorted: make the loudest tracks softer.');
  for (const { t, sound } of made) if (t.clips.some((c) => c.file)) said.push(`${t.name} holds a recording of the person, which is not measured here.`); else if (strength(sound) < 0.001) said.push(`${t.name} can't be heard at all.`);
  const quiet = cells.filter((i) => made.every((m) => level(m.sound, m.loud, i) < 0.001) && !made.some((m) => m.t.clips.some((c) => c.file)));
  if (quiet.length) said.push(`Nothing sounds from ${quiet.map((i) => clock(i * step)).join(', ')}.`);
  return said.join('\n');
}

/** A sound file that plays everywhere. */
export function wav(left: Float32Array, right: Float32Array, rate: number): Uint8Array {
  const out = new DataView(new ArrayBuffer(44 + left.length * 4)), text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); out.setUint32(4, 36 + left.length * 4, true); text(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); text(36, 'data'); out.setUint32(40, left.length * 4, true);
  for (let i = 0; i < left.length; i++) for (const [e, ear] of [left, right].entries()) out.setInt16(44 + i * 4 + e * 2, Math.round(Math.max(-1, Math.min(1, ear[i]!)) * 32767), true);
  return new Uint8Array(out.buffer);
}
