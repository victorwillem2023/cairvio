/** Runs apart from the window: listening takes a second of thinking now and then, and close to a gigabyte while it is on. */
import sherpa from 'sherpa-onnx-node';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { modelIn, pausesIn, RATE } from '../engine/hear';

export type ToHearing = { do: 'load'; folder: string; hints: string } | { do: 'more'; sound: Float32Array } | { do: 'open' | 'names'; hints: string } | { do: 'end' } | /** These words are enough: the sentence ends here, unless somebody talks on. */ { do: 'take'; n: number };
export type FromHearing = { is: 'words'; text: string } | { is: 'done'; text: string } | /** `quiet`: since the last word, and `took`: reading the sound, both in ms. */ { is: 'sentence'; text: string; quiet: number; took: number } | /** Most likely the whole sentence, before it is sure that nothing comes behind it. */ { is: 'early'; text: string; n: number } | { is: 'trouble'; why: string };

const port = process.parentPort;
const tell = (m: FromHearing) => port.postMessage(m);
let ears: InstanceType<typeof sherpa.OfflineRecognizer>, names = '', pauses = '';

function load(folder: string, hints: string) {
  const dir = modelIn(folder);
  names = hints; pauses = pausesIn(folder);
  ears = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: RATE, featureDim: 80 }, decodingMethod: 'modified_beam_search', maxActivePaths: 4,
    modelConfig: {
      transducer: { encoder: join(dir, 'encoder.int8.onnx'), decoder: join(dir, 'decoder.int8.onnx'), joiner: join(dir, 'joiner.int8.onnx') },
      tokens: join(dir, 'tokens.txt'), modelType: 'nemo_transducer', modelingUnit: 'bpe', bpeVocab: join(dir, 'bpe.vocab'), numThreads: Math.max(2, Math.min(4, Math.floor(availableParallelism() / 2))), provider: 'cpu', debug: 0,
    },
  });
}
function hear(samples: Float32Array): string {
  if (samples.length < RATE * 0.3) return '';
  const s = ears.createStream(names);
  s.acceptWaveform({ samples, sampleRate: RATE });
  ears.decode(s);
  return ears.getResult(s).text.trim();
}

const trouble = (e: unknown) => tell({ is: 'trouble', why: e instanceof Error ? e.message : String(e) });

/** Sentence by sentence: one is over after a short silence. Silence itself is never read, so it costs nothing and nothing is made up in it. */
type Vad = InstanceType<typeof sherpa.Vad>;
let vad: Vad | null = null, quick: Vad | null = null, rest = new Float32Array(0), saying: Float32Array[] = [], long = 0, next = 0;
/** What was read at the first short silence. As long as nobody talks on, the sentence is that. */
let early: { n: number; text: string; took: number; at: number } | null = null, count = 0;
/** So long it is quiet before a sentence is over, and before it is read ahead. */
const OVER = 0.65, AHEAD = 0.25;
const listens = (quiet: number) => new sherpa.Vad({ sileroVad: { model: pauses, threshold: 0.5, minSpeechDuration: 0.15, minSilenceDuration: quiet, windowSize: 512, maxSpeechDuration: 25 }, sampleRate: RATE, numThreads: 1, provider: 'cpu', debug: 0 }, 60);
const none = () => { saying = []; long = 0; next = 0; early = null; };
function open() { vad = listens(OVER); quick = listens(AHEAD); rest = new Float32Array(0); none(); }
const timed = () => { const from = performance.now(), text = hear(whole()); return { text, took: Math.round(performance.now() - from) }; };
/** The sentence is over. What was read ahead isn't read twice. */
function over() {
  const e = early, { text, took } = e ?? timed(), quiet = Math.round(e ? AHEAD * 1000 + performance.now() - e.at : OVER * 1000 + took);
  none();
  if (text) tell({ is: 'sentence', text, quiet, took });
}
function follow(more: Float32Array) {
  const v = vad!, all = new Float32Array(rest.length + more.length);
  all.set(rest); all.set(more, rest.length);
  let i = 0;
  for (; i + 512 <= all.length; i += 512) { const piece = all.slice(i, i + 512); v.acceptWaveform(piece); quick!.acceptWaveform(piece); }
  rest = all.slice(i);
  // what came just before counts too, or the first sound of a word is lost
  saying.push(more); long += more.length;
  while (!v.isEmpty()) {
    v.front(false); v.pop();
    // it was taken already
    if (long) over();
    while (!quick!.isEmpty()) quick!.pop();
  }
  if (quick!.isDetected()) early = null;
  if (!quick!.isEmpty()) {
    while (!quick!.isEmpty()) quick!.pop();
    if (v.isDetected() && long && !quick!.isDetected()) { const at = performance.now(); early = { n: ++count, at, ...timed() }; if (early.text) tell({ is: 'early', text: early.text, n: early.n }); }
  }
  // only after that: a sentence that just ended is still needed whole
  if (!v.isDetected()) while (saying.length > 1 && long - saying[0]!.length > RATE * 0.5) long -= saying.shift()!.length;
  // the words can be read along while they are spoken
  if (quick!.isDetected() && long < 12 * RATE && long > next) { next = long + RATE * 0.6; const text = hear(whole()); if (text) tell({ is: 'words', text }); }
}
/** Whoever stops right behind their last word has no silence there: what still lies there is a sentence too. */
function last(): string {
  const v = vad;
  if (!v) return '';
  const spoke = v.isDetected() && long > 0, text = spoke ? early?.text ?? hear(whole()) : '';
  vad = quick = null; none();
  return text;
}
const whole = () => { const s = new Float32Array(long); let at = 0; for (const p of saying) { s.set(p, at); at += p.length; } return s; };

port.on('message', ({ data }: { data: ToHearing }) => {
  try {
    if (data.do === 'load') load(data.folder, data.hints);
    else if (data.do === 'open') { names = data.hints; open(); }
    else if (data.do === 'names') names = data.hints;
    else if (data.do === 'more') { if (vad) follow(data.sound); }
    else if (data.do === 'take') { if (vad && early?.n === data.n) { over(); vad = listens(OVER); quick = listens(AHEAD); } }
    else if (data.do === 'end') tell({ is: 'done', text: last() });
  } catch (e) { trouble(e); }
});
