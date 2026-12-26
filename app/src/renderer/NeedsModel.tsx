import { useState } from 'react';
import { said } from './Notes';
import { useHearing } from './talk';

const { cairvio } = window;

/** Before the first time: what is fetched, and where a voice stays. */
export function NeedsModel({ onReady }: { onReady?: () => void }) {
  const now = useHearing();
  const [why, setWhy] = useState('');
  if (!now || now.is === 'ready') return null;
  return (
    <div className="needsmodel">
      {now.is === 'coming'
        ? <><progress value={now.part} max={1} aria-label="Fetching the speech model" /><span className="soft">{now.part >= 0.99 ? 'Unpacking it, about a minute' : `${Math.round(now.part * 466)} of 466 MB`}</span></>
        : <><span className="soft">Cairvio needs a free speech model for this, once: 466 MB. After that it works offline, and your voice stays on this computer.</span><button className="button" onClick={() => { setWhy(''); cairvio.hear.fetch().then(onReady, (e) => setWhy(said(e))); }}>Get it</button></>}
      {why && <p className="red why">{why}</p>}
    </div>
  );
}
