#!/usr/bin/env node
// Turns notes into sound: node tune.mjs song.json song.wav. What a song looks like stands in SKILL.md.
// The computer tones and the sounds of nature are made here. A song for recorded instruments is played by band.mjs.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const RATE = 44100, MOST = 600;
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const DRUMS = ['kick', 'snare', 'hat'];
const turn = Math.PI * 2;
/** `in`: seconds until it is at its loudest. `ring`: seconds it sounds on after its time. `fade`: how fast it dies away; 0 holds. */
const SOUNDS = {
  square: { in: 0.004, ring: 0.05, fade: 1.2, wave: p => (p % 1 < 0.5 ? 0.5 : -0.5) },
  triangle: { in: 0.004, ring: 0.06, fade: 0.8, wave: p => 1 - 4 * Math.abs((p % 1) - 0.5) },
  saw: { in: 0.01, ring: 0.08, fade: 0.8, wave: p => (p % 1) - 0.5 },
  soft: { in: 0.12, ring: 0.5, fade: 0, wave: p => 0.7 * Math.sin(turn * p) + 0.2 * Math.sin(turn * 2 * p) + 0.1 * Math.sin(turn * 3 * p) },
  pluck: { in: 0.002, ring: 0.6, fade: 4, wave: p => 0.6 * Math.sin(turn * p) + 0.3 * Math.sin(turn * 2 * p) + 0.15 * Math.sin(turn * 4 * p) },
  bell: { in: 0.002, ring: 1.4, fade: 3, wave: p => 0.6 * Math.sin(turn * p) + 0.3 * Math.sin(turn * 2.76 * p) + 0.15 * Math.sin(turn * 5.4 * p) },
  bass: { in: 0.006, ring: 0.08, fade: 1.5, wave: p => 0.8 * Math.sin(turn * p) + 0.25 * Math.sin(turn * 2 * p) },
  drums: null,
};
/** Lets through what is below, around or above a height. `narrow`: how much of the rest stays out. */
function sieve(narrow) {
  let low = 0, band = 0;
  return (x, hz) => {
    const g = Math.tan(Math.PI * Math.min(hz, RATE * 0.45) / RATE), high = (x - (g + 1 / narrow) * band - low) / (1 + g * (g + 1 / narrow)), b = g * high + band, l = g * b + low;
    band = g * high + b; low = g * b + l;
    return { low: l, band: b, high };
  };
}
/** Comes in and goes out so that the end of one and the start of the next are together as loud as the middle. */
const held = (t, seconds, edge) => Math.sin(Math.PI / 2 * Math.min(1, t / edge)) * (t < seconds ? 1 : Math.cos(Math.PI / 2 * Math.min(1, (t - seconds) / edge)));
/** A wave runs out after its time, within what a song without a repeat keeps free at its end. */
const after = seconds => Math.min(1.5, seconds / 2);
const edgeOf = seconds => Math.min(0.25, seconds);
/** What has no notes. The note says how high it sounds. `ring`: how long it goes on after its time; `make` gives the sound at a time, `f` the height by then. */
const NOISES = {
  wind: { ring: edgeOf, make: (seconds, hiss) => { const s = sieve(4); return (t, f) => s(hiss(), f * (1 + 0.2 * Math.sin(2.1 * t))).band * (0.7 + 0.3 * Math.sin(1.3 * t + 1)) * held(t, seconds, edgeOf(seconds)); } },
  water: { ring: after, make: (seconds, hiss) => { const s = sieve(0.7); return (t, f) => { const p = t / (seconds + after(seconds)), up = p < 0.35 ? Math.sin(Math.PI / 2 * p / 0.35) ** 2 : Math.cos(Math.PI / 2 * (p - 0.35) / 0.65) ** 2; return s(hiss(), f * (0.6 + 2 * up)).low * up; }; } },
  rain: { ring: edgeOf, make: (seconds, hiss) => { const s = sieve(0.7), drop = { f: 0, loud: 0, phase: 0 }; return (t, f) => {
    if (hiss() > 1 - 90 / RATE) Object.assign(drop, { f: f * (3 + 2 * hiss()), loud: 0.5 + 0.4 * hiss(), phase: 0 });
    drop.phase += drop.f / RATE; drop.loud *= 0.997;
    return (s(hiss(), f * 8).band * 0.4 + Math.sin(turn * drop.phase) * drop.loud * 0.6) * held(t, seconds, edgeOf(seconds));
  }; } },
  thunder: { ring: () => 1.5, make: (seconds, hiss) => { const s = sieve(0.7), roll = sieve(0.7); return (t, f) => s(hiss(), f).low * (0.25 + 12 * Math.abs(roll(hiss(), 3).low)) * Math.min(1, t / 0.04) * Math.max(0, 1 - t / (seconds + 1.5)) ** 1.5; } },
  creak: { ring: () => 0.1, make: (seconds, hiss) => { const s = sieve(9); let phase = 1, step = 1; return (t, f) => {
    phase += f * step / RATE; const slip = phase >= 1; if (slip) { phase -= 1; step = 1 + 0.25 * hiss(); }
    return s(slip ? 20 : 0, f * 7).band * Math.min(1, t / 0.03) * Math.max(0, 1 - Math.max(0, t - seconds) / 0.1);
  }; } },
  wood: { ring: () => 0.3, make: (seconds, hiss) => { let phase = 0; return (t, f) => { phase += f * (1 + 0.4 * Math.exp(-t * 60)) / RATE; return Math.sin(turn * phase) * Math.exp(-t * 24) + 0.4 * Math.sin(turn * 2.4 * phase) * Math.exp(-t * 45) + 0.4 * hiss() * Math.exp(-t * 300); }; } },
  crack: { ring: () => 0.4, make: (seconds, hiss) => { const s = sieve(0.8); let phase = 0, snap = 1; return (t, f) => {
    if (t < 0.25 && hiss() > 1 - 50 / RATE) snap = Math.max(snap, 0.7 - 2 * t);
    snap *= 0.9988; phase += f / RATE;
    return s(hiss(), f * 12 * Math.exp(-t * 4) + f).band * snap * 1.6 + Math.sin(turn * phase) * Math.exp(-t * 16) * 0.7;
  }; } },
};
const ALL = [...Object.keys(SOUNDS), ...Object.keys(NOISES)];

function pitch(name, where) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw Error(`${where}: "${name}" is no note. Write it like A4, C#5 or Bb3.`);
  return 440 * 2 ** ((STEPS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12 - 9) / 12);
}

/** The notes of a track: `at` and `long` in beats. */
export function notesOf(track, where) {
  if (!ALL.includes(track.sound)) throw Error(`${where}: there is no sound "${track.sound}". There are ${ALL.join(', ')}.`);
  if (typeof track.notes !== 'string') throw Error(`${where}: "notes" should be text, like "A4:1 C5:1".`);
  let at = 0;
  const notes = track.notes.split(/[\s|]+/).filter(Boolean).flatMap((word) => {
    const [names, beats = '1'] = word.split(':'), long = Number(beats), from = at;
    if (!(long > 0)) throw Error(`${where}: "${word}" needs a length above 0, like A4:1.`);
    at += long;
    return names === '-' ? [] : names.split('+').map((n) => {
      if (track.sound !== 'drums') return { at: from, long, hz: pitch(n, where) };
      if (!DRUMS.includes(n)) throw Error(`${where}: "${n}" is no drum. There are ${DRUMS.join(', ')}.`);
      return { at: from, long, drum: n };
    });
  });
  return { notes, beats: at };
}

/** The same noise every time, so the same song gives the same file. */
function noise() { let s = 0x2f6e2b1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 0x80000000 - 1; }; }

function drum(kind, hiss) {
  const long = { kick: 0.3, snare: 0.2, hat: 0.06 }[kind], out = new Float32Array(Math.round(long * RATE));
  let was = 0, phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, left = 1 - i / out.length, h = hiss();
    if (kind === 'kick') { phase += (45 + 110 * Math.exp(-t * 30)) / RATE; out[i] = Math.sin(turn * phase) * left ** 2; }
    else if (kind === 'snare') out[i] = (0.5 * h + 0.4 * Math.sin(turn * 185 * t)) * left ** 3;
    else out[i] = 0.4 * (h - was) * left ** 2;
    was = h;
  }
  return out;
}

function tone(hz, seconds, how, slide) {
  const out = new Float32Array(Math.round((seconds + how.ring) * RATE));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    phase += (hz * 2 ** ((slide * Math.min(1, t / seconds)) / 12)) / RATE;
    out[i] = how.wave(phase) * Math.min(1, t / how.in) * Math.exp(-how.fade * t) * (t < seconds ? 1 : Math.max(0, 1 - (t - seconds) / how.ring) ** 2);
  }
  return out;
}

function nature(hz, seconds, how, slide, hiss) {
  const out = new Float32Array(Math.round((seconds + how.ring(seconds)) * RATE)), at = how.make(seconds, hiss);
  let loudest = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] = at(t, hz * 2 ** ((slide * Math.min(1, t / seconds)) / 12));
    loudest = Math.max(loudest, Math.abs(out[i]));
  }
  return loudest ? out.map(v => v * 0.7 / loudest) : out;
}

/** The whole song as numbers from -1 to 1, and how many beats each track has. */
export function play(song) {
  const { bpm = 120, loop = false, loud = 1, tracks } = song ?? {};
  if (!(bpm >= 20 && bpm <= 400)) throw Error('"bpm" should be from 20 to 400.');
  if (!(loud > 0 && loud <= 1)) throw Error('"loud" should be above 0, and at most 1.');
  if (!Array.isArray(tracks) || !tracks.length) throw Error('The song needs "tracks", with at least one.');
  const read = tracks.map((t, i) => ({ ...t, ...notesOf(t, `track ${i + 1}`) })), beat = 60 / bpm;
  const seconds = Math.max(...read.map((t) => t.beats)) * beat;
  if (!(seconds > 0) || seconds > MOST) throw Error(`The song should have notes, and take at most ${MOST / 60} minutes.`);
  const size = Math.round(seconds * RATE), out = new Float32Array(loop ? size : size + Math.round(1.5 * RATE)), hiss = noise();
  for (const t of read) {
    const { volume = 0.7, slide = 0 } = t;
    if (![volume, slide].every(Number.isFinite)) throw Error('"volume" and "slide" should be numbers.');
    for (const n of t.notes) {
      const s = n.drum ? drum(n.drum, hiss) : NOISES[t.sound] ? nature(n.hz, n.long * beat, NOISES[t.sound], slide, hiss) : tone(n.hz, n.long * beat, SOUNDS[t.sound], slide), from = Math.round(n.at * beat * RATE);
      for (let i = 0; i < s.length; i++) {
        // what rings on past the end of a song that repeats, sounds at its start
        const to = loop ? (from + i) % size : from + i;
        if (to < out.length) out[to] += s[i] * volume;
      }
    }
  }
  let loudest = 0;
  for (const v of out) loudest = Math.max(loudest, Math.abs(v));
  if (loudest) for (let i = 0; i < out.length; i++) out[i] *= 0.89 * loud / loudest;
  return { sound: out, beats: read.map((t) => Math.round(t.beats * 1000) / 1000) };
}

/** `loop`: the file says by itself that it repeats, so an engine such as Godot needs no setting for it. */
export function wav(sound, loop = false) {
  const end = 44 + sound.length * 2, b = Buffer.alloc(end + (loop ? 68 : 0));
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(sound.length * 2, 40);
  sound.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
  if (loop) { b.write('smpl', end); b.writeUInt32LE(60, end + 4); b.writeUInt32LE(Math.round(1e9 / RATE), end + 16); b.writeUInt32LE(60, end + 20); b.writeUInt32LE(1, end + 36); b.writeUInt32LE(sound.length - 1, end + 56); }
  return b;
}

/** Whether a song asks for recorded instruments. One with only the sounds above stays exactly as it was. */
const recorded = song => Array.isArray(song?.tracks) && song.tracks.some(t => typeof t?.sound === 'string' && !ALL.includes(t.sound));
/** A song as a file, whoever plays it. With `most`, one of more seconds is refused before it costs time. `says`: what a script notices in it. */
export async function make(song, most = MOST) {
  const tooLong = seconds => { if (seconds > most) throw Error('This sound is too long.'); };
  if (recorded(song)) {
    const { check, playBand } = await import('./band.mjs'), { readInstruments } = await import('./instruments.mjs');
    tooLong(check(song).seconds);
    return { ...await playBand(song, readInstruments()), recorded: true };
  }
  const loop = song?.loop === true, beat = 60 / (song?.bpm ?? 120);
  if (Array.isArray(song?.tracks)) tooLong(Math.max(...song.tracks.map((t, i) => notesOf(t, `track ${i + 1}`).beats)) * beat);
  const { sound, beats } = play(song);
  const says = loop && new Set(beats).size > 1 ? ['The tracks aren’t equally long, so a shorter one is silent at the end before it repeats.'] : [];
  return { wav: new Uint8Array(wav(sound, loop)), seconds: Math.max(...beats) * beat, beats, silent: !sound.some(v => v), says, recorded: false };
}

// the window of Cairvio loads this file too, and what stands there is then no file
if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [from, to] = process.argv.slice(2);
  try {
    if (!from || !to?.endsWith('.wav')) throw Error('Use it like this: node tune.mjs song.json song.wav');
    const made = await make(JSON.parse(readFileSync(from, 'utf8').replace(/^\uFEFF/, '')));
    writeFileSync(to, made.wav);
    console.log(`Made ${to}: ${made.seconds.toFixed(1)} seconds. Beats of each track: ${made.beats.join(', ')}.${made.says.map(s => ` ${s}`).join('')}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
