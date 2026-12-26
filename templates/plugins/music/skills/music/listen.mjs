#!/usr/bin/env node
// Lets another AI listen to a sound, with the person's own key, and says what it heard. Only the sound and the words you give leave this computer.
//   node listen.mjs sounds/theme.wav "What it should feel like"
//   node listen.mjs --with openai sounds/theme.wav "What it should feel like"
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** What fits in one question, before it is written as text. */
const MOST = 14 << 20;
const KINDS = { wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg' };

/** The AIs that can listen. The window reads this list, so another one is only added here. `ask` gives the address and the question, `said` takes the words out of an answer.
 *  `tried`: somebody heard a real answer from it with a real key. Until then the window says that nobody did. */
const EARS = [
  {
    id: 'gemini', title: 'Gemini', by: 'Google', page: 'https://aistudio.google.com/apikey', env: 'GEMINI_API_KEY', cost: 'About a cent for a sound.', tried: false,
    note: 'With a free key, Google may learn from what you send.',
    ask: ({ key, kind, sound, words }) => ({ url: 'https://generativelanguage.googleapis.com/v1beta/interactions', headers: { 'x-goog-api-key': key },
      body: { model: 'gemini-3.8-flash', store: false, input: [{ type: 'text', text: words }, { type: 'audio', mime_type: kind === 'audio/mpeg' ? 'audio/mp3' : kind, data: sound }], response_format: { type: 'text', mime_type: 'application/json', schema: ANSWER } } }),
    said: a => (a?.steps ?? []).filter(s => s?.type === 'model_output').flatMap(s => s.content ?? []).filter(c => c?.type === 'text').map(c => c.text).join(''),
  },
  {
    id: 'openai', title: 'GPT', by: 'OpenAI', page: 'https://platform.openai.com/api-keys', env: 'OPENAI_API_KEY', cost: 'A few cents for a sound.', tried: false,
    note: 'A ChatGPT subscription doesn’t pay for this. It needs a key with credit of its own.',
    ask: ({ key, kind, sound, words }) => ({ url: 'https://api.openai.com/v1/responses', headers: { authorization: `Bearer ${key}` },
      body: { model: 'gpt-6.3-astra', store: false, reasoning: { effort: 'low' }, max_output_tokens: 6000, input: [{ role: 'user', content: [{ type: 'input_audio', audio_url: `data:${kind};base64,${sound}` }, { type: 'input_text', text: words }] }], text: { format: { type: 'json_schema', name: 'heard', strict: true, schema: ANSWER } } } }),
    said: a => (a?.output ?? []).filter(o => o?.type === 'message').flatMap(o => o.content ?? []).filter(c => c?.type === 'output_text').map(c => c.text).join(''),
  },
];
const home = () => resolve(process.env.CAIRVIO_HOME || join(homedir(), '.cairvio'));
const earOf = id => { const e = EARS.find(x => x.id === id); if (!e) throw Error(`There is no listener “${id}”. There are ${EARS.map(x => x.id).join(' and ')}.`); return e; };
const keyFile = e => join(home(), 'keys', e.id), choiceFile = () => join(home(), 'listener');
const keyOf = e => { if (process.env[e.env]) return process.env[e.env].trim(); try { return readFileSync(keyFile(e), 'utf8').trim(); } catch { return ''; } };
const save = (file, text) => { mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); writeFileSync(`${file}.next`, text, { mode: 0o600 }); renameSync(`${file}.next`, file); };
/** The one the person chose, or else one that has a key. */
function chosen() {
  let was = '';
  try { was = readFileSync(choiceFile(), 'utf8').trim(); } catch { /* nobody chose yet */ }
  return EARS.find(e => e.id === was) ?? EARS.find(e => keyOf(e)) ?? EARS[0];
}
/** Everything the window shows. Never a key. */
export const listeners = () => ({ on: chosen().id, all: EARS.map(e => ({ id: e.id, title: e.title, by: e.by, page: e.page, cost: e.cost, note: e.note, tried: e.tried, has: keyOf(e) !== '' })) });
export function choose(id) { save(choiceFile(), earOf(id).id); return listeners(); }
/** Keeps the key for this person on this computer, outside every project. An empty one takes it away. */
export function keepKey(id, key) {
  const e = earOf(id), is = String(key ?? '').trim();
  if (!is) { rmSync(keyFile(e), { force: true }); return listeners(); }
  if (!/^[\w.-]{20,300}$/.test(is)) throw Error(`This doesn’t look like a key of ${e.by}. Copy all of it, without spaces.`);
  save(keyFile(e), is);
  return listeners();
}

/** These AIs hear one channel, so a WAV goes there as one, at half the rate. That is a quarter of the size. */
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
const ANSWER = { type: 'object', additionalProperties: false, required: ['hears', 'mood', 'good', 'change', 'fits'], properties: {
  hears: text, mood: text, good: text, fits: { type: 'string', enum: ['yes', 'partly', 'no', 'not asked'] },
  change: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['at', 'what'], properties: { at: { type: 'string', description: 'mm:ss, or empty for all of it' }, what: text } } },
} };
const question = wish => `Listen to this sound for a game. It was made with code by somebody who can't hear it, so say honestly what you hear, also when it is not good. It can repeat without an end.
"hears": which instruments or things sound, and how it goes from start to end, in 1 to 3 sentences. "mood": in a few words. "good": what works best. "change": at most 4 points that would help most, each with its moment. Judge the sound itself: the instruments, the balance, the space, the mood, and whether something clicks, distorts or is hardly heard. Leave the melody and the chords out, because those are judged from the notes. ${wish ? `"fits": whether it is what the person wants. They want: ${JSON.stringify(wish)}. Answer in the language of that wish.` : '"fits": "not asked".'}`;

/** Gives what it heard. `where` is only another address in a test. */
export async function listenTo(path, wish = '', id = chosen().id, where = '') {
  const e = earOf(id), key = keyOf(e), kind = KINDS[/\.(\w+)$/.exec(path)?.[1]?.toLowerCase()];
  if (!key) throw Error(`There is no key for ${e.title} on this computer yet. The person can give it on the Sounds page of Cairvio. Never ask for it in a talk.`);
  if (!kind) throw Error('It can listen to a .wav, .mp3 or .ogg file.');
  const sound = smaller(readFileSync(path));
  if (sound.length > MOST) throw Error('This sound is too long to listen to in one go.');
  const { url, headers, body } = e.ask({ key, kind, sound: sound.toString('base64'), words: question(String(wish).slice(0, 1000)) });
  let answer;
  try { answer = await fetch(where || url, { method: 'POST', signal: AbortSignal.timeout(180_000), headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }); }
  catch (w) { throw Error(w.name === 'TimeoutError' ? `${e.title} gave no answer in three minutes.` : `${e.title} couldn’t be reached. Is this computer online?`); }
  // a refusal can come in a list
  const said = [await answer.json().catch(() => null)].flat()[0];
  if (!answer.ok) {
    const why = String(said?.error?.message ?? '').replaceAll(key, '…').slice(0, 200);
    if (said?.error?.code === 'insufficient_quota') throw Error(`There is no credit left on this key. ${e.note}`);
    if (answer.status === 429) throw Error(`Your key has reached its limit for now. Try again later, or look at your plan with ${e.by}.`);
    if (answer.status === 401 || answer.status === 403 || /api key/i.test(why)) throw Error(`${e.by} doesn’t accept this key. Look at it on ${new URL(e.page).host}, and give it again.`);
    throw Error(`${e.title} couldn’t listen (${answer.status}). ${why}`.trim());
  }
  let is;
  try { is = JSON.parse(e.said(said)); } catch { throw Error(`The answer of ${e.title} couldn’t be read. Try it once more.`); }
  const say = (v, most) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
  return { from: e.title, hears: say(is?.hears, 800), mood: say(is?.mood, 200), good: say(is?.good, 400), fits: ['yes', 'partly', 'no'].includes(is?.fits) ? is.fits : '',
    change: (Array.isArray(is?.change) ? is.change : []).slice(0, 4).map(c => ({ at: say(c?.at, 12), what: say(c?.what, 300) })).filter(c => c.what) };
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2), by = args[0] === '--with' ? args.splice(0, 2)[1] : undefined, [path, ...wish] = args;
  try {
    if (!path) throw Error('Use it like this: node listen.mjs [--with openai] sounds/theme.wav "What it should feel like"');
    const h = await listenTo(path, wish.join(' '), by);
    console.log([`${h.from} heard: ${h.hears}`, `Mood: ${h.mood}`, h.good && `Works: ${h.good}`, h.fits && `What was wanted: ${h.fits}`, ...h.change.map(c => `Change${c.at ? ` at ${c.at}` : ''}: ${c.what}`)].filter(Boolean).join('\n'));
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
