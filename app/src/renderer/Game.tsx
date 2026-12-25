import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { clock, frameAt, KINDS, type Feel, type Found, type GameNow, type Knob, type Tape, type Whose } from '../shared/game';
import type { Pointed } from '../shared/types';
import { MAKE_FEEL } from '../engine/feel-words';
import { Icon } from './Icon';
import { Trouble } from './SignIn';
import './game.css';

const { cairvio } = window;
type Say = (text: string, moment: Pointed | null, /** They typed it themselves. */ typed?: boolean) => void;

/** A moment the person went back to. `picture`: that picture, once it is there; `spot`: where they pointed in it. */
interface Back { tape: Tape; at: number; n: number; picture: string; spot: { x: number; y: number } | null; onSpot: (s: Back['spot']) => void }
export interface Game {
  is: boolean;
  now: GameNow | null;
  back: Back | null;
  why: string;
  /** Where the slider stands, from 0 to 1. */
  share: number;
  go(whose: Whose, at: number): Promise<void>;
  to(at: number): void;
  /** The slider was pulled to here. The first pull holds the recording still. */
  pull(share: number): void;
  on(): void;
  play(): Promise<void>;
}

/** How long after a page came in it is asked again whether it is a game: one that is still being made can't say it yet. */
const ASKED = [0, 1500, 4000, 10_000, 30_000];

/** What the window knows of the game beside the talk. `url`, `loading`: a page that opened again is asked again. */
export function useGame(session: string, open: boolean, url: string | undefined, loading: boolean): Game {
  const [is, setIs] = useState(false);
  const [now, setNow] = useState<GameNow | null>(null);
  const [why, setWhy] = useState('');
  const [tape, setTape] = useState<Tape | null>(null);
  const [at, setAt] = useState(0);
  const [picture, setPicture] = useState('');
  const [spot, setSpot] = useState<Back['spot']>(null);
  useEffect(() => cairvio.game.onNow((n) => { if (n.session === session) setNow(n); }), [session]);
  useEffect(() => { setIs(false); setNow(null); setTape(null); setWhy(''); }, [session]);
  // a page that opens again shows the game as it is now, and not the moment that was looked back at
  useEffect(() => { if (!open) { setIs(false); setTape(null); setSpot(null); } }, [open]);
  useEffect(() => {
    if (!open || !url || loading) return;
    let here = true;
    const timers = ASKED.map((ms) => setTimeout(() => { void cairvio.game.is(session).then((g) => { if (here && g) { setIs(true); timers.forEach(clearTimeout); } else if (here && ms === ASKED.at(-1)) setIs(false); }, () => undefined); }, ms));
    return () => { here = false; timers.forEach(clearTimeout); };
  }, [session, open, url, loading]);
  const n = tape ? frameAt(tape.times, at) : 0;
  useEffect(() => {
    if (!tape) { setPicture(''); return; }
    let here = true;
    void cairvio.game.frame(tape.whose, n).then((p) => { if (here && p) setPicture(p); });
    return () => { here = false; };
  }, [tape, n]);
  /** Where the slider was pulled to before the recording was there. Null when nobody pulls it. */
  const [early, setEarly] = useState<number | null>(null);
  const pulled = useRef<number | null>(null);
  const hold = async (whose: Whose, to: (t: Tape) => number) => {
    const t = await cairvio.game.hold(whose).catch(() => null);
    if (t) { setSpot(null); setAt(to(t)); setTape(t); }
  };
  const go = (whose: Whose, to: number) => hold(whose, () => to);
  const from = tape?.times[0] ?? 0, long = Math.max(1, (tape?.times.at(-1) ?? 1) - from);
  const pull = (x: number) => {
    if (tape) { setAt(from + x * long); setSpot(null); return; }
    const first = pulled.current === null;
    pulled.current = x; setEarly(x);
    if (first) void hold('you', (t) => t.times[0]! + pulled.current! * (t.times.at(-1)! - t.times[0]!)).finally(() => { pulled.current = null; setEarly(null); });
  };
  const on = () => { setTape(null); setSpot(null); void cairvio.game.on(); };
  return {
    is, now, why, go, on, pull, share: tape ? (at - from) / long : early ?? 1,
    to: (x) => { setAt(x); setSpot(null); },
    back: tape && { tape, at, n, picture, spot, onSpot: setSpot },
    play: async () => { on(); setWhy(''); setWhy((await cairvio.game.play(session).catch((e: Error) => e.message)) ?? ''); },
  };
}

/** The picture of that moment, where the game stood. A click in it says what the words are about. */
export function Moment({ back }: { back: Back }) {
  const point = (e: MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    back.onSpot({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };
  const [shape, setShape] = useState(16 / 9);
  return (
    <div className="moment" style={{ '--shape': shape } as CSSProperties}>
      {back.picture && <span><img src={back.picture} alt={`Your game at ${clock(back.at - back.tape.times[0]!)}`} draggable={false} onLoad={(e) => setShape(e.currentTarget.naturalWidth / (e.currentTarget.naturalHeight || 1))} onClick={point} />{back.spot && <i style={{ left: `${back.spot.x * 100}%`, top: `${back.spot.y * 100}%` }} />}</span>}
    </div>
  );
}

/** Under the game: its last minutes to pull back, and the two things a game has beside it. */
export function GameBar({ game, side, onSide, onPlay, onSay }: { game: Game; side: string | null; onSide: (is: 'feel' | 'tester' | 'real') => void; onPlay: () => void; onSay?: Say | undefined }) {
  const { back, now } = game, tester = now?.tester;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  if (tester?.busy) {
    return (
      <div className="gamebar">
        <div className="line"><span className="spin" /><span className="name" role="status">{tester.doing}</span><span className="dim">It plays without your saved game</span>
          <button className="button small" onClick={() => void cairvio.game.stop()}><Icon name="stop" size={14} />Stop</button></div>
      </div>
    );
  }
  const from = back?.tape.times[0] ?? 0, to = back?.tape.times.at(-1) ?? 1, long = Math.max(1, to - from);
  const send = async () => {
    const words = text.trim();
    if (!back || !onSay || sending || (!words && !back.spot)) return;
    setSending(true);
    const moment = await cairvio.game.moment(back.tape.whose, back.n, back.spot).catch(() => null);
    setSending(false);
    if (!moment) return;
    onSay(words || 'Look at this moment in my game, where I pointed. Something is wrong there.', moment, Boolean(words));
    setText('');
    game.on();
  };
  const buttons = (
    <>
      <button className={`button small ${side === 'feel' ? 'on' : ''}`} aria-pressed={side === 'feel'} title="Change how your game feels while you play" onClick={() => onSide('feel')}><Icon name="settings" size={14} />Feel</button>
      <button className={`button small ${side === 'tester' ? 'on' : ''}`} aria-pressed={side === 'tester'} title={tester ? 'What the playtester found' : 'An AI plays your game and says what is broken, too hard or no fun yet'} onClick={() => (tester ? onSide('tester') : onPlay())}><Icon name="pad" size={14} />{tester ? 'Playtest' : 'Let AI play'}</button>
      <button className={`button small ${side === 'real' ? 'on' : ''}`} aria-pressed={side === 'real'} title="Let a real person play, and see where they stopped and what they said" onClick={() => onSide('real')}><Icon name="cast" size={14} />Real players</button>
    </>
  );
  return (
    <div className="gamebar">
      <div className="line slide">
        {/* as wide in both, so the slider doesn't move under the hand that pulls it */}
        <span className="first">{back ? <button className="button small" onClick={game.on}><Icon name="run" size={14} />Back to the game</button> : <span className="dim">{now?.rolling ? 'Something went wrong? Pull it back' : 'Play, and you can go back here'}</span>}{back && <span className="dim">{clock(back.at - from)}</span>}</span>
        <span className="pulls">
          <input type="range" min={0} max={1000} value={Math.round(game.share * 1000)} disabled={!back && !now?.rolling} aria-label="Go back in your game" aria-valuetext={back ? clock(back.at - from) : 'Now'} style={{ '--at': game.share } as CSSProperties} onChange={(e) => game.pull(Number(e.target.value) / 1000)} />
          {back?.tape.marks.map((m, i) => <button key={i} className={`mark ${m.kind}`} style={{ left: `calc(8px + (100% - 16px) * ${(m.at - from) / long})` }} title={m.say} aria-label={`${m.kind === 'error' ? 'Error' : KINDS[m.kind]} at ${clock(m.at - from)}`} onClick={() => game.to(m.at)} />)}
        </span>
        {buttons}
      </div>
      {back && onSay && (
        <form className="feels" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <input autoFocus={false} value={text} onChange={(e) => setText(e.target.value)} placeholder={back.spot ? 'What is wrong there?' : 'What went wrong here? Click in the picture to point at it'} aria-label="What went wrong here? Your agent gets this moment with it." />
          <button className="round" disabled={(!text.trim() && !back.spot) || sending} aria-label="Send">{sending ? <span className="spin" /> : <Icon name="up" />}</button>
        </form>
      )}
    </div>
  );
}

const shown = (k: Knob, v: number) => { const places = Math.min(4, Math.max(0, Math.ceil(-Math.log10(k.step)))); return `${Number(v.toFixed(places))}${k.unit ? ` ${k.unit}` : ''}`; };

/** The numbers that decide how it feels. They change the game that runs at once, and its code only on "Keep". */
export function FeelPanel({ session, busy, onMake }: { session: string; busy: boolean; onMake?: ((words: string) => void) | undefined }) {
  const [feel, setFeel] = useState<Feel | null | undefined>(undefined);
  const [state, setState] = useState<'' | 'keeping' | 'kept'>('');
  const [why, setWhy] = useState('');
  const [asked, setAsked] = useState(false);
  const pulling = useRef<string | null>(null);
  useEffect(() => {
    let here = true, next: ReturnType<typeof setTimeout>;
    const look = () => void cairvio.game.feel(session).catch(() => null).then((f) => {
      if (!here) return;
      // while a slider is pulled, what the game said a moment ago would pull it back
      if (!pulling.current) setFeel((was) => f ?? (was === undefined ? null : was));
      next = setTimeout(look, 900);
    });
    look();
    return () => { here = false; clearTimeout(next); };
  }, [session]);
  const set = (k: Knob, value: number, done: boolean) => {
    setState(''); setWhy('');
    setFeel((f) => (f ? { ...f, knobs: f.knobs.map((x) => (x.key === k.key ? (({ moved: _was, ...rest }) => ({ ...rest, value, ...(value === k.kept ? {} : { moved: true as const }) }))(x) : x)) } : f));
    void cairvio.game.turn(k.key, value, done);
  };
  if (feel === undefined) return <aside className="inside" aria-label="How your game feels"><div className="goings"><span className="soft thinking"><span className="spin" />Looking at your game</span></div></aside>;
  if (!feel) {
    return (
      <aside className="inside" aria-label="How your game feels"><div className="goings">
        <section className="none"><h2>How it feels</h2>
          {asked ? <p className="soft">{busy ? 'Your agent makes them with what it is doing now, or right after. They come here by themselves.' : 'Your agent is making them. They come here by themselves.'}</p> : (
            <><p className="soft">Speed, gravity, jump height: with sliders you change them while you play. Your agent looks for the numbers in your game and makes them.</p>
              {onMake && <button className="button main" onClick={() => { setAsked(true); onMake(MAKE_FEEL); }}>Make the sliders</button>}</>
          )}
        </section>
      </div></aside>
    );
  }
  const moved = feel.knobs.filter((k) => k.moved);
  const parts = [...new Set(feel.knobs.map((k) => k.under ?? ''))];
  const keep = async () => {
    setState('keeping'); setWhy('');
    try { setFeel(await cairvio.game.keep(session)); setState('kept'); } catch (e) { setWhy((e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')); setState(''); }
  };
  return (
    <aside className="inside" aria-label="How your game feels">
      <div className="goings">
        {parts.map((p) => (
          <section key={p}><h2>{p || 'How it feels'}</h2><div className="knobs">{feel.knobs.filter((k) => (k.under ?? '') === p).map((k) => {
            const share = (v: number) => (v - k.min) / (k.max - k.min);
            return (
              <label key={k.key} className={k.moved ? 'other' : ''}>
                <span className="name">{k.name}</span><output>{shown(k, k.value)}</output>
                <span className="pulls slide">
                  <i style={{ left: `calc(8px + (100% - 16px) * ${share(k.kept)})` }} title={`In your game: ${shown(k, k.kept)}`} />
                  <input type="range" aria-label={k.name} min={k.min} max={k.max} step="any" value={k.value} aria-valuetext={shown(k, k.value)} style={{ '--at': share(k.value) } as CSSProperties}
                    onPointerDown={() => { pulling.current = k.key; }} onPointerUp={(e) => { pulling.current = null; set(k, snap(k, Number(e.currentTarget.value)), true); }} onPointerCancel={() => { pulling.current = null; }}
                    onChange={(e) => set(k, snap(k, Number(e.target.value)), false)}
                    onKeyDown={(e) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (by) { e.preventDefault(); set(k, snap(k, k.value + by * k.step), false); } }} />
                </span>
              </label>
            );
          })}</div></section>
        ))}
        {!feel.file && <p className="soft">These change the game that runs. They can’t be kept, because no feel.json with them was found in its code.</p>}
        {why && <p className="amber" role="alert">{why}</p>}
      </div>
      <div className="keeps">
        {moved.length > 0 ? <><button className="button main" disabled={!feel.file || state === 'keeping'} onClick={() => void keep()}>{state === 'keeping' ? 'Keeping' : 'Keep'}</button><button className="button" disabled={state === 'keeping'} onClick={() => { for (const k of moved) set(k, k.kept, true); }}>As it was</button></>
          : <span className={state === 'kept' ? 'green' : 'dim'} role="status">{state === 'kept' ? <><Icon name="ok" size={14} />Kept in your game</> : 'Pull a slider while you play'}</span>}
      </div>
    </aside>
  );
}
/** On its own steps, counted from where it begins, and never past an end. A value that was kept between two steps can be found back. */
const snap = (k: Knob, v: number) => {
  if (Math.abs(v - k.kept) < Math.min(k.step, (k.max - k.min) / 80) / 2) return k.kept;
  const at = k.min + Math.round((v - k.min) / k.step) * k.step;
  return Number(Math.min(k.max, Math.max(k.min, at)).toFixed(8));
};

/** What the playtester found, each with its moment. What is ticked goes to the agent. */
export function TesterPanel({ game, onSolve, onPlay }: { game: Game; onSolve?: Say | undefined; onPlay: () => void }) {
  const tester = game.now?.tester;
  const [off, setOff] = useState<string[]>([]);
  const [sent, setSent] = useState<string[]>([]);
  const all = tester?.found ?? [];
  const picked = all.filter((f) => f.kind !== 'good' && !off.includes(f.id) && !sent.includes(f.id));
  const solve = async () => {
    const note = await cairvio.game.picked(picked.map((f) => f.id)).catch(() => null);
    if (!note || !onSolve) return;
    setSent([...sent, ...picked.map((f) => f.id)]);
    onSolve(picked.length === 1 ? 'Solve what the playtester found in my game. Look first whether it is so, and tell me what you changed.' : 'Solve these things the playtester found in my game. Look first whether each is so, and tell me what you changed.', note);
  };
  const row = (f: Found) => (
    <li key={f.id} className={f.kind}>
      {f.kind !== 'good' && !sent.includes(f.id) && !tester?.busy ? <input type="checkbox" checked={!off.includes(f.id)} aria-label={`Have this solved: ${f.say}`} onChange={() => setOff(off.includes(f.id) ? off.filter((x) => x !== f.id) : [...off, f.id])} /> : <span className="tick">{f.kind === 'good' ? <Icon name="ok" size={14} /> : null}</span>}
      <button disabled={tester?.busy} title={tester?.busy ? undefined : 'See this moment'} onClick={() => void game.go('tester', f.at)}>
        <small>{KINDS[f.kind]}{sent.includes(f.id) ? ', sent to your agent' : ''}<span className="dim">{clock(f.at)}</span></small>{f.say}{f.tip && <span className="soft">{f.tip}</span>}
      </button>
    </li>
  );
  return (
    <aside className="inside tester" aria-label="What the playtester found">
      <div className="goings">
        <section><h2>{tester?.busy ? 'It plays your game now' : 'What the playtester found'}</h2>
          {tester?.end && <p>{tester.end}</p>}
          {all.length > 0 && <ol>{all.map(row)}</ol>}
          {tester?.busy && !all.length && <p className="soft">It plays like someone who never saw your game. What it notices comes here.</p>}
          {!tester?.busy && !all.length && !tester?.why && !game.why && <p className="soft">It noticed nothing.</p>}
          {(tester?.why || game.why) && <Trouble className="amber" role="status" why={(tester?.why || game.why)!} onAgain={onPlay} />}
        </section>
        {!tester?.busy && all.length > 0 && <p className="dim">An AI played this from the screen, without sound. Whether it is fun is a guess: you decide.</p>}
      </div>
      {!tester?.busy && <div className="keeps">{picked.length > 0 && onSolve && <button className="button main" onClick={() => void solve()}>{picked.length === 1 ? 'Have it solved' : `Have ${picked.length} solved`}</button>}<button className="button" onClick={onPlay}>Play again</button></div>}
    </aside>
  );
}
