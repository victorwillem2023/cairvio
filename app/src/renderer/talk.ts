import { useEffect, useRef, useState } from 'react';
import type { Hearing } from '../shared/hear';
import './talk.css';
import mic from './mic.js?url&no-inline';
import { said } from './Notes';

const { cairvio } = window;

/** The microphone, until the function it gives back is called. */
async function listen(onSound: (sound: Float32Array) => void, onLoud: (loud: number) => void): Promise<() => void> {
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); } catch (e) {
    throw Error(e instanceof DOMException && e.name === 'NotFoundError' ? 'There is no microphone on this computer.' : 'Cairvio can’t use the microphone. On Windows, look under Settings, Privacy, Microphone.');
  }
  const room = new AudioContext({ sampleRate: 16_000 });
  const off = () => { stream.getTracks().forEach((t) => t.stop()); if (room.state !== 'closed') void room.close(); };
  try {
    await room.audioWorklet.addModule(mic);
    const pieces = new AudioWorkletNode(room, 'pieces', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    pieces.port.onmessage = ({ data }: MessageEvent<Float32Array>) => { onSound(data); onLoud(Math.min(1, Math.sqrt(data.reduce((n, x) => n + x * x, 0) / data.length) * 8)); };
    room.createMediaStreamSource(stream).connect(pieces);
  } catch (e) { off(); throw e; }
  return off;
}

/** Only one box listens at a time. */
let taken = false;

export function useHearing() {
  const [now, setNow] = useState<Hearing | null>(null);
  useEffect(() => { void cairvio.hear.state().then(setNow, () => undefined); return cairvio.hear.onState(setNow); }, []);
  return now;
}

/** Talking into a box. `onWords` gets everything said so far, again and again, until `end` has given back the last of it. */
export function useTalk(onWords: (words: string) => void) {
  const [on, setOn] = useState<'off' | 'on' | 'last'>('off');
  const [why, setWhy] = useState('');
  const [loud, setLoud] = useState(0);
  const now = useRef<{ off?: () => void; quit: () => void } | null>(null);
  const words = useRef(onWords);
  words.current = onWords;
  const begin = async () => {
    if (now.current) return;
    if (taken) { setWhy('Another box is listening already.'); return; }
    taken = true; setWhy(''); setOn('on');
    const quits = cairvio.hear.onWords((t) => { if (now.current === me) words.current(t); });
    const me: { off?: () => void; quit: () => void } = { quit: () => { quits(); me.off?.(); taken = false; if (now.current === me) now.current = null; setOn('off'); setLoud(0); } };
    now.current = me;
    try {
      await cairvio.hear.begin();
      const off = await listen((s) => void cairvio.hear.more(s).catch(() => undefined), setLoud);
      if (now.current === me) me.off = off; else off();
    } catch (e) { me.quit(); setWhy(said(e)); }
  };
  /** The last words can still change: they are heard once more with all that came. */
  const end = async (): Promise<string | null> => {
    const me = now.current;
    if (!me) return null;
    me.off?.(); setOn('last'); setLoud(0);
    try { const t = await cairvio.hear.end(); if (now.current !== me) return null; words.current(t); return t; } catch (e) { setWhy(said(e)); return null; } finally { me.quit(); }
  };
  /** What was said is forgotten: the next talk starts empty. */
  const drop = () => now.current?.quit();
  useEffect(() => drop, []);
  return { on, why, loud, begin, end, drop };
}

/** Listens sentence by sentence until it is switched off. `names`: what stands on the page, so it is heard better. */
export function useListening(onSentence: (text: string) => void, names: () => string[]) {
  const [on, setOn] = useState(false), [words, setWords] = useState(''), [loud, setLoud] = useState(0), [why, setWhy] = useState('');
  const now = useRef<(() => void) | null>(null), sentence = useRef(onSentence), named = useRef(names);
  sentence.current = onSentence; named.current = names;
  const stop = () => now.current?.();
  const start = async () => {
    if (now.current) return;
    if (taken) { setWhy('A message box is listening already.'); return; }
    taken = true; setWhy(''); setOn(true);
    let off: (() => void) | undefined, over = false, were = '';
    const all = [cairvio.hear.onWords(setWords), cairvio.hear.onSentence((t) => { setWords(''); sentence.current(t); }), cairvio.hear.onShut(() => { setWhy('Listening stopped. Press Talk to start it again.'); now.current?.(); })];
    // another page or a new card has other names
    const tell = setInterval(() => { const n = named.current(); if (n.join('\n') !== were) { were = n.join('\n'); void cairvio.hear.names(n); } }, 1500);
    now.current = () => { over = true; now.current = null; taken = false; clearInterval(tell); all.forEach((f) => f()); off?.(); setOn(false); setWords(''); setLoud(0); void cairvio.hear.close(); };
    try {
      const n = named.current();
      were = n.join('\n');
      await cairvio.hear.open(n);
      off = await listen((s) => void cairvio.hear.more(s).catch(() => undefined), setLoud);
      if (over) off();
    } catch (e) { stop(); setWhy(said(e)); }
  };
  useEffect(() => stop, []);
  return { on, words, loud, why, start, stop };
}
