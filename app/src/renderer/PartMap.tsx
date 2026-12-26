import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { isOld, isOwnGroup, kindName, NEEDS, type Spot } from '../shared/partmap';
import { changedBelow, codeMoved, inside, leaning, names, usedBy, usesOf, type Piece } from '../shared/rounds';
import { busyLine, layerOf } from '../shared/agent-now';
import { isMine, type MapMark } from '../shared/mapink';
import type { Look } from '../shared/cast';
import type { SessionInfo } from '../shared/types';
import { Icon } from './Icon';
import { useLit } from './lights';
import { isOnlySaid } from './PartBlocks';
import { PartFace, StepDot, workOn } from './PartFace';
import { mineOf, useInkOnMap } from './MapInk';
import { useMapHands } from './MapHands';
import { callInBar } from './callin';
import { Into } from './slots';
import { WhoIsHere } from './WhoIsHere';
import { useWhoFold, WhoPanel } from './WhoPanel';
import { InNext } from './PartPage';
import { areaOf, CARD, placed } from './partlayout';
import { inSight, useCamera } from './useCamera';
import type { PartMapNow } from './usePartMap';
import './partmap.css';

export interface Lies { layer: string; on: string }
interface Props {
  /** The mark that is open from the start. */ first?: string | undefined; /** It is open: next time the map opens without it. */ onFirst?: () => void;
  map: PartMapNow; name: string; sessions: SessionInfo[]; looks: Record<string, Look | null>;
  /** In which part they are, and which card is picked. */
  lies: Lies; onLies: (to: Lies) => void;
  onOpen: (key: string) => void; onSession: (id: string) => void;
  /** What they look for. */
  find: string;
  /** Also what can wait stands in front. */
  whole: boolean; onWhole: (whole: boolean) => void;
  /** Stands at the bottom, over the map. */
  children?: ReactNode;
}
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Every part of one layer, where the person put it. */
export function PartMap({ first, onFirst, map, name, sessions, looks, lies: { layer, on }, onLies, onOpen, onSession, find, whole: every, onWhole, children }: Props) {
  const { looked, kept, kinds, pieces } = map, here = looked.in(layer);
  const [folds, setFolds] = useState<string[]>([]);
  const [linking, setLinking] = useState(false);
  const [group, setGroup] = useState('');
  useEffect(() => { if (on) setGroup(''); }, [on]);
  /** The card under the mouse: its lines show too, as long as no card is picked. */
  const [near, setNear] = useState('');
  const chosen = useMemo(() => { const parts = map.next?.parts ?? [], all = new Set<string>(); for (const { key } of parts) if (looked.of.has(key)) for (const k of [key, ...looked.up(key)]) all.add(k); return all; }, [map.next, looked]), steps = chosen.size > 0 && !every;
  const fresh = useMemo(() => placed(here, kept.at, kinds.map(([k]) => k)), [here, kept.at, kinds]);
  useEffect(() => { if (fresh) map.place(fresh); }, [fresh]);
  const go = (to: string, pick = '') => { setFolds([]); setLinking(false); setGroup(''); onLies({ layer: to, on: pick }); };
  const enter = (over: Element) => { const key = over.closest<HTMLElement>('[data-part]')?.dataset.part; if (!key || !looked.in(key).length) return false; go(key); return true; };
  const leave = () => { if (!layer) return false; go(looked.up(layer).at(-1) ?? '', layer); return true; };
  const { drag, spots, over, hold } = useDrag({ map, here, at: fresh ? { ...kept.at, ...fresh } : kept.at, zoom: () => cam?.k ?? 1, onInto: (key, into) => { setFolds((f) => [...new Set([...f, into])]); onLies({ layer, on: into }); void nest(map, key, into); } });
  const whole = useMemo(() => { const a = areaOf(here.flatMap((p) => (spots[p.key] ? [spots[p.key]!] : []))); return a && { left: a.left - 26, top: a.top - 54, right: a.right + 26, bottom: a.bottom + 26 }; }, [here, spots]);
  const fold = useWhoFold();
  const camera = useCamera({ name: `${name} ${layer}`, whole, free: { left: layer ? 236 : 28, right: Math.max(layer ? 236 : 28, fold.covers), top: 22, bottom: kept.quiet ? 70 : 176 }, onIn: enter, onOut: leave }), { cam, size } = camera;
  const sight = cam && inSight(cam, size.width, size.height), box = sight && JSON.stringify(sight);
  const shown = useMemo(() => (sight ? here.filter((p) => { const s = spots[p.key]; return s && s[0] < sight.right && s[0] + CARD.wide > sight.left && s[1] < sight.bottom && s[1] + CARD.high * 2 > sight.top; }) : []), [here, spots, box]);
  // a suggestion or a search can lead to a card that is out of sight
  const wanted = useRef('');
  useEffect(() => { const s = spots[on]; if (!on || !cam || wanted.current === `${layer} ${on}`) return; wanted.current = `${layer} ${on}`; if (s && (s[0] * cam.k + cam.x < 0 || s[1] * cam.k + cam.y < 0 || (s[0] + CARD.wide) * cam.k + cam.x > size.width || (s[1] + CARD.high) * cam.k + cam.y > size.height - 130)) camera.to(s[0] + CARD.wide / 2, s[1] + CARD.high / 2); }, [on, layer, !cam]);
  useEffect(() => { if (first) onFirst?.(); }, []);
  const ink = useInkOnMap({ first, map, here, spots, layer, cam, size, box: camera.box, onTake: () => setLinking(false), picked: looked.on(on, layer) ? on : '' });
  const lit = useLit();
  useMapHands({ map, here, spots, layer, picked: looked.on(on, layer) ? on : '', camera, onPick: (key) => onLies({ layer, on: key }), onOpen: ink.show, onPage: onOpen, onLayer: go, onUp: leave, onNest: (key, into) => nest(map, key, into) });
  const q = find.trim().toLowerCase(), hits = (p: Piece): boolean => p.name.toLowerCase().includes(q) || looked.in(p.key).some(hits);
  const pick = looked.of.get(on), says = busyLine(map.ink.ink, map.game, map.team, (k) => looked.of.get(k)?.name);
  const along = { map, sessions, you: pick ? `At “${pick.name}”` : 'On the map', onCall: callInBar, onSession, onMark: (m: MapMark) => { const to = layerOf(m, looked); if (to === layer) ink.show(m.id); else { ink.showThen(m.id); go(to); } } };
  const press = (key: string, twice: boolean) => {
    setGroup('');
    if (linking && pick && key !== on) { setLinking(false); const has = pick.uses.includes(key), other = looked.of.get(key)!.name; if (!has && pick.real?.uses.includes(key)) { map.tell(`The code of “${pick.name}” uses “${other}”, so this line stays as long as that is so.`); return; } void map.edit(on, { uses: has ? pick.uses.filter((u) => u !== key) : [...pick.uses, key] }, has ? `“${pick.name}” doesn’t use “${other}” anymore.` : `“${pick.name}” uses “${other}” now.`); return; }
    if (twice) { if (looked.in(key).length) go(key); else onOpen(key); } else onLies({ layer, on: key });
  };
  const keys = (e: KeyboardEvent) => { if (e.key !== 'Escape' || (e.target as Element).closest('input, textarea')) return; e.stopPropagation(); if (ink.close()) return; if (linking) setLinking(false); else if (group) setGroup(''); else if (on) onLies({ layer, on: '' }); else leave(); };
  return (
    <div className={`pmap ${drag ? 'moves' : ''} ${linking ? 'linking' : ''} ${ink.look} ${cam && cam.k < .66 ? 'away' : ''}`} ref={camera.box} tabIndex={-1} onKeyDown={keys} {...camera.hold} {...ink.hold} onPointerOver={(e) => setNear((e.target as Element).closest<HTMLElement>('[data-part]')?.dataset.part ?? '')} onPointerLeave={() => setNear('')} onClick={(e) => { if (!(e.target as Element).closest('[data-still]')) ink.rest(); if ((on || group) && !(e.target as Element).closest('button, input, [data-still], [data-part]')) { setGroup(''); onLies({ layer, on: '' }); } }}>
      <div className="pworld" style={camera.world}>
        <Zones here={here} spots={spots} kinds={kinds} hold={hold} picked={on ? '' : group} onGroup={(k) => { onLies({ layer, on: '' }); setGroup((was) => (was === k ? '' : k)); }} />
        <Lines here={here} spots={spots} looked={looked} pieces={pieces} layer={layer} on={on || near} />
        {shown.map((p) => (
          <PartCard key={p.key} p={p} spot={spots[p.key]!} mark={`${p.key === on ? 'on' : ''} ${pick && p.key !== on && (usesOf(pick).includes(p.key) || usesOf(p).includes(on)) ? 'beside' : ''} ${steps && !chosen.has(p.key) ? 'waits' : ''} ${q && !hits(p) ? 'miss' : ''} ${over === p.key ? 'into' : ''} ${drag?.keys.includes(p.key) ? 'up' : ''} ${lit.ids.has(p.key) ? lit.how : ''}`} old={isOld(pieces, p)} work={workOn(p.key, kept, sessions)} look={looks[p.key]} kids={looked.in(p.key)} open={folds.includes(p.key)} hold={hold}
            onPress={press} onFold={(k) => setFolds((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]))} onOpen={onOpen} onAdd={(within, text) => void map.make({ kind: p.kind === 'character' ? 'other' : p.kind, name: text, within })} />
        ))}
        {ink.drawing}
      </div>
      {ink.over}
      {!here.length && <p className="hollow soft">Nothing lies in “{looked.of.get(layer)?.name}” yet. Press New part, or drop a card on it one layer up.</p>}
      {layer && <Crumb looked={looked} layer={layer} name={name} onGo={go} />}
      {layer && <Outside looked={looked} pieces={pieces} layer={layer} here={here} onGo={(k) => go(looked.up(k).at(-1) ?? '', k)} />}
      {pick && looked.on(on, layer) && <Picked map={map} p={pick} sessions={sessions} linking={linking} onLink={() => { ink.away(); setLinking(!linking); }} onIn={() => go(on)} onOpen={() => onOpen(on)} onSession={onSession} onNote={() => ink.note(on)} />}
      {!on && group && here.some((p) => p.kind === group) && <PickedGroup map={map} kind={group} onClose={() => setGroup('')} />}
      {children}
      {ink.bar}
      <WhoPanel {...along} fold={fold} />
      <Into name="line">{(says || map.ink.ink.looking) && <p role="status"><span className="spin" />{says || 'The maker is looking at your map'}<button className="link" onClick={() => void map.ink.stop()}>Stop</button></p>}</Into>
      <Into name="tools"><button type="button" className="bartool" aria-pressed={ink.pen.on} disabled={!here.length} title="Draw on the map" onClick={ink.pen.turn}><Icon name="change" size={16} />Draw</button><WhoIsHere {...along} /></Into>
      <div className="pzoom" data-still>
        {chosen.size > 0 && <button className="pm-only" aria-pressed={steps} title={steps ? 'Show what can wait as clearly as the rest' : 'Let what can wait step back'} onClick={() => onWhole(steps)}>Next version</button>}
        <button aria-label="Further away" onClick={() => camera.zoom(1 / 1.3)}><Icon name="less" size={14} /></button>
        {here.length >= NEEDS.all && <button onClick={camera.all}>Show all</button>}
        <button aria-label="Closer" onClick={() => camera.zoom(1.3)}><Icon name="plus" size={14} /></button>
      </div>
    </div>
  );
}

/** Puts one part in another, and says how to take that back. Its place belongs to the layer it left. */
async function nest(map: PartMapNow, key: string, into: string) {
  const p = map.looked.of.get(key)!, spot = map.kept.at[key];
  if (!await map.edit(key, { within: into })) return undefined;
  await map.keep({ at: { [key]: null } });
  const back = () => map.back(key).then(() => (spot ? map.keep({ at: { [key]: spot } }) : undefined));
  map.tell(`“${p.name}” is inside “${map.looked.of.get(into)!.name}” now.`, () => void back());
  return back;
}

/** Dragging one card, or a whole group by its name. A card that lands on another goes in it. */
function useDrag({ map, here, at, zoom, onInto }: { map: PartMapNow; here: readonly Piece[]; at: Record<string, Spot>; zoom: () => number; onInto: (key: string, into: string) => void }) {
  const [drag, setDrag] = useState<{ keys: string[]; dx: number; dy: number } | null>(null);
  const [over, setOver] = useState('');
  const from = useRef<{ x: number; y: number; keys: string[]; one: boolean; moved: boolean } | null>(null);
  const spots = useMemo(() => (drag ? { ...at, ...Object.fromEntries(drag.keys.flatMap((k) => (at[k] ? [[k, [at[k]![0] + drag.dx, at[k]![1] + drag.dy] as Spot]] : []))) } : at), [at, drag]);
  const under = (e: PointerEvent, key: string) => document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest<HTMLElement>('[data-part]')?.dataset.part).find((k) => k && k !== key) ?? '';
  const hold = (what: { part: string } | { kind: string }) => ({
    onPointerDown: (e: PointerEvent) => { if (e.button) return; from.current = { x: e.clientX, y: e.clientY, keys: 'part' in what ? [what.part] : here.filter((p) => p.kind === what.kind).map((p) => p.key), one: 'part' in what, moved: false }; },
    onPointerMove: (e: PointerEvent) => {
      const f = from.current;
      if (!f || (!f.moved && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 5)) return;
      if (!f.moved) { f.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
      setDrag({ keys: f.keys, dx: (e.clientX - f.x) / zoom(), dy: (e.clientY - f.y) / zoom() });
      if (f.one) setOver(under(e, f.keys[0]!));
    },
    onPointerUp: (e: PointerEvent) => {
      const f = from.current;
      from.current = null;
      if (!f?.moved) return;
      const into = f.one ? under(e, f.keys[0]!) : '';
      setDrag(null); setOver('');
      if (into) onInto(f.keys[0]!, into); else map.place(Object.fromEntries(f.keys.map((k) => [k, spots[k]!.map(Math.round) as unknown as Spot])));
      // letting go is no press on what lies there
      window.addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true });
      setTimeout(() => window.dispatchEvent(new Event('click')), 0);
    },
    onPointerCancel: () => { from.current = null; setDrag(null); setOver(''); },
  });
  return { drag, spots, over, hold };
}
type Hold = ReturnType<typeof useDrag>['hold'];

function Zones({ here, spots, kinds, hold, picked, onGroup }: { here: readonly Piece[]; spots: Record<string, Spot>; kinds: readonly [string, string][]; hold: Hold; picked: string; onGroup: (kind: string) => void }) {
  const groups = useMemo(() => { const all = new Map<string, Spot[]>(); for (const p of here) { const s = spots[p.key]; if (!s) continue; const l = all.get(p.kind); if (l) l.push(s); else all.set(p.kind, [s]); } return [...all]; }, [here, spots]);
  return <>{groups.map(([kind, l]) => {
    const a = areaOf(l)!, own = isOwnGroup(kind);
    return <section key={kind} className={`zone ${picked === kind ? 'on' : ''}`} style={{ left: a.left - 22, top: a.top - 48, width: a.right - a.left + 44, height: a.bottom - a.top + 70 }}><button title={own ? 'Drag to move, or press to change this group' : 'Drag it to move the whole group'} aria-pressed={own ? picked === kind : undefined} onClick={own ? () => onGroup(kind) : undefined} {...hold({ kind })}>{kindName(kind, kinds)}<b>{l.length}</b></button></section>;
  })}</>;
}

/** Who uses whom, for one card. All lines at once are a tangle that nobody can follow. Something deeper counts for the card that holds it. */
const Lines = memo(function Lines({ here, spots, looked, pieces, layer, on }: { here: readonly Piece[]; spots: Record<string, Spot>; looked: PartMapNow['looked']; pieces: readonly Piece[]; layer: string; on: string }) {
  const pairs = useMemo(() => {
    const all = new Map<string, { ends: [string, string]; said: boolean }>(), of = looked.of, lies = new Set(here.map((p) => p.key));
    for (const p of pieces) if (usesOf(p).length) { const a = looked.on(p.key, layer); if (lies.has(a)) for (const u of usesOf(p)) { const b = looked.on(u, layer), to = of.get(u); if (to && lies.has(b) && a !== b) { const name = `${a} ${b}`; all.set(name, { ends: [a, b], said: isOnlySaid(p, to) && (all.get(name)?.said ?? true) }); } } }
    return [...all.values()];
  }, [here, looked, pieces, layer]);
  const top = looked.on(on, layer), some = top ? pairs.filter(({ ends }) => ends.includes(top)) : [];
  const middle = (k: string): Spot | null => { const s = spots[k]; return s ? [s[0] + CARD.wide / 2, s[1] + CARD.high / 2] : null; };
  return <svg className="plines" aria-hidden="true">{some.map(({ ends: [a, b], said }) => { const p = middle(a), q = middle(b); if (!p || !q) return null; const [x1, y1] = p, [x2, y2] = q; return <path key={`${a} ${b}`} className={`${a === top ? 'down' : 'up'} ${said ? 'said' : ''}`} d={`M${x1} ${y1}Q${(x1 + x2) / 2 + (y2 - y1) * .12} ${(y1 + y2) / 2 - (x2 - x1) * .12} ${x2} ${y2}`} />; })}</svg>;
});

function PartCard({ p, spot, mark, old, work, look, kids, open, hold, onPress, onFold, onOpen, onAdd }: { p: Piece; spot: Spot; mark: string; old: boolean; work: ReturnType<typeof workOn>; look?: Look | null | undefined; kids: readonly Piece[]; open: boolean; hold: Hold; onPress: (key: string, twice: boolean) => void; onFold: (key: string) => void; onOpen: (key: string) => void; onAdd: (within: string, name: string) => void }) {
  const [text, setText] = useState('');
  return (
    <article className={`pcard ${mark} ${old ? 'old' : ''} ${open ? 'open' : ''}`} data-part={p.key} style={{ left: spot[0], top: spot[1] }}>
      <button className="pbody" title={kids.length ? 'Press twice to go inside' : 'Press twice to open its page'} aria-pressed={mark.startsWith('on')} onClick={(e) => onPress(p.key, e.detail >= 2)} onKeyDown={(e) => { if (e.key === 'Enter' && mark.startsWith('on')) { e.preventDefault(); onPress(p.key, true); } }} {...hold({ part: p.key })}>
        <PartFace p={p} mine={work.mine} look={look} />
        <strong><StepDot p={p} /><span>{p.name}</span></strong>
        {work.waits ? <small className="amber">It waits for you</small> : old ? <small className="amber">Look at it again</small> : work.runs ? <small className="green">An agent is on it</small> : isMine(p) ? <small className="mine">You’re on this</small> : p.step && !/^(dream|try|shape|test|good)$/.test(p.step) ? <small className="soft">{p.step}</small> : null}
      </button>
      <button className={`pfold ${kids.length ? '' : 'none'}`} aria-expanded={open} aria-label={open ? `Close ${p.name}` : `What is inside ${p.name}`} onClick={() => onFold(p.key)}>{open ? '−' : kids.length || '+'}</button>
      {open && <div className="pkids" data-still>
        {kids.map((k) => <button key={k.key} onClick={() => onOpen(k.key)}><StepDot p={k} />{k.name}</button>)}
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onAdd(p.key, text); setText(''); } }}><input value={text} maxLength={60} placeholder="Add something inside" aria-label={`Add something inside ${p.name}`} onChange={(e) => setText(e.target.value)} /></form>
      </div>}
    </article>
  );
}

function Crumb({ looked, layer, name, onGo }: { looked: PartMapNow['looked']; layer: string; name: string; onGo: (to: string) => void }) {
  const all = [...looked.up(layer), layer];
  return <nav className="crumb" data-still aria-label="Where you are"><button onClick={() => onGo('')}>{name}</button>{all.map((k) => <span key={k}><i aria-hidden="true">›</i><button aria-current={k === layer ? 'location' : undefined} onClick={() => onGo(k)}>{looked.of.get(k)?.name}</button></span>)}</nav>;
}

/** What lies somewhere else and is connected to something in here. */
function Outside({ looked, pieces, layer, here, onGo }: { looked: PartMapNow['looked']; pieces: readonly Piece[]; layer: string; here: readonly Piece[]; onGo: (key: string) => void }) {
  const out = useMemo(() => {
    const mine = [looked.of.get(layer), ...here].filter((p): p is Piece => !!p), found = new Set<string>();
    for (const p of mine) for (const k of [...usesOf(p), ...usedBy(pieces, p.key).map((u) => u.key)]) if (looked.of.has(k) && k !== layer && !looked.on(k, layer) && !looked.up(layer).includes(k)) found.add(k);
    return [...found].map((k) => looked.of.get(k)!);
  }, [looked, pieces, layer, here]);
  if (!out.length) return null;
  return <section className="outside" data-still><h3>Outside, but it touches</h3><div>{out.slice(0, 10).map((p) => <button key={p.key} onClick={() => onGo(p.key)}><StepDot p={p} />{p.name}</button>)}{out.length > 10 && <span className="dim">and {out.length - 10} more</span>}</div></section>;
}

/** A group the person made themselves, so they can change whether its parts meet others. */
function PickedGroup({ map, kind, onClose }: { map: PartMapNow; kind: string; onClose: () => void }) {
  const kept = map.kept.groups.find((g) => g.key === kind), name = kept?.name ?? kindName(kind, map.kinds), meets = kept?.meets === true;
  return (
    <section className="pm-picked" data-still aria-label={name}>
      <header><p className="dim">Your group</p><button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button></header>
      <h2>{name}</h2>
      <label className="pm-check"><input type="checkbox" checked={meets} onChange={(e) => void map.keep({ group: { key: kind, name, ...(e.target.checked ? { meets: true } : {}) } })} /><span>Do these parts affect each other?</span></label>
      <p className="soft">{meets ? 'Parts in this group show up in Together.' : 'Turn this on to see parts in this group in Together.'}</p>
    </section>
  );
}

/** The card they picked, in short. */
function Picked({ map, p, sessions, linking, onLink, onIn, onOpen, onSession, onNote }: { onNote: () => void; map: PartMapNow; p: Piece; sessions: SessionInfo[]; linking: boolean; onLink: () => void; onIn: () => void; onOpen: () => void; onSession: (id: string) => void }) {
  const { pieces, kinds, kept, looked } = map, [is, setIs] = useState<string | null>(null), old = changedBelow(pieces, p), kids = inside(pieces, p.key).length, far = leaning(pieces, p.key).length, uses = usesOf(p).filter((u) => looked.of.has(u)).length, { waits, runs } = workOn(p.key, kept, sessions);
  useEffect(() => { let here = true; setIs(null); window.cairvio.map.part(map.project!, p.key).then((n) => { if (here) setIs(n.more.is); }, () => undefined); return () => { here = false; }; }, [p.key, p]);
  return (
    <section className="pm-picked" data-still aria-label={p.name}>
      <p className="dim">{kindName(p.kind, kinds)}</p><h2>{p.name}</h2>
      {is !== null && <p className="soft">{is || 'Nobody wrote down yet what this is.'}</p>}
      {old.length > 0 ? <p className="amber">{names(old)} changed after this was tried.</p> : codeMoved(p) && <p className="amber">Its code changed after somebody last looked at it.</p>}
      <p className="dim">{uses || far ? `Uses ${many(uses, 'part')}. ${many(far, 'part')} ${far === 1 ? 'leans' : 'lean'} on it.` : 'It stands by itself.'}</p>
      <div className="acts">
        {(waits ?? runs) && <button className="button main-one" onClick={() => onSession((waits ?? runs)!.id)}>{waits ? 'Answer the agent' : 'Look at the agent'}</button>}
        {kids > 0 && <button className="button" onClick={onIn}>Go inside<small>{kids}</small></button>}
        <button className={`button ${waits || runs || kids ? '' : 'main-one'}`} onClick={onOpen}>Open its page</button>
        {pieces.length > 1 && <button className="button" aria-pressed={linking} onClick={onLink}>{linking ? 'Press the part it uses' : 'Connect'}</button>}
        <button className="button" onClick={onNote}>Leave a note</button>
        <button className="button" aria-pressed={isMine(p)} onClick={() => void mineOf(map, p)}>{isMine(p) ? 'Let agents work on it again' : 'I’ll do this myself'}</button>
        {map.next?.parts.length ? <InNext map={map} p={p} /> : null}
      </div>
    </section>
  );
}
