/** Runs apart from the window: listening takes a second of thinking now and then, and close to a gigabyte while it is on. */
import sherpa from 'sherpa-onnx-node';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { modelIn, pausesIn, RATE } from '../engine/hear';

export type ToHearing = { do: 'load'; folder: string; hints: string } | { do: 'more'; sound: Float32Array } | { do: 'open' | 'names'; hints: string } | { do: 'end' };
export type FromHearing = { is: 'words'; text: string } | { is: 'done'; text: string } | { is: 'sentence'; text: string } | { is: 'trouble'; why: string };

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
let vad: InstanceType<typeof sherpa.Vad> | null = null, rest = new Float32Array(0), saying: Float32Array[] = [], long = 0, next = 0;
function open() {
  vad = new sherpa.Vad({ sileroVad: { model: pauses, threshold: 0.5, minSpeechDuration: 0.15, minSilenceDuration: 0.65, windowSize: 512, maxSpeechDuration: 25 }, sampleRate: RATE, numThreads: 1, provider: 'cpu', debug: 0 }, 60);
  rest = new Float32Array(0); saying = []; long = 0; next = 0;
}
function follow(more: Float32Array) {
  const v = vad!, all = new Float32Array(rest.length + more.length);
  all.set(rest); all.set(more, rest.length);
  let i = 0;
  for (; i + 512 <= all.length; i += 512) v.acceptWaveform(all.slice(i, i + 512));
  rest = all.slice(i);
  // what came just before counts too, or the first sound of a word is lost
  saying.push(more); long += more.length;
  while (!v.isEmpty()) {
    v.front(false); v.pop();
    const text = hear(whole());
    saying = []; long = 0; next = 0;
    if (text) tell({ is: 'sentence', text });
  }
  // only after that: a sentence that just ended is still needed whole
  if (!v.isDetected()) while (saying.length > 1 && long - saying[0]!.length > RATE * 0.5) long -= saying.shift()!.length;
  // the words can be read along while they are spoken
  if (v.isDetected() && long < 12 * RATE && long > next) { next = long + RATE * 0.6; const text = hear(whole()); if (text) tell({ is: 'words', text }); }
}
/** Whoever stops right behind their last word has no silence there: what still lies there is a sentence too. */
function last(): string {
  const v = vad;
  if (!v) return '';
  const spoke = v.isDetected();
  vad = null;
  const text = spoke ? hear(whole()) : '';
  saying = []; long = 0;
  return text;
}
const whole = () => { const s = new Float32Array(long); let at = 0; for (const p of saying) { s.set(p, at); at += p.length; } return s; };

port.on('message', ({ data }: { data: ToHearing }) => {
  try {
    if (data.do === 'load') load(data.folder, data.hints);
    else if (data.do === 'open') { names = data.hints; open(); }
    else if (data.do === 'names') names = data.hints;
    else if (data.do === 'more') { if (vad) follow(data.sound); }
    else if (data.do === 'end') tell({ is: 'done', text: last() });
  } catch (e) { trouble(e); }
});
