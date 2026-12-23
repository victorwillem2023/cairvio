import { useEffect, useRef, useState } from 'react';
import type { Move, Story } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const HIGH = 170, BOX = 150, MID = 104, TALL = 50;
/** A name over at most two lines, as far as it fits in its box. */
function twoLines(name: string, box: number): string[] {
  const most = Math.max(Math.floor((box - 12) / 6.9), 4);
  const lines = name.split(' ').reduce<string[]>((l, w) => (l.length && `${l.at(-1)} ${w}`.length <= most ? [...l.slice(0, -1), `${l.at(-1)} ${w}`] : [...l, w]), []);
  return (lines.length > 2 ? [lines[0]!, lines.slice(1).join(' ')] : lines).map((l) => (l.length > most ? `${l.slice(0, most - 1)}…` : l));
}

/** How the change works, as a small picture that moves. It is told only when the person asks, because an agent has to read the code for it. */
export function Moving({ session, tree }: { session: string; tree: string }) {
  const [story, setStory] = useState<Story | null>(null);
  const [state, setState] = useState<'closed' | 'reading' | 'open'>('closed');
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.story(session, tree, false).then((s) => { if (here) setStory(s); }, () => undefined);
    return () => { here = false; };
  }, [session, tree]);
  const show = () => {
    if (story) { setState('open'); return; }
    setState('reading');
    setWhy('');
    cairvio.story(session, tree, true).then((s) => { setStory(s); setState(s ? 'open' : 'closed'); }, () => { setState('closed'); setWhy('That didn’t work this time. You can try again.'); });
  };
  if (state === 'open' && story) return <Scene story={story} onClose={() => setState('closed')} />;
  return (
    <div className="under">
      <button className="button" disabled={state === 'reading'} onClick={show}>{state === 'reading' ? <span className="spin" /> : <Icon name="run" size={14} />}See how it works</button>
      <span className="soft">{why || (state === 'reading' ? 'Following it through the code' : story ? 'A small animation, before and now' : 'Makes a small animation from the code. Takes a minute and a little of your plan.')}</span>
    </div>
  );
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Scene({ story, onClose }: { story: Story; onClose?: () => void }) {
  const [side, setSide] = useState<'before' | 'now'>(story.before.length ? 'before' : 'now');
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(!still());
  const room = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(0);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWide(Math.round(e!.contentRect.width)));
    watch.observe(room.current!);
    return () => watch.disconnect();
  }, []);
  const box = Math.min(BOX, wide / story.parts.length - 8);
  const moves = story[side];
  const move = moves[at]!;
  const last = side === 'now' && at === moves.length - 1;
  // Long words get longer to be read. After the last step of before comes now, and there it stops.
  useEffect(() => {
    if (!playing) return;
    const next = setTimeout(() => {
      if (at < moves.length - 1) setAt(at + 1);
      else if (side === 'before') { setSide('now'); setAt(0); } else setPlaying(false);
    }, 1700 + move.say.length * 28);
    return () => clearTimeout(next);
  }, [playing, at, side, moves, move]);
  const x = (part: string) => ((story.parts.indexOf(part) + 0.5) / story.parts.length) * wide;
  const go = (s: 'before' | 'now', i: number) => { setSide(s); setAt(i); setPlaying(false); };
  return (
    <section ref={room} className="moving" aria-label="How it works">
      <header>
        <h3>How it works</h3>
        {story.before.length > 0 && <div className="switch" role="group" aria-label="When">{(['before', 'now'] as const).map((s) => <button key={s} aria-pressed={side === s} onClick={() => { setSide(s); setAt(0); setPlaying(!still()); }}>{s === 'before' ? 'Before' : 'Now'}</button>)}</div>}
        <button className="tool" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (!playing && last) { setSide(story.before.length ? 'before' : 'now'); setAt(0); } setPlaying(!playing); }}><Icon name={playing ? 'stop' : 'run'} size={14} /></button>
        {onClose && <button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button>}
      </header>
      {wide > 0 && <svg viewBox={`0 0 ${wide} ${HIGH}`} aria-hidden="true">
        {story.parts.map((p) => {
          const on = p === move.from || p === move.to;
          const used = moves.some((m) => m.from === p || m.to === p);
          return <g key={p} className={`box-of ${on ? 'on' : ''} ${used ? '' : 'away'}`}><rect x={x(p) - box / 2} y={MID} width={box} height={TALL} rx="9" /><text textAnchor="middle">{twoLines(p, box).map((l, i, all) => <tspan key={i} x={x(p)} y={MID + TALL / 2 + 4.5 + (i - (all.length - 1) / 2) * 16}>{l}</tspan>)}</text></g>;
        })}
        <Going key={`${side} ${at} ${wide}`} move={move} from={x(move.from)} to={x(move.to)} />
      </svg>}
      <p className={move.fresh ? 'fresh' : ''} aria-live="polite">{move.fresh && <span className="tag">{side === 'now' ? 'New' : 'Gone now'}</span>}{move.say}</p>
      <ol>{moves.map((m, i) => <li key={i}><button className={`${i === at ? 'here' : i < at ? 'past' : ''} ${m.fresh ? 'fresh' : ''}`} aria-label={`Step ${i + 1}: ${m.say}`} aria-current={i === at} onClick={() => go(side, i)} /></li>)}</ol>
    </section>
  );
}

/** What goes from one part to the other, along a bow over the boxes. */
function Going({ move, from, to }: { move: Move; from: number; to: number }) {
  const load = useRef<SVGGElement>(null);
  const far = to - from, top = 58;
  const own = !far;
  const point = (t: number) => ({ x: from + far * t, y: MID - 14 - Math.sin(Math.PI * t) * (top - 26) });
  useEffect(() => {
    if (still()) return;
    const run = load.current!.animate(
      own ? [0, 1, 0.94, 1].map((s, i) => ({ transform: `translate(${from}px, ${MID - 34}px) scale(${s})`, offset: [0, 0.4, 0.7, 1][i]! }))
        : Array.from({ length: 25 }, (_, i) => { const p = point(i / 24); return { transform: `translate(${p.x}px, ${p.y}px)`, opacity: i ? 1 : 0 }; }),
      { duration: own ? 700 : 1300, easing: own ? 'ease-out' : 'cubic-bezier(.5, 0, .2, 1)', fill: 'both' },
    );
    return () => run.cancel();
  // the picture starts again for every step, by its key
  }, []);
  const end = own ? { x: from, y: MID - 34 } : point(1);
  const wide = Math.max((move.carries?.length ?? 0) * 7.4 + 22, move.many ? move.many * 13 + 16 : 0, 26);
  return (
    <g className={move.fresh ? 'going fresh' : 'going'}>
      {!own && <path d={`M${Array.from({ length: 25 }, (_, i) => { const p = point(i / 24); return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }).join('L')}`} />}
      <g ref={load} style={{ transform: `translate(${end.x}px, ${end.y}px)` }}>
        <rect x={-wide / 2} y={move.many ? -26 : -14} width={wide} height={move.many ? 38 : 26} rx="8" />
        {move.carries && <text textAnchor="middle" y={move.many ? -9 : 4}>{move.carries}</text>}
        {move.many && Array.from({ length: move.many }, (_, i) => <circle key={i} cx={(i - (move.many! - 1) / 2) * 13} cy="3" r="4" style={{ animationDelay: `${i * 90}ms` }} />)}
      </g>
    </g>
  );
}
