import { boardHue, HUES } from '../shared/hues';
import { useEffect, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react';
import { FIND_NAMES, mindName, noteFrom, sourceName, WIDE, type Guest, type Voice, type Part, type Remark, type Spot, type Thought, type Topic } from '../shared/storm';
import type { Drawing } from '../shared/types';
import { Icon, type IconName } from './Icon';
import { Sketching } from './Sketching';
import { Sheet } from './Studio';
import { SketchPencil } from './SketchPencil';
import { faceOf } from '../shared/face';

export { HUES };
/** Your own thoughts, and those of who thinks along. */
export const hueOf = (t: Pick<Thought, 'by' | 'mind'>, guests?: Guest[]) => boardHue(t.by === 'you' ? 'you' : t.mind, guests);

const closed = new Map<string, string>();
/** A sketch as a picture, where nothing in it runs. One that is still being drawn is closed first. */
export function pictureOf(art: string): string {
  if (!art.startsWith('<svg')) return art;
  const was = closed.get(art);
  if (was !== undefined) return was;
  const svg = new DOMParser().parseFromString(art, 'text/html').querySelector('svg');
  if (!svg) return '';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) svg.querySelectorAll('animate, animateTransform, animateMotion').forEach((e) => e.remove());
  svg.setAttribute('width', '640'); svg.setAttribute('height', '400');
  const made = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  if (closed.size > 400) closed.delete(closed.keys().next().value!);
  closed.set(art, made);
  return made;
}
export const Art = ({ art }: { art: string }) => <img className="art" src={pictureOf(art)} alt="" draggable={false} />;
const Dots = () => <span className="art thinks" aria-hidden="true"><i /><i /><i /></span>;

/** What the others stuck on it. */
const Notes = ({ notes, play, topic, low, guests }: { guests: Guest[] | undefined; notes: Remark[]; play: boolean; topic: Topic | undefined; low: boolean }) => (
  <ul className={low ? 'stickers low' : 'stickers'}>{notes.map((n, i) => <li key={`${n.by} ${n.text}`} style={{ '--hue': boardHue(n.by, guests), rotate: `${[1.6, -1.4, 1][i % 3]}deg` } as CSSProperties}><b>{noteFrom(n.by, play, topic, guests)}</b>{n.text}</li>)}</ul>
);

export interface Went { tone: string; icon: IconName; says: string; answer?: string | undefined }
interface Props { t: Thought; guests: Guest[] | undefined; play: boolean; drawing: Drawing | undefined; went: Went | null; state: string; pressed: boolean; fresh: boolean; style: CSSProperties; onKeys: (e: KeyboardEvent) => void; onFocus: (e: FocusEvent<HTMLElement>) => void; onKeep: (on: boolean) => void; onAnswer: (answer: string) => void; onSession: (id: string) => void }
/** One thought on the wall, on a pin in the colour of who it is from. */
export function WallCard({ t, guests, play, drawing: d, went, state, pressed, fresh, style, onKeys, onFocus, onKeep, onAnswer, onSession }: Props) {
  const v = d && faceOf(d), notes = t.notes ?? [];
  const from = t.find ? FIND_NAMES[t.find] : t.mind ? `${mindName(t.mind, play, t.topic, guests)}${t.asks ? ' asks' : ''}` : t.source ? sourceName(t.source) : '';
  return (
    <div data-id={t.id} role="button" tabIndex={0} aria-pressed={pressed} aria-label={[from, [t.text, t.more].filter(Boolean).join(': '), t.kept && 'You keep this', ...notes.map((n) => `${noteFrom(n.by, play, t.topic, guests)} ${n.by === 'you' ? 'wrote' : 'says'}: ${n.text}`), went?.says].filter(Boolean).join('. ')} className={`thought ${t.by === 'you' ? 'own' : ''} ${t.find ? 'found' : ''} ${t.kept ? 'kept' : ''} ${t.asks ? 'asking' : ''} ${state}`} style={style} onKeyDown={onKeys} onFocus={onFocus}>
      <span className="pin" />
      <div className={fresh ? 'in born' : 'in'}>
        {d ? <span className="sketch">{v ? <Sheet d={d} v={v} /> : d.state === 'drawing' ? <><Sketching /><small>{d.doing ?? 'Drawing it'}</small></> : <small className="amber">The sketch stopped. Try it again.</small>}</span> : t.art && <Art art={t.art} />}
        <div className="says">
          {from && <small>{from}</small>}
          <strong>{t.text}</strong>
          {t.more && <p>{t.more}</p>}
          {t.asks && <span className="answers" role="group" aria-label={t.text}>{t.asks.answers.map((a) => <button key={a} className="button small" aria-pressed={a === t.asks!.given} onClick={() => onAnswer(a)}>{a}</button>)}</span>}
          {t.colours && <span className="found-colours" aria-label={`Colours: ${t.colours.join(', ')}`}>{t.colours.map((c) => <i key={c} style={{ background: c }} />)}</span>}
          {t.source && <a className="source" href={t.source.link} target="_blank" rel="noreferrer" title="Opens those reviews on Steam">{t.source.of ? `${t.source.said} of ${t.source.of} reviews read of ` : ''}{t.source.name}</a>}
          {went && <button className={`went ${went.tone}`} onClick={() => onSession(t.went!.session)}><Icon name={went.icon} size={14} />{went.says}</button>}
          {went?.answer && <p className="gave">{went.answer}</p>}
        </div>
      </div>
      {(t.by === 'claude' || t.kept) && !t.asks && <button className="heart" aria-pressed={!!t.kept} aria-label={t.kept ? `Don’t keep ${t.text}` : `Keep ${t.text}`} title={t.kept ? 'You keep this' : 'Keep this'} onClick={() => onKeep(!t.kept)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S4 15 4 9.200A4.200 4.200 0 0 1 12 7a4.200 4.200 0 0 1 8 2.200C20 15 12 20 12 20Z" /></svg></button>}
      {notes.length > 0 && <Notes notes={notes} guests={guests} play={play} topic={t.topic} low={!d && !t.art} />}
    </div>
  );
}

/** One that is on its way, with what there is of it so far. */
export function ComingCard({ mind, guests, about, part, draws, play, topic, zoom, style }: { /** This is the one that is being drawn now. */ draws: boolean; /** How far the board is zoomed. */ zoom: number; topic: Topic | undefined; mind: Voice | undefined; guests: Guest[] | undefined; about?: 'players' | undefined; part: Part | undefined; play: boolean; style: CSSProperties }) {
  const name = mind ? mindName(mind, play, topic, guests) : '';
  return (
    <div className="thought coming" style={{ ...style, '--hue': boardHue(mind, guests) } as CSSProperties}>
      <span className="pin" />
      <div className="in">{part?.art ? <Art art={part.art} /> : <Dots />}<div className="says"><small>{mind ? `${name} is ${part ? 'sketching' : 'thinking'}` : about ? 'Reading what players say' : 'Looking at your picture'}</small>{part && <><strong>{part.text}</strong>{part.more && <p>{part.more}</p>}</>}</div></div>
      {mind && draws && part?.art && <SketchPencil art={part.art} hue={boardHue(mind, guests)} zoom={zoom * WIDE / 320} />}
    </div>
  );
}

/** What came in of everything that is on its way, by its key. */
export function useLive(project: string) {
  const [live, setLive] = useState<Record<string, Part[]>>({});
  useEffect(() => { setLive({}); return window.cairvio.storm.onLive((now) => { if (now.project === project) setLive((l) => ({ ...l, [now.key]: now.parts })); }); }, [project]);
  return live;
}

/** From pin to pin, a little slack. */
export const Thread = ({ a, b, wide, busy }: { a: Spot; b: Spot; wide: number; busy?: boolean }) => <path className={busy ? 'busy' : ''} d={`M${a.x + wide / 2} ${a.y}Q${(a.x + b.x + wide) / 2} ${(a.y + b.y) / 2 + 46} ${b.x + wide / 2} ${b.y}`} />;
