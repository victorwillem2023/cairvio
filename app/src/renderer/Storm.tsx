import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { isGameIdea } from '../shared/starting';
import { boxOf, comingBox, isAwake, isLoose, makeIt, settle, TALL, WIDE, type Box, type Coming, type Goes, type How, type Spot, type Storm as Board, type Thought, type Topic } from '../shared/storm';
import type { Drawing, Project, SessionInfo, SpikeRow } from '../shared/types';
import { ask } from '../shared/skills';
import { lookLines } from '../shared/think';
import { Composer } from './Composer';
import { Icon, type IconName } from './Icon';
import { Menu, type Item } from './Menu';
import { TRIED, useTried } from './Spike';
import { OneConcept } from './OneConcept';
import { ONWARD, Onward, wordsOf } from './Onward';
import { usePen } from './pen';
import { useStormHands } from './StormHands';
import { bring } from './wall-picture';
import { inSight } from './in-sight';
import { WallTop, Zoom } from './WallTop';
import { said } from './Studio';
import { Art, ComingCard, HUES, hueOf, Thread, useLive, WallCard, type Went } from './WallCard';
import './storm.css';

const { cairvio } = window;
interface View { x: number; y: number; k: number }
const LEAST = 0.3, MOST = 1.6;
const mid = (b: Spot) => ({ x: b.x + WIDE / 2, y: b.y + 56 });
const keyOf = (r: SpikeRow) => r.session ?? r.topic;
const triedAt = (r: SpikeRow, at: Spot): Box => boxOf({ ...at, text: r.question, more: r.answer ?? '' });
const WAIT: Record<How, string> = { wild: 'They are thinking along', wilder: 'Going wilder', more: 'Looking for more like it', mix: 'Mixing them', change: 'Changing it', answer: 'Answering your note' };
const kindOf = (t: Thought) => (t.asks ? 'ask' : t.by === 'you' ? (t.art?.startsWith('data:') ? 'photo' : 'own') : t.find ? 'find' : 'idea');
/** A free board to brainstorm on: drop a thought, let it go wild, mix two of them, and take one further when it is worth it. */
export function Storm({ project, sessions, onBack, onSession, onPage, onDrawing, onStart, about, topic }: { /** It opens for this: the thought they start from, which is put on the board when it isn't there yet. */ about?: { id: string; fresh: boolean } | { say: string }; topic?: Topic; /** Only for a board without a project: makes one of it. */ onStart?: () => Promise<void>; project: Project; sessions: SessionInfo[]; onBack: () => void; onSession: (id: string) => void; onPage: (path: string) => void; onDrawing: (id: string) => void }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const tried = useTried(project.path);
  /** Asking for what players say, about a game that is named. */
  const [asking, setAsking] = useState(false);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  /** The view moves by itself, so it glides. */
  const [glide, setGlide] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; at: Spot; over: string | null } | null>(null);
  /** Waits for the thought to mix this one with. */
  const [mixing, setMixing] = useState<string | null>(null);
  const [mix, setMix] = useState<string[] | null>(null);
  const [going, setGoing] = useState<{ thought: Thought; to: Goes | 'say' } | null>(null);
  /** The idea that the words in the box will change. */
  const [changing, setChanging] = useState<string | null>(null);
  /** The words in the box are a note on it, and not a change. */
  const [noting, setNoting] = useState(false);
  /** The page with the one concept is open. */
  const [one, setOne] = useState(false);
  const live = useLive(project.path), own = isLoose(project.path), file = useRef<HTMLInputElement>(null);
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
  const boxes = useMemo((): Box[] => [...thoughts.map(boxOf), ...loose.flatMap((r) => { const s = board?.spots[keyOf(r)]; return s ? [triedAt(r, s)] : []; }), ...(board?.coming ?? []).flatMap((c) => c.spots.map(comingBox))], [board, loose]);
  // a tried idea without a place gets one, and no card lies on another
  useEffect(() => {
    if (!board || !tried) return;
    const here = loose.filter((r, i) => i < 24 || board.spots[keyOf(r)]).map((r) => ({ key: keyOf(r), at: board.spots[keyOf(r)], tall: triedAt(r, { x: 0, y: 0 }).tall }));
    const mine = thoughts.map((t) => ({ key: t.id, at: { x: t.x, y: t.y }, tall: boxOf({ ...t, by: 'claude' }).tall + (t.went ? 32 : 0) + 21 * Math.ceil((tried.find((r) => r.session === t.went?.session)?.answer?.length ?? 0) / 25) }));
    for (const [key, at] of settle([...mine, ...here], board.coming.flatMap((c) => c.spots.map(comingBox)))) void cairvio.storm.move(project.path, key, at);
  }, [board === null, tried === null]);

  /** The person moved or zoomed the board since it last went somewhere by itself. */
  const moved = useRef(false);
  /** Brings these in sight, never closer than their own size. */
  const show = useCallback((all: Box[], moves = true, least = 0.01) => {
    const el = stage.current;
    if (!el || !all.length) return;
    setGlide(moves);
    moved.current = false;
    setView(inSight(all, el, least));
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
    const landed = seen.current.size > 0 && !keys.size;
    seen.current = keys;
    // all of it is there now, and real cards are taller than the empty places were
    if (fitted.current && landed && !moved.current) show(boxes, true, 0.5);
    if (fitted.current && fresh.length) show([...fresh.flatMap((c) => [...c.spots.map(comingBox), ...c.from.flatMap((f) => { const t = of.get(f); return t ? [boxOf(t)] : []; })])]);
  }, [board]);

  const world = (e: { clientX: number; clientY: number }): Spot => { const r = stage.current!.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k }; };
  const zoom = useCallback((by: number, at?: { clientX: number; clientY: number }, moves = false) => {
    const r = stage.current!.getBoundingClientRect(), px = at ? at.clientX - r.left : r.width / 2, py = at ? at.clientY - r.top : r.height / 2;
    setGlide(moves); moved.current = true;
    setView((v) => { const k = Math.max(Math.min(LEAST, v.k), Math.min(MOST, v.k * by)); return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k }; });
  }, []);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY / 300), e);
      else { setGlide(false); moved.current = true; setView((v) => ({ ...v, x: v.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) })); }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoom, one]);

  const pen = usePen({ project: project.path, board, stage, world, zoom: view.k, run, onRing: (ids) => { setMixing(null); if (ids.length > 1) { setPicked(null); setMix(ids); } else { setMix(null); setPicked(ids[0]!); } } });
  useStormHands({ project: project.path, own, board, picked: mix ?? (picked ? [picked] : []), pen, onPick: (ids) => { setMixing(null); setPicked(ids.length === 1 ? ids[0]! : null); setMix(ids.length > 1 ? ids : null); }, onThink: (id) => { void wild('wild', [id]); }, onAll: () => show(boxes), onZoom: (by) => zoom(by, undefined, true), middle: () => { const el = stage.current!; return { x: (el.clientWidth / 2 - view.x) / view.k - WIDE / 2, y: (el.clientHeight / 2 - view.y) / view.k - TALL / 2 }; } });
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
    if (e.button !== 0 || (e.target as Element).closest('button, a, .tools')) return;
    const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id ?? null;
    if (pen.on) { stage.current!.setPointerCapture(e.pointerId); return pen.down(e, id); }
    held.current = { id, from: { x: e.clientX, y: e.clientY }, was: id ? spotFor(id)! : { x: view.x, y: view.y }, moved: false };
    stage.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (pen.on) return pen.move(e);
    const h = held.current;
    if (!h) return;
    const [dx, dy] = [e.clientX - h.from.x, e.clientY - h.from.y];
    if (!h.moved && Math.hypot(dx, dy) < 5) return;
    h.moved = true;
    setGlide(false);
    if (!h.id) moved.current = true;
    if (!h.id) return setView((v) => ({ ...v, x: h.was.x + dx, y: h.was.y + dy }));
    const over = of.has(h.id) ? document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest<HTMLElement>('[data-id]')?.dataset.id).find((x) => x && x !== h.id && of.has(x)) ?? null : null;
    setDrag({ id: h.id, at: { x: Math.round(h.was.x + dx / view.k), y: Math.round(h.was.y + dy / view.k) }, over });
  };
  const up = () => {
    if (pen.on) { const pressed = pen.up(); if (pressed !== undefined) { if (pressed) pick(pressed); else { setPicked(null); setMix(null); } } return; }
    const h = held.current;
    held.current = null;
    if (!h) return;
    if (!h.moved) { if (h.id) pick(h.id); else { setPicked(null); setMix(null); setMixing(null); } return; }
    if (drag?.over) { setMix([drag.id, drag.over]); setPicked(null); } else if (drag) place(drag.id, drag.at);
    setDrag(null);
  };

  const drop = (id: string) => { setPicked(null); run(cairvio.storm.drop(project.path, id)); };
  const wild = (how: How, from: string[], words?: string) => { setPicked(null); setMix(null); const asked = run(pen.seen(from).then((seen) => cairvio.storm.wild(project.path, how, from, words, seen))); asked.catch(() => undefined); return asked; };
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
    if (e.key !== 'Escape' || (!picked && !mix && !mixing && !pen.on)) return;
    e.stopPropagation();
    if (!picked && !mix && !mixing) return pen.off();
    if (picked) stage.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(picked)}"]`)?.focus();
    setPicked(null); setMix(null); setMixing(null);
  };

  // the buttons hang on their card at their own size, whatever the board is zoomed to
  const hangs = mix ? mix.at(-1)! : picked;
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
    // when it doesn't work out, the words wait in the box of this same idea
    if (asking) { setAsking(false); return run(cairvio.storm.players(project.path, text)); }
    if (changing) { setChanging(null); return wild(noting ? 'answer' : 'change', [changing], text); }
    // the words are on the board at once; what the three make of it comes after
    return run(cairvio.storm.add(project.path, text, at, topic).then((id) => { setMix(null); setPicked(null); if (isAwake(board!)) void wild('wild', [id]); }));
  };
  const addPicture = (f: File | undefined) => {
    const el = stage.current!;
    if (f) run(bring(project.path, f, { x: (el.clientWidth / 2 - view.x) / view.k - WIDE / 2, y: (el.clientHeight / 2 - view.y) / view.k - 140 }));
  };
  const openConcept = () => { setPicked(null); setOne(true); setWhy(''); };
  const make = () => { openConcept(); run(cairvio.storm.concept(project.path)); };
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
  const wentOf = (t: Thought): Went | null => {
    if (!t.went) return null;
    const row = tried?.find((r) => r.session === t.went!.session);
    if (t.went.as === 'try') { const [says, tone, icon] = TRIED[row?.state ?? 'trying']; return { says, tone, icon, answer: row?.answer }; }
    if (t.went.as === 'keep') return { says: 'Kept for later', tone: 'soft', icon: 'board' };
    return sessions.find((s) => s.id === t.went!.session)?.stages.includes('commit') ? { says: 'Built', tone: 'green', icon: 'ok' } : { says: 'Being made', tone: 'blue', icon: 'run' };
  };
  const atOf = (id: string, at: Spot) => (drag?.id === id ? drag.at : at);
  const style = (id: string, at: Spot, more: CSSProperties = {}): CSSProperties => { const s = atOf(id, at); return { transform: `translate(${s.x}px, ${s.y}px)`, width: WIDE, ...more }; };

  const chosen = picked ? of.get(picked) : undefined;
  const chosenRow = picked ? loose.find((r) => keyOf(r) === picked) : undefined;
  const sketch = chosen?.drawing ? drawings.find((d) => d.id === chosen.drawing) : undefined;
  const further: Item[] = [...(project.cairvio ? [{ value: 'try', label: ONWARD.try[0], mark: <Icon name="light" />, act: true }] : []), { value: 'real', label: ONWARD.real[0], mark: <Icon name="run" />, act: true }, ...(project.cairvio ? [{ value: 'keep', label: ONWARD.keep[0], mark: <Icon name="board" />, act: true }] : [])];
  const kind = chosen && kindOf(chosen), drawn = sketch?.rounds.some((x) => x.versions.length), first = thoughts.find((t) => t.by === 'you')?.id, play = board?.play ?? thoughts.some((t) => t.by === 'you' && isGameIdea(t.text));
  const others: Item[] = [...(pen.drawnOn(picked ?? '') ? [{ value: 'rub', label: 'Rub out what you drew', mark: <Icon name="undo" />, act: true }] : []), ...(own || kind === 'photo' || kind === 'ask' ? [] : [{ value: 'draw', label: drawn ? 'Open the drawing' : 'Draw it in the Studio', mark: <Icon name="studio" />, act: true, off: sketch?.state === 'drawing' }]), { value: 'say', label: kind === 'photo' ? 'Give it another name' : ONWARD.say[0], mark: <Icon name="change" />, act: true }, { value: 'drop', label: kind === 'find' ? 'Not this' : 'Drop it', mark: <Icon name="close" />, act: true, apart: true }];
  const other = (t: Thought, what: string) => {
    if (what === 'drop') drop(t.id);
    else if (what === 'rub') pen.rub(t.id);
    else if (what === 'say') setGoing({ thought: t, to: 'say' });
    else if (drawn) onDrawing(sketch!.id);
    else run(cairvio.storm.sketch(project.path, t.id));
  };
  const busy = chosen !== undefined && coming.some((c) => c.from.length === 1 && c.from[0] === chosen.id);
  const kept = thoughts.filter((t) => t.kept), concept = board?.concept, same = !!concept && concept.of.length === kept.length && kept.every((t) => concept.of.includes(t.id));
  // opened from somewhere else: they start thinking about that at once, because that is what was pressed
  const began = useRef(false);
  useEffect(() => {
    if (!ready || !about || began.current) return;
    began.current = true;
    const there = 'say' in about ? thoughts.find((t) => t.text === about.say) : of.get(about.id);
    if (there) show([boxOf(there), ...thoughts.filter((t) => t.from.includes(there.id)).map(boxOf)], false, 0.65);
    if ('say' in about) { if (!there) void add(about.say); } else if (about.fresh && isAwake(board!)) void wild('wild', [about.id]);
  }, [ready]);
  const start = () => { run(onStart!()); }, change = changing ? of.get(changing) : undefined;
  const empty = ready && !boxes.length;

  if (one) {
    const asThought = concept && { id: '', text: concept.name, more: concept.say, by: 'claude' as const, from: [], x: 0, y: 0, at: 0 };
    return (
      <>
        <OneConcept c={concept} thoughts={thoughts} why={why} changed={!same} onBack={() => { setOne(false); setWhy(''); }} onAgain={make} onStop={() => run(cairvio.storm.conceptStop(project.path))}
          end={onStart ? <button className="button main" onClick={start}>Start from this</button> : concept?.page && <button className="button main" onClick={() => setGoing({ thought: asThought!, to: 'real' })}>{ONWARD.real[0]}</button>} />
        {going && <Onward {...going} onSend={onward} onClose={() => setGoing(null)} />}
      </>
    );
  }
  return (
    <main className="main storm" onKeyDown={escape}>
      <WallTop topic={topic} {...{ own, board, coming, play, kept: kept.length, same }} onBack={onBack} onMind={(m, on) => run(cairvio.storm.mind(project.path, m, on))} onUndrop={() => run(cairvio.storm.undrop(project.path))} onSurprise={() => void wild('wild', [])} onConcept={concept && (same || !concept.page || !kept.length) ? openConcept : make} onStart={onStart && start} ready={topic ? lookLines(thoughts, board?.ties).length > 0 : !!first} />
      <div className={`surface ${mixing ? 'choosing' : ''} ${pen.look}`} ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { held.current = null; pen.stop(); setDrag(null); }}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${28 * view.k}px ${28 * view.k}px` }}>
        <div className={`world ${glide ? 'glide' : ''}`} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, '--up': Math.max(1, 0.85 / view.k) } as CSSProperties}>
          <svg aria-hidden="true" width="1" height="1">
            {thoughts.flatMap((t) => t.from.flatMap((f) => { const from = of.get(f); return from && f !== first ? [<Thread key={`${f} ${t.id}`} a={atOf(f, from)} b={atOf(t.id, t)} wide={WIDE} />] : []; }))}
            {coming.flatMap((c) => c.spots.flatMap((s, i) => c.from.flatMap((f) => { const from = of.get(f); return from && f !== first ? [<Thread key={`${c.key} ${f} ${i}`} a={atOf(f, from)} b={s} wide={WIDE} busy />] : []; })))}
          </svg>
          {coming.flatMap((c) => c.spots.map((s, i) => <ComingCard key={`${c.key} ${i}`} zoom={view.k} guests={board?.guests} mind={c.mind} about={c.about} part={live[c.key]?.[i]} draws={live[c.key]?.length === i + 1} play={play} topic={c.from.map((f) => of.get(f)?.topic).find(Boolean)} style={style('', s)} />))}
          {thoughts.map((t) => (
            <WallCard
              key={t.id} t={t} guests={board?.guests} play={play} drawing={t.drawing ? drawings.find((x) => x.id === t.drawing) : undefined} went={wentOf(t)} pressed={picked === t.id} fresh={t.at > opened.current}
              state={`${picked === t.id ? 'picked' : ''} ${drag?.id === t.id ? 'lifted' : ''} ${drag?.over === t.id || mix?.includes(t.id) ? 'both' : ''}`}
              style={style(t.id, t, { '--hue': hueOf(t, board?.guests) } as CSSProperties)} onKeys={(e) => keys(e, t.id)} onFocus={(e) => follow(e.currentTarget)} onKeep={(on) => { run(cairvio.storm.keep(project.path, t.id, on)); }} onAnswer={(a) => { run(cairvio.storm.answer(project.path, t.id, a)); }} onSession={onSession}
            />
          ))}
          {pen.layer}
          {loose.map((r) => {
            const key = keyOf(r), at = board?.spots[key], [says, tone, icon] = TRIED[r.state];
            return at && (
              <div key={key} data-id={key} role="button" tabIndex={0} aria-pressed={picked === key} aria-label={`You tried: ${r.question}. ${says}. ${r.answer ?? ''}`} className={`thought was ${picked === key ? 'picked' : ''} ${drag?.id === key ? 'lifted' : ''}`} style={style(key, at)} onKeyDown={(e) => keys(e, key)} onFocus={(e) => follow(e.currentTarget)}>
                <div className="in"><span className={`${tone} mark`}><Icon name={icon} size={14} />{says}</span><strong>{r.question}</strong>{r.answer && <p>{r.answer}</p>}</div>
              </div>
            );
          })}
        </div>
        {empty && <div className="invite"><h2>What if {own ? 'there was' : 'your app could'}…</h2><p className="soft">Throw something in below: a wish, a problem, a picture you like. The three think along and sketch it.</p></div>}
        {(chosen || chosenRow || mix) && !drag && (
          <div className="tools" ref={bar} role="toolbar" aria-label={mix ? 'What to do with these' : 'What to do with it'}>
            {mix ? <>
              <button className="button main" autoFocus onClick={() => wild('mix', mix)}><Icon name="fork" size={14} />{mix.length > 2 ? `Make one of these ${mix.length}` : 'Mix these two'}</button>
              <button className="button" onClick={() => wild('more', mix)}>More in this direction</button>
              <button className="tool" aria-label="Don’t do anything with them" onClick={() => setMix(null)}><Icon name="close" size={15} /></button>
            </> : chosen ? <>
              {kind === 'ask' ? <button className="button" disabled={busy || !chosen.asks?.given} title={chosen.asks?.given ? undefined : 'Choose an answer first'} onClick={() => wild('wild', [chosen.id])}><Icon name="start" size={14} />Think on with this answer</button> : kind === 'idea' ? <>
                {pen.drawnOn(chosen.id) && <button className="button main" disabled={busy} onClick={() => wild('change', [chosen.id])}>Change it as I drew</button>}
                <button className="button" disabled={busy} onClick={() => wild('more', [chosen.id])}>3 variations</button>
                <button className="button" disabled={busy} onClick={() => wild('wilder', [chosen.id])}>Wilder</button>
                <button className="button" disabled={busy} onClick={() => { setNoting(false); setChanging(chosen.id); setPicked(null); }}>Change it</button>
                <button className="button" disabled={busy} onClick={() => { setNoting(true); setChanging(chosen.id); setPicked(null); }}>Write a note</button>
              </> : <button className="button" disabled={busy} onClick={() => wild('wild', [chosen.id])}><Icon name="start" size={14} />Think along</button>}
              {kind === 'photo' && <button className="button" disabled={busy} onClick={() => { setPicked(null); run(cairvio.storm.look(project.path, chosen.id)); }}><Icon name="see" size={14} />Find more in it</button>}
              {kind !== 'ask' && <button className="button" disabled={thoughts.length < 2} onClick={() => { setMixing(chosen.id); setPicked(null); }}>Mix</button>}
              {!own && kind !== 'photo' && kind !== 'ask' && <Menu label="Go on with it" items={further} onPick={(to) => setGoing({ thought: chosen, to: to as Goes })} className="boxed">Go on with it<Icon name="down" size={14} /></Menu>}
              <Menu label="More to do with it" items={others} onPick={(what) => other(chosen, what)} className="tool"><Icon name="more" /></Menu>
            </> : <button className="button" onClick={() => (chosenRow!.session ? onSession(chosenRow!.session) : onPage(chosenRow!.page!))}>See what it taught</button>}
          </div>
        )}
        {pen.on && !mixing && <p className="tip pen">Circle what you like, draw a line between two, or draw on one</p>}
        {mixing && <p className="tip">Now press the thought to mix it with</p>}
        <Zoom none={!boxes.length} onZoom={(by) => zoom(by, undefined, true)} onAll={() => show(boxes)}>{pen.buttons}</Zoom>
      </div>
      <footer className="dock"><div className="column">
        {change && <p className="changes">{change.art && <Art art={change.art} />}<span>{noting ? 'A note on' : 'Change'} “{change.text}”</span><button className="tool" aria-label={noting ? 'Don’t write a note' : 'Don’t change it'} onClick={() => setChanging(null)}><Icon name="close" size={14} /></button></p>}
        {asking && !change && <p className="changes"><span>What players praise and complain about, from reviews on Steam</span>{first && <button className="button" onClick={() => { setAsking(false); run(cairvio.storm.players(project.path, '')); }}>Find games like mine</button>}<button className="tool" aria-label="Don’t read reviews" onClick={() => setAsking(false)}><Icon name="close" size={14} /></button></p>}
        <Composer key={changing ?? (asking ? 'players' : 'new')} keep={`ideas ${project.path} ${changing ?? (asking ? 'players' : '')}`} focus={!!changing || asking} placeholder={change ? noting ? 'Write to them, and they answer here' : 'What should be different?' : asking ? 'Name a game, or paste its page on Steam' : 'Throw something in'} onSend={add} onFiles={(all) => addPicture(all.find((f) => f.type.startsWith('image/')))} before={<Menu label="Add something else" className="tool" onPick={(what) => { if (what === 'players') { setChanging(null); setAsking(true); } else file.current?.click(); }} items={[{ value: 'picture', label: 'A picture', hint: 'What makes it work comes beside it', mark: <Icon name="see" />, act: true }, { value: 'players', label: 'What players say', hint: 'About games like yours, on Steam', mark: <Icon name="ear" />, act: true }]}><Icon name="plus" size={16} /></Menu>} />
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { addPicture(e.target.files?.[0]); e.target.value = ''; }} />
        <p className={why ? 'red' : 'soft'} role="status">{why || (coming.length ? <>{coming.at(-1)!.mind ? WAIT[coming.at(-1)!.how] : coming.at(-1)!.about ? 'Reading what players say about these games' : 'Looking at your picture'}. <button className="link" onClick={() => run(cairvio.storm.stop(project.path))}>Stop</button></> : 'Every picture is a sketch. Each round uses a little of your Claude plan.')}</p>
      </div></footer>
      {going && <Onward {...going} onSend={onward} onClose={() => setGoing(null)} />}
    </main>
  );
}
