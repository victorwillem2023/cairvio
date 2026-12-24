import { useEffect, useRef, useState } from 'react';
import type { Inside, InsideFact, Pointed } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const LOOK_EVERY = 600, SEEN = 40;

const keyOf = (f: InsideFact) => `${f.under ?? ''}/${f.name}`;

/** How a number went while the panel was open. A number that never moved gets no line. */
function Went({ all }: { all: number[] }) {
  const [low, high] = [Math.min(...all), Math.max(...all)];
  if (low === high) return <span />;
  const points = all.map((v, i) => `${(i / (all.length - 1)) * 58 + 1},${17 - ((v - low) / (high - low)) * 14}`);
  return <svg className="trend" viewBox="0 0 60 20" aria-hidden="true"><polyline points={points.join(' ')} /><circle cx={points.at(-1)!.split(',')[0]} cy={points.at(-1)!.split(',')[1]} r="2" /></svg>;
}

function Fact({ fact, was }: { fact: InsideFact; was: number[] }) {
  return (
    <li>
      <span className="dim">{fact.name}</span>
      {fact.kind === 'number' ? <Went all={was} /> : fact.kind === 'many' ? <span className="pips" aria-hidden="true">{Array.from({ length: Math.min(fact.value, 12) }, (_, i) => <i key={i} />)}</span> : <span />}
      {fact.kind === 'yes' ? <strong className={fact.value ? 'green' : 'dim'}><i className="lamp" />{fact.value ? 'Yes' : 'No'}</strong> : <strong key={String(fact.value)} title={String(fact.value)}>{fact.value}</strong>}
    </li>
  );
}

/** What goes on inside the app, beside it: its own switches and jumps, its state as it moves, and a line to say what feels wrong. */
export function InsidePanel({ onSay }: { onSay?: ((text: string, moment: Pointed | null, typed?: boolean) => void) | undefined }) {
  const [now, setNow] = useState<Inside | null>(null);
  const [why, setWhy] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const went = useRef(new Map<string, number[]>());
  const alive = useRef(true);
  const look = async () => {
    const i = await cairvio.app.inside().catch(() => null);
    if (!alive.current || !i) return;
    for (const f of i.state) if (f.kind === 'number') went.current.set(keyOf(f), [...(went.current.get(keyOf(f)) ?? []), f.value].slice(-SEEN));
    setNow(i);
  };
  useEffect(() => {
    alive.current = true;
    let next: ReturnType<typeof setTimeout>;
    // the next look waits for the last one, so a slow app isn't asked twice at once
    const round = () => void look().finally(() => { if (alive.current) next = setTimeout(round, LOOK_EVERY); });
    round();
    return () => { alive.current = false; clearTimeout(next); };
  }, []);
  const press = async (a: Inside['actions'][number]) => { setWhy((await cairvio.app.press(a.nth, a.id)) ?? ''); await look(); };
  const send = async () => {
    const said = text.trim();
    if (!said || !onSay || sending) return;
    setSending(true);
    const moment = await cairvio.app.moment().catch(() => null);
    onSay(said, moment, true);
    setText(''); setSending(false);
  };
  const switches = now?.actions.filter((a) => a.on !== undefined) ?? [], jumps = now?.actions.filter((a) => a.on === undefined) ?? [];
  const parts = [...new Set(now?.state.map((f) => f.under ?? ''))];
  return (
    <aside className="inside" aria-label="What goes on inside your app">
      <div className="goings">
        {switches.length > 0 && <section><h2>Switches</h2><div className="flips">{switches.map((a) => <button key={a.nth} role="switch" aria-checked={a.on} onClick={() => press(a)}><i /><span>{a.name}</span></button>)}</div></section>}
        {jumps.length > 0 && <section><h2>Go to</h2><div className="jumps">{jumps.map((a) => <button key={a.nth} className="button small" onClick={() => press(a)}>{a.name}</button>)}</div></section>}
        {why && <p className="amber" role="status">{why}</p>}
        {parts.map((p) => <section key={p}><h2>{p || 'Now'}</h2><ul>{now!.state.filter((f) => (f.under ?? '') === p).map((f, i) => <Fact key={`${f.name}${i}`} fact={f} was={went.current.get(keyOf(f)) ?? []} />)}</ul></section>)}
        {now?.bad && <p className="soft">Your app couldn’t say how it is: “{now.bad}”</p>}
      </div>
      {onSay && (
        <form className="feels" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="What feels wrong here?" aria-label="What feels wrong here? Your agent also gets a picture and what goes on now." />
          <button className="round" disabled={!text.trim() || sending} aria-label="Send">{sending ? <span className="spin" /> : <Icon name="up" />}</button>
        </form>
      )}
    </aside>
  );
}

/** Your app with a small panel on it. `talk`: the panel is there, and what is new is the line to the agent. */
export function MenuPicture({ talk }: { talk: boolean }) {
  return (
    <svg className="menupic" viewBox="0 0 300 168" role="img" aria-label={talk ? 'Your app. You say what feels wrong, and your agent sees that moment.' : 'Your app, with a small panel on it: switches, jumps and what goes on inside.'}>
      <rect className="win" x="1" y="1" width="298" height="166" rx="10" /><path className="rim" d="M1 22H299" /><g className="dots"><circle cx="14" cy="12" r="2.500" /><circle cx="24" cy="12" r="2.500" /><circle cx="34" cy="12" r="2.500" /></g>
      <path className="ground" d="M2 132Q60 96 112 122T220 106T298 118V157a9 9 0 0 1-9 9H11a9 9 0 0 1-9-9Z" /><circle className="sun" cx="64" cy="60" r="13" /><g className="hop"><rect x="98" y="92" width="18" height="18" rx="5" /></g>
      <g className={talk ? 'panel old' : 'panel'}>
        <rect x="186" y="34" width="102" height="96" rx="8" />
        <g className="tog"><rect x="196" y="44" width="20" height="11" rx="5.500" /><circle cx="210.500" cy="49.500" r="3.500" /></g><path className="words" d="M223 49.500H262" />
        <g className="tog off"><rect x="196" y="61" width="20" height="11" rx="5.500" /><circle cx="201.500" cy="66.500" r="3.500" /></g><path className="words" d="M223 66.500H252" />
        <rect className="jump" x="196" y="79" width="38" height="13" rx="4" /><rect className="jump" x="239" y="79" width="38" height="13" rx="4" />
        <polyline className="beat" points="196,118 208,113 218,116 228,104 240,109 252,101 264,107 277,100" />
      </g>
      {talk && <g className="bubble"><path d="M128 56h44a7 7 0 0 1 7 7v14a7 7 0 0 1-7 7h-36l-14 9 5-10a7 7 0 0 1-6-6v-14a7 7 0 0 1 7-7Z" /><path className="words" d="M130 66.500H168M130 74.500H154" /></g>}
    </svg>
  );
}
