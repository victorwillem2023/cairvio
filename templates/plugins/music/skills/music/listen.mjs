#!/usr/bin/env node
// Lets Gemini listen to a sound, with the person's own key, and says what it heard. Only the sound and the words you give go to Google.
//   node listen.mjs sounds/theme.wav "What it should feel like"
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MODEL = 'gemini-3.8-flash', WHERE = 'https://generativelanguage.googleapis.com/v1beta/interactions';
/** What fits in one question, before it is written as text. */
const MOST = 14 << 20;
const KINDS = { wav: 'audio/wav', mp3: 'audio/mp3', ogg: 'audio/ogg' };

const keyFile = () => join(resolve(process.env.CAIRVIO_HOME || join(homedir(), '.cairvio')), 'keys', 'gemini');
const readKey = () => { if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim(); try { return readFileSync(keyFile(), 'utf8').trim(); } catch { return ''; } };
export const canListen = () => readKey() !== '';
/** Keeps the key for this person on this computer, outside every project. An empty one takes it away. */
export function keepKey(key) {
  const is = String(key ?? '').trim();
  if (!is) { rmSync(keyFile(), { force: true }); return; }
  if (!/^[\w.-]{20,200}$/.test(is)) throw Error('This doesn’t look like a key of Gemini. Copy all of it, without spaces.');
  mkdirSync(dirname(keyFile()), { recursive: true, mode: 0o700 });
  writeFileSync(`${keyFile()}.next`, is, { mode: 0o600 });
  renameSync(`${keyFile()}.next`, keyFile());
}

/** Gemini hears one channel, so a WAV goes there as one, at half the rate. That is a quarter of the size. */
export function smaller(file) {
  if (file.toString('latin1', 0, 4) !== 'RIFF') return file;
  let fmt = -1, data = -1, size = 0;
  for (let at = 12; at + 8 <= file.length;) {
    const id = file.toString('latin1', at, at + 4), long = file.readUInt32LE(at + 4);
    if (id === 'fmt ') fmt = at + 8;
    if (id === 'data') { data = at + 8; size = Math.min(long, file.length - data); break; }
    at += 8 + long + long % 2;
  }
  if (fmt < 0 || data < 0 || file.readUInt16LE(fmt) !== 1 || file.readUInt16LE(fmt + 14) !== 16) return file;
  const many = file.readUInt16LE(fmt + 2), rate = file.readUInt32LE(fmt + 4);
  if (rate % 2 || rate < 32000 || !many) return file;
  const step = many * 4, count = Math.floor(size / step), out = Buffer.alloc(44 + count * 2);
  out.write('RIFF', 0); out.writeUInt32LE(out.length - 8, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate / 2, 24); out.writeUInt32LE(rate, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = 0; k < many * 2; k++) sum += file.readInt16LE(data + i * step + k * 2);
    out.writeInt16LE(Math.round(sum / (many * 2)), 44 + i * 2);
  }
  return out;
}

const text = { type: 'string' };
const ANSWER = { type: 'object', required: ['hears', 'mood', 'good', 'change', 'fits'], properties: {
  hears: text, mood: text, good: text, fits: { type: 'string', enum: ['yes', 'partly', 'no', 'not asked'] },
  change: { type: 'array', items: { type: 'object', required: ['at', 'what'], properties: { at: { type: 'string', description: 'mm:ss, or empty for all of it' }, what: text } } },
} };
const question = wish => `Listen to this sound for a game. It was made with code by somebody who can't hear it, so say honestly what you hear, also when it is not good. It can repeat without an end.
"hears": which instruments or things sound, and how it goes from start to end, in 1 to 3 sentences. "mood": in a few words. "good": what works best. "change": at most 4 points that would help most, each with its moment. Don't name exact notes or chords, unless something clearly clashes. ${wish ? `"fits": whether it is what the person wants. They want: ${JSON.stringify(wish)}. Answer in the language of that wish.` : '"fits": "not asked".'}`;

/** Gives what Gemini heard. `where` is only another one in a test. */
export async function listenTo(path, wish = '', where = WHERE) {
  const key = readKey(), kind = KINDS[/\.(\w+)$/.exec(path)?.[1]?.toLowerCase()];
  if (!key) throw Error('There is no key for Gemini on this computer yet. The person can give it on the Sounds page of Cairvio. Never ask for it in a talk.');
  if (!kind) throw Error('It can listen to a .wav, .mp3 or .ogg file.');
  const sound = smaller(readFileSync(path));
  if (sound.length > MOST) throw Error('This sound is too long to listen to in one go.');
  let answer;
  try {
    answer = await fetch(where, { method: 'POST', signal: AbortSignal.timeout(120_000), headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      // it isn't kept at Google for a next question
      body: JSON.stringify({ model: process.env.CAIRVIO_EAR_MODEL || MODEL, store: false, input: [{ type: 'text', text: question(String(wish).slice(0, 1000)) }, { type: 'audio', mime_type: kind, data: sound.toString('base64') }], response_format: { type: 'text', mime_type: 'application/json', schema: ANSWER } }) });
  } catch (e) { throw Error(e.name === 'TimeoutError' ? 'Gemini gave no answer in two minutes.' : 'Gemini couldn’t be reached. Is this computer online?'); }
  // a refusal comes in a list
  const said = [await answer.json().catch(() => null)].flat()[0];
  if (!answer.ok) {
    const why = String(said?.error?.message ?? '').replaceAll(key, '…').slice(0, 200);
    if (answer.status === 429) throw Error('Your key has reached its limit for now. Try again later, or look at your plan with Google.');
    if (answer.status === 401 || answer.status === 403 || /api key/i.test(why)) throw Error('Google doesn’t accept this key. Look at it on aistudio.google.com, and give it again.');
    throw Error(`Gemini couldn’t listen (${answer.status}). ${why}`.trim());
  }
  const words = (said?.steps ?? []).filter(s => s?.type === 'model_output').flatMap(s => s.content ?? []).filter(c => c?.type === 'text').map(c => c.text).join('');
  let is;
  try { is = JSON.parse(words); } catch { throw Error('Gemini’s answer couldn’t be read. Try it once more.'); }
  const say = (v, most) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
  return { hears: say(is.hears, 800), mood: say(is.mood, 200), good: say(is.good, 400), fits: ['yes', 'partly', 'no'].includes(is.fits) ? is.fits : '',
    change: (Array.isArray(is.change) ? is.change : []).slice(0, 4).map(c => ({ at: say(c?.at, 12), what: say(c?.what, 300) })).filter(c => c.what) };
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [path, ...wish] = process.argv.slice(2);
  try {
    if (!path) throw Error('Use it like this: node listen.mjs sounds/theme.wav "What it should feel like"');
    const h = await listenTo(path, wish.join(' '));
    console.log([`Gemini heard: ${h.hears}`, `Mood: ${h.mood}`, h.good && `Works: ${h.good}`, h.fits && `What was wanted: ${h.fits}`, ...h.change.map(c => `Change${c.at ? ` at ${c.at}` : ''}: ${c.what}`)].filter(Boolean).join('\n'));
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
