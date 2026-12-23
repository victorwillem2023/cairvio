#!/usr/bin/env node
// Turns notes into sound: node tune.mjs song.json song.wav. What a song looks like stands in SKILL.md.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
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

function pitch(name, where) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw Error(`${where}: "${name}" is no note. Write it like A4, C#5 or Bb3.`);
  return 440 * 2 ** ((STEPS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12 - 9) / 12);
}

/** The notes of a track: `at` and `long` in beats. */
export function notesOf(track, where) {
  if (!Object.hasOwn(SOUNDS, track.sound)) throw Error(`${where}: there is no sound "${track.sound}". There are ${Object.keys(SOUNDS).join(', ')}.`);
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

/** The whole song as numbers from -1 to 1, and how many beats each track has. */
export function play(song) {
  const { bpm = 120, loop = false, tracks } = song ?? {};
  if (!(bpm >= 20 && bpm <= 400)) throw Error('"bpm" should be from 20 to 400.');
  if (!Array.isArray(tracks) || !tracks.length) throw Error('The song needs "tracks", with at least one.');
  const read = tracks.map((t, i) => ({ ...t, ...notesOf(t, `track ${i + 1}`) })), beat = 60 / bpm;
  const seconds = Math.max(...read.map((t) => t.beats)) * beat;
  if (!(seconds > 0) || seconds > MOST) throw Error(`The song should have notes, and take at most ${MOST / 60} minutes.`);
  const size = Math.round(seconds * RATE), out = new Float32Array(loop ? size : size + Math.round(1.5 * RATE)), hiss = noise();
  for (const t of read) {
    const { volume = 0.7, slide = 0 } = t;
    if (![volume, slide].every(Number.isFinite)) throw Error('"volume" and "slide" should be numbers.');
    for (const n of t.notes) {
      const s = n.drum ? drum(n.drum, hiss) : tone(n.hz, n.long * beat, SOUNDS[t.sound], slide), from = Math.round(n.at * beat * RATE);
      for (let i = 0; i < s.length; i++) {
        // what rings on past the end of a song that repeats, sounds at its start
        const to = loop ? (from + i) % size : from + i;
        if (to < out.length) out[to] += s[i] * volume;
      }
    }
  }
  let loudest = 0;
  for (const v of out) loudest = Math.max(loudest, Math.abs(v));
  if (loudest) for (let i = 0; i < out.length; i++) out[i] *= 0.89 / loudest;
  return { sound: out, beats: read.map((t) => Math.round(t.beats * 1000) / 1000) };
}

export function wav(sound) {
  const b = Buffer.alloc(44 + sound.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + sound.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(sound.length * 2, 40);
  sound.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
  return b;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [from, to] = process.argv.slice(2);
  try {
    if (!from || !to?.endsWith('.wav')) throw Error('Use it like this: node tune.mjs song.json song.wav');
    const song = JSON.parse(readFileSync(from, 'utf8').replace(/^\uFEFF/, '')), { sound, beats } = play(song);
    writeFileSync(to, wav(sound));
    console.log(`Made ${to}: ${(sound.length / RATE).toFixed(1)} seconds. Beats of each track: ${beats.join(', ')}.${song.loop && new Set(beats).size > 1 ? ' They differ, so a shorter track is silent at the end before it repeats.' : ''}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
