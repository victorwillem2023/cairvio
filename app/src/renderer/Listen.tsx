import { useEffect, useRef, useState } from 'react';
import type { ReelTold } from '../shared/reel';
import type { Drawing, Version } from '../shared/types';
import { Icon } from './Icon';

/** The piece that sounds now: one at a time. */
let hush: (() => void) | null = null;

/** Hears a piece of music where it stands beside the others, without opening it. */
export function Listen({ d, v }: { d: Drawing; v: Version }) {
  const [now, setNow] = useState<'off' | 'comes' | 'plays'>('off');
  const frame = useRef<HTMLIFrameElement>(null);
  const on = now !== 'off';
  useEffect(() => {
    if (!on) return;
    const stop = () => setNow('off');
    hush?.();
    hush = stop;
    const hear = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data as ReelTold;
      // it starts by itself once the sound is made
      if (m.cairvio === 'reel') frame.current.contentWindow?.postMessage({ do: 'play', from: 0 }, '*');
      else if (m.cairvio === 'time') setNow((was) => (m.playing ? 'plays' : was === 'plays' ? 'off' : was));
      else if (m.cairvio === 'trouble') stop();
    };
    window.addEventListener('message', hear);
    return () => { window.removeEventListener('message', hear); if (hush === stop) hush = null; };
  }, [on]);
  return (
    <>
      <button className="button listen" aria-label={`${on ? 'Stop' : 'Listen to'} ${v.name}`} onClick={() => setNow(on ? 'off' : 'comes')}><Icon name={on ? 'stop' : 'run'} size={14} />{now === 'comes' ? 'Making the sound' : on ? 'Stop' : 'Listen'}</button>
      {on && <iframe ref={frame} className="heard" src={`cairvio-drawing://${d.id}/${v.id}?s=${v.stamp}`} sandbox="allow-scripts" allow="autoplay" title={v.name} tabIndex={-1} aria-hidden="true" />}
    </>
  );
}
