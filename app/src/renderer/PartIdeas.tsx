import { sizeOf } from '../shared/gamemap';
import { mostIdeas, offerName, offerOf, VIEW_SAYS, type ViewKey } from '../shared/partmap';
import { adviceOf } from '../shared/rounds';
import type { Next } from './landing';
import type { PartMapNow } from './usePartMap';

/** One thing that could help now, with its reason. */
interface Idea { id: string; tone?: string; tag?: string; title: string; why: string; button: string; go: () => void; /** Left out: it waits for the person, so it can't be sent away. */ later?: () => void; done?: { label: string; go: () => void } }
export interface Goes { next: Next | null; onNext: () => void; onNextLater: () => void; onNextDone: () => void; onPart: (key: string) => void; onTurn: (view: ViewKey) => void }

/** What waits for the person first, then what others stand on, then all else. An offer to turn something on never takes the place of the work. */
export function ideasOf(map: PartMapNow, { next, onNext, onNextLater, onNextDone, onPart, onTurn }: Goes): Idea[] {
  const { pieces, kept } = map, seen = new Set<string>(), room = mostIdeas(pieces.length);
  const project: Idea[] = next ? [{ id: 'next', tone: next.tone, tag: next.tag, title: next.title, why: next.says, button: next.button, go: onNext, ...(next.path ? { later: onNextLater, ...(next.path.done ? { done: { label: next.path.done, go: onNextDone } } : {}) } : {}) }] : [];
  // one of each kind, so three suggestions are three different things
  const parts = adviceOf(pieces, map.game, map.next).filter((a) => kept.later[`${a.part}/${a.id}`] !== a.print && !seen.has(a.id) && seen.add(a.id)).map((a): Idea & { first: boolean } => ({ id: `${a.part}/${a.id}`, title: a.title, why: a.why, button: 'Open its page', first: a.id === 'first' || a.id === 'again', go: () => onPart(a.part), later: () => void map.keep({ later: { [`${a.part}/${a.id}`]: a.print } }) }));
  const waits = next && !next.path && next.tone !== 'green' ? project : [], rest = waits.length ? [] : project;
  const work = [...waits, ...parts.filter((p) => p.first), ...rest, ...parts.filter((p) => !p.first)], o = offerOf(pieces, kept, map.next, map.content);
  const offer: Idea[] = o ? [{ id: offerName(o.view), tag: 'A view you can turn on', title: o.title, why: o.why, button: `Turn on ${VIEW_SAYS[o.view].name}`, go: () => onTurn(o.view), later: () => void map.keep({ later: { [offerName(o.view)]: `${o.view === 'systems' && map.content ? sizeOf(map.content) : pieces.length}` } }) }] : [];
  const most = offer.length && room > 1 ? room - 1 : room;
  return [...work.slice(0, most), ...offer].slice(0, room);
}

/** Lies over the bottom of the map. */
export function PartIdeas({ map, ideas, busy }: { map: PartMapNow; ideas: Idea[]; busy: boolean }) {
  if (!ideas.length) return null;
  if (map.kept.quiet) return <button className="button small ideas-off" data-still onClick={() => void map.keep({ quiet: false })}>What could help now<small>{ideas.length}</small></button>;
  return (
    <section className={`ideas-now of-${ideas.length}`} data-still aria-label="What could help now">
      <header><h2>What could help now</h2><button className="link" onClick={() => void map.keep({ quiet: true })}>Hide</button></header>
      {ideas.map((s) => (
        <article key={s.id} className={s.tone ?? ''}>
          <div>{s.tag && <p className="why">{s.tag}</p>}<h3>{s.title}</h3>{s.why && <p className="soft">{s.why}</p>}</div>
          <span className="acts"><button className="button small main-one" disabled={busy} onClick={s.go}>{s.button}</button>{s.done && <button className="button small quiet" onClick={s.done.go}>{s.done.label}</button>}{s.later && <button className="button small quiet" title="It stays away until something about it changes" onClick={s.later}>Not now</button>}</span>
        </article>
      ))}
    </section>
  );
}

/** The game map for a project that has no parts yet: its files can say enough by themselves. */
export function MapOffer({ map, onTurn }: { map: PartMapNow; onTurn: () => void }) {
  const o = offerOf([], map.kept, null, map.content);
  if (o?.view !== 'systems') return null;
  return <section className="thoughts mapoffer"><h2>{o.title}</h2><p className="soft">{o.why}</p><div><button className="button main-one" onClick={onTurn}>Turn on {VIEW_SAYS.systems.name}</button><button className="button quiet" title="It comes back when your game is twice as big" onClick={() => void map.keep({ later: { [offerName('systems')]: `${sizeOf(map.content!)}` } })}>Not now</button></div></section>;
}
