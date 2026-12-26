import { useEffect, useRef, useState } from 'react';
import type { Hearing } from '../shared/hear';
import { isFaint, isUnheard } from '../shared/loudness';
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
    pieces.port.onmessage = ({ data }: MessageEvent<Float32Array>) => { onSound(data); onLoud(Math.sqrt(data.reduce((n, x) => n + x * x, 0) / data.length)); };
    room.createMediaStreamSource(stream).connect(pieces);
  } catch (e) { off(); throw e; }
  return off;
}

export function useHearing() {
  const [now, setNow] = useState<Hearing | null>(null);
  useEffect(() => { void cairvio.hear.state().then(setNow, () => undefined); return cairvio.hear.onState(setNow); }, []);
  return now;
}

/** The pieces of about the last eight seconds. */
const KEPT = 80;
/** Listens sentence by sentence until it is switched off. `names`: what stands on the page, so it is heard better. */
export function useListening(onSentence: (text: string) => void, names: () => string[]) {
  const [on, setOn] = useState(false), [words, setWords] = useState(''), [loud, setLoud] = useState(0), [why, setWhy] = useState(''), [faint, setFaint] = useState(false), heard = useRef<number[]>([]);
  const now = useRef<(() => void) | null>(null), sentence = useRef(onSentence), named = useRef(names);
  sentence.current = onSentence; named.current = names;
  const stop = () => now.current?.(), again = useRef<number[]>([]), starts = useRef<() => Promise<void>>(async () => undefined);
  const start = async () => {
    if (now.current) return;
    setWhy(''); setFaint(false); heard.current = []; setOn(true);
    let off: (() => void) | undefined, over = false, were = '';
    const all = [cairvio.hear.onWords(setWords), cairvio.hear.onSentence((t) => { setFaint(isFaint(heard.current)); heard.current = []; setWords(''); sentence.current(t); }), cairvio.hear.onShut((phone) => {
      now.current?.();
      if (phone) return;
      // only the person turns it off: when it stopped by itself it starts again, a few times
      const at = Date.now(); again.current = [...again.current.filter((t) => at - t < 60_000), at];
      if (again.current.length <= 3) setTimeout(() => void starts.current(), 400); else setWhy('Listening stopped. Press Talk to start it again.');
    })];
    // another page or a new card has other names
    const tell = setInterval(() => { const n = named.current(); if (n.join('\n') !== were) { were = n.join('\n'); void cairvio.hear.names(n); } }, 1500);
    now.current = () => { over = true; now.current = null; clearInterval(tell); all.forEach((f) => f()); off?.(); setOn(false); setWords(''); setLoud(0); void cairvio.hear.close().then((t) => { if (t) sentence.current(t); }, () => undefined); };
    try {
      const n = named.current();
      were = n.join('\n');
      await cairvio.hear.open(n);
      off = await listen((s) => void cairvio.hear.more(s).catch(() => undefined), (loud) => { heard.current = [...heard.current.slice(-KEPT), loud]; if (isUnheard(heard.current)) { setFaint(true); heard.current = []; } setLoud(Math.min(1, loud * 8)); });
      if (over) off();
    } catch (e) { stop(); setWhy(said(e)); }
  };
  starts.current = start;
  useEffect(() => stop, []);
  return { on, words, loud, why, /** The last sentence could hardly be heard. */ faint, start, stop };
}
