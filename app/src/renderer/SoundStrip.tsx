import { useEffect, useRef, useState } from 'react';
import { readable } from '../shared/sounds';
import { nameWay, type Placed } from '../shared/tale';
import { Face } from './Face';
import { goOn, hear, hush } from './hear';
import { Icon } from './Icon';
import { useKeys, type Sounds } from './SoundPick';
import { Wave } from './Wave';

/** So many seconds of the strip belong to one scene. */
const EACH = 5;
export type Part = 'sound' | 'under';
/** You hear something there in words, and nothing sounds yet. */
export const isSilent = (x: Placed) => Boolean(x.hear && !x.sound && (!x.under || x.under === 'none') && !x.own);
/** What goes on below each scene of a way: its own, or that of the last one before it that says something. */
const below = (way: Placed[]) => way.map((_, i) => { const u = way.slice(0, i + 1).findLast((x) => x.under)?.under ?? ''; return u === 'none' ? '' : u; });

/** Plays the scenes of a way one after the other, with what goes on below them. `head` moves along. */
function usePlaying(way: Placed[], s: Sounds, head: React.RefObject<HTMLElement | null>) {
  const [at, setAt] = useState(-1), from = useRef(0), low = useRef('');
  const there = (name: string) => (name && s.by(name)?.file ? name : ''), fail = (e: unknown) => s.setWhy(e instanceof Error ? e.message : String(e));
  const under = there(at < 0 ? '' : below(way)[at] ?? ''), starts = there(way[at]?.sound ?? '');
  useEffect(() => { if (at < 0) return; if (starts) hear(`strip ${way[at]!.key}`, s.get(starts)).catch(fail); else hush(); }, [at]);
  useEffect(() => { if (under === low.current) return; low.current = under; goOn(under ? s.get(under) : null).catch(fail); }, [under]);
  const stop = () => { setAt(-1); hush(); };
  useEffect(() => {
    if (at < 0) return;
    let next = 0;
    const along = () => {
      const t = (performance.now() - from.current) / 1000 / EACH;
      if (t >= way.length) { stop(); return; }
      if (Math.floor(t) !== at) setAt(Math.floor(t));
      const h = head.current, room = h?.closest('.s-reel');
      if (h && room) { h.style.left = `${t / way.length * 100}%`; if (room.scrollWidth > room.clientWidth) room.scrollLeft = t / way.length * room.scrollWidth - room.clientWidth / 2; }
      next = requestAnimationFrame(along);
    };
    next = requestAnimationFrame(along);
    return () => cancelAnimationFrame(next);
  }, [at, way.length]);
  useEffect(() => () => { hush(); void goOn(null); }, []);
  return { at, stop, start: (i = 0) => { from.current = performance.now() - i * EACH * 1000; setAt(i); } };
}

/** The story as a strip of film: every scene with the wave of its sound, and below them what goes on. */
export function SoundStrip({ s, scenes, ways, picked, onPicked, onOpen }: { s: Sounds; scenes: Placed[]; ways: Placed[][]; picked: number; onPicked: (i: number) => void; onOpen: (key: string, part: Part) => void }) {
  const way = ways[picked] ?? ways[0] ?? [];
  const head = useRef<HTMLElement>(null), { at, start, stop } = usePlaying(way, s, head);
  useKeys((code) => { if (code !== 'Space') return false; if (at < 0) start(); else stop(); return true; });
  const pick = (i: number) => { stop(); onPicked(i); };
  const low = below(way), beds: { name: string; from: number; n: number }[] = [];
  low.forEach((name, i) => { const b = beds.at(-1); if (b && b.name === name) b.n++; else beds.push({ name, from: i, n: 1 }); });
  const off = scenes.filter((x) => isSilent(x) && !way.some((w) => w.key === x.key));
  return (
    <section className="s-story"><div className="s-bar"><h2>The story</h2>
      {ways.length > 1 && (ways.length < 4 && ways.every((w) => nameWay(w).length < 28) ? <div className="switch" role="group" aria-label="Which way through the story">{ways.map((w, i) => <button key={i} aria-pressed={way === w} onClick={() => pick(i)}>{nameWay(w)}</button>)}</div>
        : <select aria-label="Which way through the story" value={ways.indexOf(way)} onChange={(e) => pick(Number(e.target.value))}>{ways.map((w, i) => <option key={i} value={i}>{nameWay(w)}</option>)}</select>)}
      <button className="button main" onClick={() => (at < 0 ? start() : stop())}><Icon name={at < 0 ? 'run' : 'stop'} size={14} />{at < 0 ? 'Play all of it' : 'Stop'}</button></div>
      <div className={`s-reel ${at < 0 ? '' : 'runs'}`}><div style={{ gridTemplateColumns: `repeat(${way.length}, minmax(158px, 1fr))` }}>
        {way.map((x, i) => { const is = x.sound ? s.by(x.sound) : undefined; return (
          <button key={x.key} className={`s-frame ${i === at ? 'now' : ''}`} onClick={() => (at < 0 ? onOpen(x.key, 'sound') : start(i))}><span className="s-face"><Face s={x} /><b>{x.title}</b></span>
            {is?.file ? <Wave id={`strip ${x.key}`} mark={`${x.sound} ${is.mark!}`} get={s.get(x.sound)} secs={EACH} /> : <span className="s-hole">{x.sound ? `${readable(x.sound)}, not made yet` : x.hear || 'No sound yet'}</span>}</button>
        ); })}
        <div className="s-below">{beds.map((b) => { const is = b.name ? s.by(b.name) : undefined; return (
          <button key={b.from} style={{ left: `${b.from / way.length * 100}%`, width: `${b.n / way.length * 100}%` }} onClick={() => { stop(); onOpen(way[b.from]!.key, 'under'); }}>{is?.file && <Wave id="" mark={`${b.name} ${is.mark!}`} get={s.get(b.name)} secs={b.n * EACH} loop />}<span>{b.name ? `${readable(b.name)}${is?.file ? '' : ', not made yet'}` : 'Nothing goes on below'}</span></button>
        ); })}</div>
        {at >= 0 && <i className="s-head" ref={head} />}</div></div>
      {off.length > 0 && <p className="soft s-off">Also silent, on another way: {off.slice(0, 4).map((x) => <button key={x.key} className="link" onClick={() => onOpen(x.key, 'sound')}>{x.title}</button>)}{off.length > 4 && ` and ${off.length - 4} more`}</p>}
    </section>
  );
}
