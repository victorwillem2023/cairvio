import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { boxOf, comingBox, makeIt, settle, TALL, WIDE, type Box, type Goes, type How, type Spot, type Storm as Board, type Thought } from '../shared/storm';
import type { Drawing, Project, SessionInfo, SpikeRow } from '../shared/types';
import { ask } from '../shared/skills';
import { Composer } from './Composer';
import { Icon, type IconName } from './Icon';
import { Menu, type Item } from './Menu';
import { TRIED, useTried } from './Spike';
import { Sketching } from './Sketching';
import { said, Sheet } from './Studio';
import './storm.css';

const { cairvio } = window;
interface View { x: number; y: number; k: number }
const LEAST = 0.3, MOST = 1.6;
/** Each branch has its own colour, and what is mixed has two. */
const HUES = ['#e5ae52', '#7ab0ff', '#58c3c0', '#b9a0f2', '#e79ac0', '#ea9270'];
const mid = (b: Spot) => ({ x: b.x + WIDE / 2, y: b.y + 56 });
const wordsOf = (t: Thought) => [t.text, t.more].filter(Boolean).join(': ');
const keyOf = (r: SpikeRow) => r.session ?? r.topic;
const triedAt = (r: SpikeRow, at: Spot): Box => boxOf({ ...at, text: r.question, more: r.answer ?? '' });
const WAIT: Record<How, string> = { wild: 'Going wild', wilder: 'Going wilder', more: 'Looking for more like it', mix: 'Mixing them' };

/** Where the thought goes from here: the words stand in the box first, and nothing starts before they are sent. */
const ONWARD: Record<Goes | 'say', [title: string, icon: IconName, hint: string, after: string]> = {
  try: ['Try it out first', 'light', 'What do you want to find out?', 'It is built quickly in a folder of its own. You see what it taught you, and the code goes away again.'],
  real: ['Make it real', 'run', 'Say what you want to have', 'Your agent makes a plan first, and waits for your yes before it builds.'],
  keep: ['Keep it for later', 'board', 'What should the card say?', 'Your agent puts it with your cards, unless it is there already.'],
  say: ['Change the words', 'change', 'Say it in your own words', ''],
};
function Onward({ thought, to, onSend, onClose }: { thought: Thought; to: Goes | 'say'; onSend: (words: string) => Promise<void>; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [why, setWhy] = useState('');
  const [title, icon, hint, after] = ONWARD[to];
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog className="trycard" ref={box} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <h2><Icon name={icon} />{title}</h2>
      <p className="soft">{after}</p>
      <Composer placeholder={hint} first={wordsOf(thought)} onSend={(words) => { setWhy(''); const going = onSend(words); going.catch((e) => setWhy(said(e))); return going; }} />
      {why && <p className="red why">{why}</p>}
    </dialog>
  );
}

/** A free board to brainstorm on: drop a thought, let it go wild, mix two of them, and take one further when it is worth it. */
export function Storm({ project, sessions, onBack, onSession, onPage, onDrawing }: { project: Project; sessions: SessionInfo[]; onBack: () => void; onSession: (id: string) => void; onPage: (path: string) => void; onDrawing: (id: string) => void }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const tried = useTried(project.path);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  /** The view moves by itself, so it glides. */
  const [glide, setGlide] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; at: Spot; over: string | null } | null>(null);
  /** Waits for the thought to mix this one with. */
  const [mixing, setMixing] = useState<string | null>(null);
  const [mix, setMix] = useState<[string, string] | null>(null);
  const [going, setGoing] = useState<{ thought: Thought; to: Goes | 'say' } | null>(null);
  const [why, setWhy] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const opened = useRef(Date.now());
  const run = useCallback((what: Promise<unknown>) => { setWhy(''); what.catch((e) => setWhy(said(e))); return what; }, []);

  useEffect(() => {
    let here = true;
    cairvio.storm.get(project.path).then((s) => { if (here) setBoard(s); }, (e) => { if (here) setWhy(said(e)); });
    void cairvio.studio.list(project.path).then((l) => { if (here) setDrawings(l); }, () => undefined);
    const off = [cairvio.storm.onChange((now) => { if (now.project === project.path) setBoard(now.storm); }), cairvio.studio.onChange((d) => { if (d.project === project.path) setDrawings((l) => [d, ...l.filter((x) => x.id !== d.id)]); })];
    return () => { here = false; off.forEach((f) => f()); };
  }, [project.path]);

  const thoughts = board?.thoughts ?? [];
  const of = useMemo(() => new Map(thoughts.map((t) => [t.id, t])), [board]);
  /** Ideas that were tried without a thought here still belong on the board. */
  const loose = useMemo(() => (tried ?? []).filter((r) => !thoughts.some((t) => t.went?.session === r.session && r.session)), [tried, board]);
  const boxes = useMemo((): Box[] => [...thoughts.map(boxOf), ...loose.flatMap((r) => { const s = board?.spots[keyOf(r)]; return s ? [triedAt(r, s)] : []; }), ...(board?.coming ?? []).flatMap((c) => c.spots.map(boxOf))], [board, loose]);
  // a tried idea without a place gets one, and no card lies on another
  useEffect(() => {
    if (!board || !tried) return;
    const here = loose.filter((r, i) => i < 24 || board.spots[keyOf(r)]).map((r) => ({ key: keyOf(r), at: board.spots[keyOf(r)], tall: triedAt(r, { x: 0, y: 0 }).tall }));
    const mine = thoughts.map((t) => ({ key: t.id, at: { x: t.x, y: t.y }, tall: boxOf(t).tall + (t.went ? 32 : 0) + (t.odd ? 24 : 0) + 21 * Math.ceil((tried.find((r) => r.session === t.went?.session)?.answer?.length ?? 0) / 25) }));
    for (const [key, at] of settle([...mine, ...here], board.coming.flatMap((c) => c.spots.map(comingBox)))) void cairvio.storm.move(project.path, key, at);
  }, [board === null, tried === null]);

  const hues = useMemo(() => {
    const roots = thoughts.filter((t) => !t.from.some((f) => of.has(f))).sort((a, b) => a.at - b.at).map((t) => t.id);
    const branches = new Map(roots.map((r) => [r, thoughts.filter((t) => t.from.length === 1 && t.from[0] === r).map((t) => t.id)]));
    const found = new Map<string, string[]>();
    const look = (t: Thought, deep = 0): string[] => {
      const known = found.get(t.id);
      if (known) return known;
      const from = t.from.flatMap((f) => of.get(f) ?? []);
      const root = from.length === 1 ? roots.indexOf(from[0]!.id) : -1;
      const mine = root >= 0 ? [HUES[(root + 1 + (branches.get(from[0]!.id)!.indexOf(t.id) % (HUES.length - 1))) % HUES.length]!] : from.length && deep < 60 ? [...new Set(from.flatMap((f) => look(f, deep + 1)))].slice(0, 2) : [HUES[Math.max(roots.indexOf(t.id), 0) % HUES.length]!];
      found.set(t.id, mine);
      return mine;
    };
    thoughts.forEach((t) => look(t));
    return found;
  }, [board]);

  /** Brings these in sight, never closer than their own size. */
  const show = useCallback((all: Box[], moves = true, least = 0.01) => {
    const el = stage.current;
    if (!el || !all.length) return;
    const [l, t] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y))], [r, b] = [Math.max(...all.map((x) => x.x + WIDE)), Math.max(...all.map((x) => x.y + x.tall))];
    // smaller than somebody can zoom by hand when that is what it takes: "Show all" shows all
    const k = Math.max(least, Math.min(1, (el.clientWidth - 72) / (r - l), (el.clientHeight - 110) / (b - t)));
    setGlide(moves);
    setView({ k, x: el.clientWidth / 2 - ((l + r) / 2) * k, y: (el.clientHeight - 30) / 2 - ((t + b) / 2) * k });
  }, []);
  const ready = board !== null && tried !== null && loose.every((r, i) => i >= 24 || board.spots[keyOf(r)]);
  const fitted = useRef(false);
  useLayoutEffect(() => {
    if (!ready || fitted.current) return;
    fitted.current = true;
    // a full board opens at a size you can read
    if (boxes.length) show(boxes, false, 0.65); else setView({ k: 1, x: stage.current!.clientWidth / 2, y: stage.current!.clientHeight / 2 });
  }, [ready]);
  // what is on its way comes in sight, so the answer doesn't land where nobody looks
  const coming = board?.coming ?? [];
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const keys = new Set(coming.map((c) => `${c.key} ${c.spots[0]!.x} ${c.spots[0]!.y}`));
    const fresh = coming.filter((c) => !seen.current.has(`${c.key} ${c.spots[0]!.x} ${c.spots[0]!.y}`));
    seen.current = keys;
    if (fitted.current && fresh.length) show([...fresh.flatMap((c) => [...c.spots.map(boxOf), ...c.from.flatMap((f) => { const t = of.get(f); return t ? [boxOf(t)] : []; })])]);
  }, [board]);

  const world = (e: { clientX: number; clientY: number }): Spot => { const r = stage.current!.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k }; };
  const zoom = useCallback((by: number, at?: { clientX: number; clientY: number }, moves = false) => {
    const r = stage.current!.getBoundingClientRect(), px = at ? at.clientX - r.left : r.width / 2, py = at ? at.clientY - r.top : r.height / 2;
    setGlide(moves);
    setView((v) => { const k = Math.max(Math.min(LEAST, v.k), Math.min(MOST, v.k * by)); return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k }; });
  }, []);
  useEffect(() => {
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY / 300), e);
      else { setGlide(false); setView((v) => ({ ...v, x: v.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) })); }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoom]);

  const spotFor = (id: string): Spot | undefined => of.get(id) ?? board?.spots[id];
  const pick = (id: string) => {
    if (mixing) { if (id !== mixing && of.has(id)) { setMix([mixing, id]); setMixing(null); setPicked(null); } return; }
    setMix(null); setWhy(''); setPicked(id);
  };
  const place = (id: string, at: Spot) => {
    setBoard((b) => b && (of.has(id) ? { ...b, thoughts: b.thoughts.map((t) => (t.id === id ? { ...t, ...at } : t)) } : { ...b, spots: { ...b.spots, [id]: at } }));
    run(cairvio.storm.move(project.path, id, at));
  };
  const held = useRef<{ id: string | null; from: Spot; was: Spot; moved: boolean } | null>(null);
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('button, .tools')) return;
    const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id ?? null;
    held.current = { id, from: { x: e.clientX, y: e.clientY }, was: id ? spotFor(id)! : { x: view.x, y: view.y }, moved: false };
    stage.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const h = held.current;
    if (!h) return;
    const [dx, dy] = [e.clientX - h.from.x, e.clientY - h.from.y];
    if (!h.moved && Math.hypot(dx, dy) < 5) return;
    h.moved = true;
    setGlide(false);
    if (!h.id) return setView((v) => ({ ...v, x: h.was.x + dx, y: h.was.y + dy }));
    const over = of.has(h.id) ? document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest<HTMLElement>('[data-id]')?.dataset.id).find((x) => x && x !== h.id && of.has(x)) ?? null : null;
    setDrag({ id: h.id, at: { x: Math.round(h.was.x + dx / view.k), y: Math.round(h.was.y + dy / view.k) }, over });
  };
  const up = () => {
    const h = held.current;
    held.current = null;
    if (!h) return;
    if (!h.moved) { if (h.id) pick(h.id); else { setPicked(null); setMix(null); setMixing(null); } return; }
    if (drag?.over) { setMix([drag.id, drag.over]); setPicked(null); } else if (drag) place(drag.id, drag.at);
    setDrag(null);
  };

  const drop = (id: string) => { setPicked(null); run(cairvio.storm.drop(project.path, id)); };
  const wild = (how: How, from: string[]) => { setPicked(null); setMix(null); run(cairvio.storm.wild(project.path, how, from)); };
  const keys = (e: KeyboardEvent, id: string) => {
    if (e.target !== e.currentTarget) return;
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    const at = spotFor(id)!;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (picked === id) bar.current?.querySelector('button')?.focus(); else pick(id); }
    else if (e.key === 'Delete' && of.has(id)) { e.preventDefault(); drop(id); }
    else if (step && e.altKey) { e.preventDefault(); place(id, { x: at.x + step[0] * 24, y: at.y + step[1] * 24 }); }
    else if (step) {
      e.preventDefault();
      const near = [...thoughts.map((t) => ({ id: t.id, ...mid(t) })), ...loose.flatMap((r) => { const s = board?.spots[keyOf(r)]; return s ? [{ id: keyOf(r), ...mid(s) }] : []; })].filter((o) => o.id !== id)
        .map((o) => { const [dx, dy] = [o.x - mid(at).x, o.y - mid(at).y], along = dx * step[0] + dy * step[1]; return { id: o.id, along, off: Math.abs(dx * step[1]) + Math.abs(dy * step[0]) }; })
        .filter((o) => o.along > 0 && o.off <= o.along * 2.2).sort((a, b) => a.along + a.off * 2 - (b.along + b.off * 2))[0];
      if (near) stage.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(near.id)}"]`)?.focus();
    }
  };
  /** The board moves over when a card stands at its edge, or would once it is shown big enough to read. */
  const reveal = (el: Element) => {
    const [at, s] = [el.getBoundingClientRect(), stage.current!.getBoundingClientRect()], air = 24, up = Math.max(1, 0.85 / view.k);
    const [wide, tall] = [at.width * up, at.height * up], c = new DOMRect(at.x + (at.width - wide) / 2, at.y + (at.height - tall) / 2, wide, tall);
    const dx = c.left < s.left + 12 ? s.left + air - c.left : c.right > s.right - 12 ? s.right - air - c.right : 0, dy = c.top < s.top + 12 ? s.top + air - c.top : c.bottom > s.bottom - 12 ? s.bottom - air - c.bottom : 0;
    if (dx || dy) { setGlide(true); setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy })); }
  };
  const follow = (el: HTMLElement) => { if (el.matches(':focus-visible')) reveal(el); };
  useEffect(() => { const el = picked && stage.current!.querySelector(`[data-id="${CSS.escape(picked)}"]`); if (el) reveal(el); }, [picked]);
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || (!picked && !mix && !mixing)) return;
    e.stopPropagation();
    if (picked) stage.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(picked)}"]`)?.focus();
    setPicked(null); setMix(null); setMixing(null);
  };

  // the buttons hang on their card at their own size, whatever the board is zoomed to
  const hangs = mix ? mix[1] : picked;
  useLayoutEffect(() => {
    const el = bar.current, card = hangs && stage.current?.querySelector(`[data-id="${CSS.escape(hangs)}"]`);
    if (!el || !card) return;
    const put = () => {
      const [c, s] = [card.querySelector('.in')!.getBoundingClientRect(), stage.current!.getBoundingClientRect()];
      const below = c.bottom - s.top + 10, room = below + el.offsetHeight < s.height - 8;
      el.style.left = `${Math.max(10, Math.min(s.width - el.offsetWidth - 10, c.left - s.left + c.width / 2 - el.offsetWidth / 2))}px`;
      el.style.top = `${Math.max(8, room ? below : c.top - s.top - el.offsetHeight - 10)}px`;
    };
    put();
    // also while the board glides or the card grows
    const until = performance.now() + 420;
    let frame = requestAnimationFrame(function again() { put(); if (performance.now() < until) frame = requestAnimationFrame(again); });
    return () => cancelAnimationFrame(frame);
  });

  const add = (text: string) => {
    const el = stage.current!;
    const at = { x: (el.clientWidth / 2 - view.x) / view.k - WIDE / 2, y: (el.clientHeight / 2 - view.y) / view.k - TALL / 2 };
    return run(cairvio.storm.add(project.path, text, at).then((id) => { setMix(null); setPicked(id); }));
  };
  const onward = async (words: string) => {
    const { thought, to } = going!;
    if (to === 'say') await cairvio.storm.say(project.path, thought.id, words);
    else {
      const session = to === 'try' ? await cairvio.spikes.begin(project.path, words) : await cairvio.begin({ project: project.path, ...(to === 'keep' ? ask('idea', words) : { text: makeIt(words, project.cairvio), title: thought.text.slice(0, 80) }) });
      await cairvio.storm.went(project.path, thought.id, to, session).catch(() => undefined); // it runs, also when the thought is gone
      if (to !== 'keep') return onSession(session);
    }
    setGoing(null); setPicked(null);
  };

  /** How far something is that came out of a thought. */
  const wentOf = (t: Thought): { tone: string; icon: IconName; says: string; answer?: string | undefined } | null => {
    if (!t.went) return null;
    const row = tried?.find((r) => r.session === t.went!.session);
    if (t.went.as === 'try') { const [says, tone, icon] = TRIED[row?.state ?? 'trying']; return { says, tone, icon, answer: row?.answer }; }
    if (t.went.as === 'keep') return { says: 'Kept for later', tone: 'soft', icon: 'board' };
    return sessions.find((s) => s.id === t.went!.session)?.stages.includes('commit') ? { says: 'Built', tone: 'green', icon: 'ok' } : { says: 'Being made', tone: 'blue', icon: 'run' };
  };
  const atOf = (id: string, at: Spot) => (drag?.id === id ? drag.at : at);
  const style = (id: string, at: Spot, more: CSSProperties = {}): CSSProperties => { const s = atOf(id, at); return { transform: `translate(${s.x}px, ${s.y}px)`, width: WIDE, ...more }; };
  const line = (key: string, a: Spot, b: Spot, hue: string, how = '') => { const [p, q] = [mid(a), mid(b)], bend = (q.x - p.x) * 0.35; return <path key={key} className={how} stroke={hue} pathLength={1} d={`M${p.x} ${p.y}C${p.x + bend} ${p.y} ${q.x - bend} ${q.y} ${q.x} ${q.y}`} />; };

  const chosen = picked ? of.get(picked) : undefined;
  const chosenRow = picked ? loose.find((r) => keyOf(r) === picked) : undefined;
  const sketch = chosen?.drawing ? drawings.find((d) => d.id === chosen.drawing) : undefined;
  const further: Item[] = [...(project.cairvio ? [{ value: 'try', label: ONWARD.try[0], mark: <Icon name="light" />, act: true }] : []), { value: 'real', label: ONWARD.real[0], mark: <Icon name="run" />, act: true }, ...(project.cairvio ? [{ value: 'keep', label: ONWARD.keep[0], mark: <Icon name="board" />, act: true }] : [])];
  const others: Item[] = [{ value: 'mix', label: 'Mix it with another', mark: <Icon name="fork" />, act: true, off: thoughts.length < 2 }, { value: 'say', label: ONWARD.say[0], mark: <Icon name="change" />, act: true }, { value: 'drop', label: 'Drop it', mark: <Icon name="close" />, act: true, apart: true }];
  const empty = ready && !boxes.length;

  return (
    <main className="main storm" onKeyDown={escape}>
      <header className="top">
        <button className="tool" aria-label="Back to what’s next" onClick={onBack}><Icon name="back" /></button><h1>Ideas</h1>
        {board?.back && <button className="button quiet" onClick={() => run(cairvio.storm.undrop(project.path))}><Icon name="undo" size={14} />Put it back</button>}
        <button className="button" disabled={!board || coming.some((c) => !c.from.length)} onClick={() => wild('wild', [])}><Icon name="start" size={14} />Surprise me</button>
      </header>
      <div className={`surface ${mixing ? 'choosing' : ''}`} ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { held.current = null; setDrag(null); }}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${28 * view.k}px ${28 * view.k}px` }}>
        <div className={`world ${glide ? 'glide' : ''}`} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, '--up': Math.max(1, 0.85 / view.k) } as CSSProperties}>
          <svg aria-hidden="true" width="1" height="1">
            {thoughts.flatMap((t) => t.from.flatMap((f, i) => { const from = of.get(f); return from ? [line(`${f} ${t.id}`, atOf(f, from), atOf(t.id, t), hues.get(t.id)?.[Math.min(i, (hues.get(t.id)?.length ?? 1) - 1)] ?? HUES[0]!, `${t.at > opened.current ? 'fresh' : ''} n${i}`)] : []; }))}
            {coming.flatMap((c) => c.spots.flatMap((s, i) => c.from.flatMap((f) => { const from = of.get(f); return from ? [line(`${c.key} ${f} ${i}`, atOf(f, from), s, hues.get(f)?.[0] ?? HUES[0]!, 'thinking')] : []; })))}
          </svg>
          {coming.flatMap((c) => c.spots.map((s, i) => <span key={`${c.key} ${i}`} className="ghost" aria-hidden="true" style={{ ...style('', s), height: 104, '--i': i, '--hue': c.from[0] ? hues.get(c.from[0])?.[0] : HUES[i % HUES.length] } as CSSProperties}><i /><i /><i /></span>))}
          {thoughts.map((t) => {
            const [hue, hue2] = hues.get(t.id) ?? HUES, went = wentOf(t), d = t.drawing ? drawings.find((x) => x.id === t.drawing) : undefined, v = d?.rounds.findLast((r) => r.versions.length)?.versions[0];
            const born = t.from.flatMap((f) => of.get(f) ?? [])[0];
            return (
              <div
                key={t.id} data-id={t.id} role="button" tabIndex={0} aria-pressed={picked === t.id} aria-label={[wordsOf(t), t.odd && 'A strange one', went?.says].filter(Boolean).join('. ')}
                className={`thought ${t.by === 'you' ? 'own' : ''} ${t.odd ? 'odd' : ''} ${picked === t.id ? 'picked' : ''} ${drag?.id === t.id ? 'lifted' : ''} ${drag?.over === t.id || mix?.includes(t.id) ? 'both' : ''}`}
                style={style(t.id, t, { '--hue': hue, '--hue2': hue2 ?? hue } as CSSProperties)} onKeyDown={(e) => keys(e, t.id)} onFocus={(e) => follow(e.currentTarget)}
              >
                <div className="in" style={t.at > opened.current ? ({ '--dx': `${(born?.x ?? t.x) - t.x}px`, '--dy': `${(born?.y ?? t.y) - t.y}px`, animationName: 'born' } as CSSProperties) : undefined}>
                  {t.odd && <span className="tag">A strange one</span>}
                  {d && <span className="sketch">{v ? <Sheet d={d} v={v} /> : d.state === 'drawing' ? <><Sketching /><small>{d.doing ?? 'Drawing it'}</small></> : <small className="amber">The sketch stopped. Try it again.</small>}</span>}
                  <strong>{t.text}</strong>
                  {t.more && <p>{t.more}</p>}
                  {went && <button className={`went ${went.tone}`} onClick={() => onSession(t.went!.session)}><Icon name={went.icon} size={14} />{went.says}</button>}
                  {went?.answer && <p className="gave">{went.answer}</p>}
                </div>
              </div>
            );
          })}
          {loose.map((r) => {
            const key = keyOf(r), at = board?.spots[key], [says, tone, icon] = TRIED[r.state];
            return at && (
              <div key={key} data-id={key} role="button" tabIndex={0} aria-pressed={picked === key} aria-label={`You tried: ${r.question}. ${says}. ${r.answer ?? ''}`} className={`thought was ${picked === key ? 'picked' : ''} ${drag?.id === key ? 'lifted' : ''}`} style={style(key, at)} onKeyDown={(e) => keys(e, key)} onFocus={(e) => follow(e.currentTarget)}>
                <div className="in"><span className={`${tone} mark`}><Icon name={icon} size={14} />{says}</span><strong>{r.question}</strong>{r.answer && <p>{r.answer}</p>}</div>
              </div>
            );
          })}
        </div>
        {empty && <div className="invite"><h2>What if your app could…</h2><p className="soft">Drop any thought below. A wish, a problem, something silly. Then let it go wild.</p></div>}
        {(chosen || chosenRow || mix) && !drag && (
          <div className="tools" ref={bar} role="toolbar" aria-label={mix ? 'Mix these two' : 'What to do with it'}>
            {mix ? <>
              <button className="button main" autoFocus onClick={() => wild('mix', mix)}><Icon name="fork" size={14} />Mix these two</button>
              <button className="tool" aria-label="Don’t mix them" onClick={() => setMix(null)}><Icon name="close" size={15} /></button>
            </> : chosen ? <>
              <button className="button" disabled={coming.some((c) => c.key === chosen.id)} onClick={() => wild(chosen.by === 'claude' ? 'wilder' : 'wild', [chosen.id])}><Icon name="start" size={14} />{chosen.by === 'claude' ? 'Wilder' : 'Go wild'}</button>
              {chosen.by === 'claude' && <button className="button" disabled={coming.some((c) => c.key === chosen.id)} onClick={() => wild('more', [chosen.id])}>More like this</button>}
              {sketch?.rounds.some((r) => r.versions.length) ? <button className="button" onClick={() => onDrawing(sketch.id)}><Icon name="studio" size={14} />Open the sketch</button> : <button className="button" disabled={sketch?.state === 'drawing'} onClick={() => run(cairvio.storm.sketch(project.path, chosen.id))}><Icon name="studio" size={14} />Sketch it</button>}
              <Menu label="Go on with it" items={further} onPick={(to) => setGoing({ thought: chosen, to: to as Goes })} className="boxed">Go on with it<Icon name="down" size={14} /></Menu>
              <Menu label="More to do with it" items={others} onPick={(what) => { if (what === 'drop') drop(chosen.id); else if (what === 'say') setGoing({ thought: chosen, to: 'say' }); else { setMixing(chosen.id); setPicked(null); } }} className="tool"><Icon name="more" /></Menu>
            </> : <button className="button" onClick={() => (chosenRow!.session ? onSession(chosenRow!.session) : onPage(chosenRow!.page!))}>See what it taught</button>}
          </div>
        )}
        {mixing && <p className="tip">Now press the thought to mix it with</p>}
        <div className="tools corner" role="group" aria-label="Zoom">
          <button className="tool" aria-label="Zoom out" onClick={() => zoom(1 / 1.25, undefined, true)}><Icon name="less" size={15} /></button>
          <button className="tool" aria-label="Zoom in" onClick={() => zoom(1.25, undefined, true)}><Icon name="plus" size={15} /></button>
          <button className="button quiet" disabled={!boxes.length} onClick={() => show(boxes)}>Show all</button>
        </div>
      </div>
      <footer className="dock"><div className="column">
        <Composer placeholder="Drop a thought" onSend={add} />
        <p className={why ? 'red' : 'soft'} role="status">{why || (coming.length ? `${WAIT[coming.at(-1)!.how]}…` : 'A thought is free. Going wild and sketching use a little of your plan.')}</p>
      </div></footer>
      {going && <Onward {...going} onSend={onward} onClose={() => setGoing(null)} />}
    </main>
  );
}
