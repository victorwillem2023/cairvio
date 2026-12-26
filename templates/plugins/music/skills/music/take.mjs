#!/usr/bin/env node
// Gives a finished sound from another program its place in the game: node take.mjs sounds/theme.wav made.wav --from FL Studio
// Whatever plays the name keeps working. What the person made or changed is never written over without their word.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { make } from './tune.mjs';

const KINDS = ['wav', 'ogg', 'mp3'], NAME = /^([a-z][a-z0-9_]{0,59})\.(wav|ogg|mp3)$/, LARGEST = 200 << 20;
const print = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => { try { const v = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };

/** What stands in a WAV file, and how loud its loudest moment is. `loops`: it says itself that it repeats. */
export function readWav(b) {
  if (b.length < 12 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw Error('This is no WAV file.');
  let fmt = null, data = null, loops = false;
  for (let at = 12; at + 8 <= b.length;) {
    const id = b.toString('latin1', at, at + 4), size = b.readUInt32LE(at + 4), body = b.subarray(at + 8, at + 8 + size);
    if (id === 'fmt ' && body.length >= 16) {
      const code = body.readUInt16LE(0);
      fmt = { code: code === 0xfffe && body.length >= 26 ? body.readUInt16LE(24) : code, channels: body.readUInt16LE(2), rate: body.readUInt32LE(4), frame: body.readUInt16LE(12), bits: body.readUInt16LE(14) };
    } else if (id === 'data') data = body;
    else if (id === 'smpl' && body.length >= 36) loops = body.readUInt32LE(28) > 0;
    at += 8 + size + size % 2;
  }
  const read = fmt && { '1/16': [2, (d, i) => d.readInt16LE(i) / 32768], '1/24': [3, (d, i) => d.readIntLE(i, 3) / 8388608], '1/32': [4, (d, i) => d.readInt32LE(i) / 2147483648], '3/32': [4, (d, i) => d.readFloatLE(i)] }[`${fmt.code}/${fmt.bits}`];
  if (!data || !read || !fmt.rate || fmt.frame !== read[0] * fmt.channels) throw Error('This WAV file is of a kind that games may not play. Export it as 16 or 24 bit.');
  const frames = Math.floor(data.length / fmt.frame);
  let peak = 0;
  for (let i = 0; i < frames * fmt.channels; i++) peak = Math.max(peak, Math.abs(read[1](data, i * read[0])));
  return { ...fmt, frames, seconds: frames / fmt.rate, peak, loops };
}

/** The same file, which now says itself that it repeats from its end to its start. */
export function looping(b, { rate, frames }) {
  const pad = b.length % 2, tail = Buffer.alloc(68), out = Buffer.concat([b, Buffer.alloc(pad), tail]), at = b.length + pad;
  out.write('smpl', at, 'latin1'); out.writeUInt32LE(60, at + 4); out.writeUInt32LE(Math.round(1e9 / rate), at + 16); out.writeUInt32LE(60, at + 20); out.writeUInt32LE(1, at + 36); out.writeUInt32LE(frames - 1, at + 56);
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}

/** Whether these notes still sound like this file, so nobody changed it since it was made with code. */
async function sketch(song, there) {
  const { made, ...notes } = song;
  if (typeof made === 'string') {
    // the window writes the mark over what a song is made of, in this order
    const track = t => Object.fromEntries(['sound', 'volume', 'slide', 'role', 'pan', 'name', 'notes'].filter(k => t[k] !== undefined).map(k => [k, t[k]]));
    const plain = Object.fromEntries(['bpm', 'loop', 'loud', 'bar', 'feel', 'room', 'tracks'].filter(k => notes[k] !== undefined).map(k => [k, k === 'tracks' ? notes.tracks.map(track) : notes[k]]));
    if (createHash('sha256').update(JSON.stringify(plain)).update(there).digest('hex') === made) return true;
  }
  try { return Buffer.from((await make(notes)).wav).equals(there); } catch { return false; }
}
/** Whether git can bring this file back as it is now. */
function safe(file) {
  const git = (...a) => execFileSync('git', ['-C', dirname(file), ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try { git('ls-files', '--error-unmatch', '--', basename(file)); return git('status', '--porcelain', '--', basename(file)).trim() === ''; } catch { return false; }
}

/**
 * Puts `from` at `to`. `by`: the program; `project`: its own file, so it can be changed there later. `loop`: it repeats.
 * `replace`: the person said that their own file there may go; even then only when git still has it.
 */
export async function take(to, from, { by, project, loop = false, replace = false } = {}) {
  const [, name, kind] = NAME.exec(basename(to)) ?? [];
  if (!name || name === 'none' || name === 'same') throw Error('The place should be sounds/<name>.wav, with small letters, digits and _ in the name.');
  if (!by) throw Error('Say which program made it, with --from.');
  const dir = dirname(resolve(to)), here = join(dir, `${name}.${kind}`), notes = join(dir, `${name}.json`), card = join(dir, `${name}.from.json`);
  if (!from.toLowerCase().endsWith(`.${kind}`)) throw Error(`The new file should be a .${kind} too, because the game looks for that one.`);
  if (lstatSync(from).size > LARGEST) throw Error('This file is over 200 MB. Was it exported the right way?');
  let bytes = readFileSync(from), wav = null;
  if (kind === 'wav') {
    wav = readWav(bytes);
    if (!wav.frames || wav.peak < 0.001) throw Error('There is nothing to hear in this file, so it stays out of the game.');
    if (loop && !wav.loops) bytes = looping(bytes, wav);
  } else if (!(kind === 'ogg' ? bytes.toString('latin1', 0, 4) === 'OggS' : bytes.toString('latin1', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))) throw Error(`This is no ${kind} file.`);
  for (const k of KINDS) if (k !== kind && existsSync(join(dir, `${name}.${k}`))) throw Error(`There is a ${name}.${k} already, and one name is one sound. Make this one a .${k}, or ask the person which one stays.`);
  for (const f of [here, notes, card]) if (lstatSync(f, { throwIfNoEntry: false })?.isFile() === false) throw Error(`${basename(f)} is no ordinary file.`);
  const old = json(card), song = json(notes);
  if (existsSync(notes) && !Array.isArray(song?.tracks)) throw Error(`${name}.json holds something else than notes, so it stays. Give the sound another name.`);
  if (existsSync(here)) {
    const there = readFileSync(here), ours = song ? await sketch(song, there) : old?.print === print(there);
    if (!ours && !replace) throw Error(`${name}.${kind} is the person's own, or somebody changed it. Ask them first; after their yes, add --replace.`);
    if (!ours && !safe(here)) throw Error(`${name}.${kind} isn't saved in git as it is now, so it would be lost. Commit it first.`);
  }
  mkdirSync(dir, { recursive: true });
  // the notes of the sketch go along on the card: they are still what the sound was meant to be
  const says = { by, ...(project ? { project: relative(dir, resolve(project)).replaceAll('\\', '/') } : {}), ...(song || old?.sketch ? { sketch: song ?? old.sketch } : {}), print: print(bytes) };
  writeFileSync(`${here}.next`, bytes); writeFileSync(`${card}.next`, `${JSON.stringify(says, null, 2)}\n`);
  renameSync(`${here}.next`, here); renameSync(`${card}.next`, card);
  if (song) rmSync(notes);
  const hints = [];
  if (wav) {
    if (wav.peak >= 0.999) hints.push('Its loudest moment is at the very top, so it may crackle.');
    if (wav.peak < 0.1) hints.push('It is very soft.');
  }
  return { file: here, seconds: wav?.seconds, sketch: Boolean(song), hints };
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2), [to, from] = args, after = k => { const i = args.indexOf(k), end = args.findIndex((a, j) => j > i && a.startsWith('--')); return i < 0 ? undefined : args.slice(i + 1, end < 0 ? undefined : end).join(' ') || undefined; };
  try {
    if (!to || !from || to.startsWith('--') || from.startsWith('--')) throw Error('Use it like this: node take.mjs sounds/theme.wav made.wav --from FL Studio --project music/theme.flp --loop');
    const t = await take(to, from, { by: after('--from'), project: after('--project'), loop: args.includes('--loop'), replace: args.includes('--replace') });
    console.log(`${t.file} is now the finished one${t.seconds ? `, ${t.seconds.toFixed(1)} seconds` : ''}.${t.sketch ? ' The notes of the sketch are kept beside it.' : ''}${t.hints.map(h => ` ${h}`).join('')}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
