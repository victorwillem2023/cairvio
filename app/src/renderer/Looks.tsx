import { useEffect, useState } from 'react';
import type { Seen } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
/** How long each picture of a clip stays: as far apart as they were taken. */
const BEAT = 330;

const SAYS: Record<Seen['state'], [tone: string, say: string]> = {
  looking: ['dim', 'The agent is looking at it'], right: ['green', 'The agent checked it'], repaired: ['dim', 'The agent repaired something after this'], shown: ['dim', 'Have a look yourself'],
};

function usePictures(session: string, look?: string) {
  const [all, setAll] = useState<string[] | null>(null);
  useEffect(() => {
    let here = true;
    setAll(null);
    if (look) void cairvio.seen(session, look).catch(() => []).then((p) => { if (here) setAll(p); });
    return () => { here = false; };
  }, [session, look]);
  return all;
}

/** How the app looks after the change: the same picture the agent got. The ones it repaired something after stay folded away. */
export function Looks({ session, looks, busy }: { session: string; looks: Seen[]; busy: boolean }) {
  const [all, setAll] = useState(false);
  const now = looks.at(-1)!, older = looks.slice(0, -1);
  // a program that closed halfway left it without an answer
  const [tone, say] = SAYS[now.state === 'looking' && !busy ? 'shown' : now.state];
  return (
    <li className="report">
      <div className="head"><span className="name">How it looks now</span><span className={`${tone} mark`}>{now.state === 'right' && <Icon name="ok" size={14} />}{say}</span>
        {older.length > 0 && <button className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Only the last one' : `${older.length} before this`}</button>}</div>
      {all && older.map((l) => <One key={l.id} session={session} look={l} say={SAYS[l.state][1]} />)}
      <One key={now.id} session={session} look={now} />
    </li>
  );
}

function One({ session, look, say }: { session: string; look: Seen; say?: string }) {
  const pictures = usePictures(session, look.id), was = usePictures(session, look.was);
  const [big, setBig] = useState<'was' | 'now' | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const last = (pictures?.length ?? 1) - 1;
  useEffect(() => {
    if (at === null) return;
    const next = setTimeout(() => setAt(at < last ? at + 1 : null), BEAT);
    return () => clearTimeout(next);
  }, [at, last]);
  useEffect(() => {
    if (!big) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(null); };
    window.addEventListener('keydown', close);
    void cairvio.app.cover(true);
    return () => { window.removeEventListener('keydown', close); void cairvio.app.cover(false); };
  }, [big]);
  const src = pictures?.[at ?? last], before = was?.at(-1);
  if (pictures && !src) return <p className="ended soft">This picture isn’t kept anymore.</p>;
  const where = look.page === '/' ? 'The first page' : look.page;
  return (
    <>
      <div className="pictures seen">
        {before && <button onClick={() => setBig('was')}><img src={before} alt={`Before: ${where}`} /><span>Before</span></button>}
        <button onClick={() => setBig('now')}>{src ? <img src={src} alt={`After the change: ${where}`} /> : <i className="room" />}<span>{say ?? `${before ? 'Now' : where}${before && look.page !== '/' ? `, ${look.page}` : ''}`}</span></button>
      </div>
      {(last > 0 || Boolean(look.faults)) && <div className="under">{last > 0 && <button className="button small" disabled={at !== null} onClick={() => setAt(0)}><Icon name="run" size={14} />Watch it move</button>}{look.faults ? <span className="amber mark"><Icon name="alert" size={14} />{look.faults === 1 ? 'The page gave an error' : `The page gave ${look.faults} errors`}</span> : null}</div>}
      {big && <button className="big" onClick={() => setBig(null)} aria-label="Close the picture" autoFocus><img src={big === 'was' ? before : src} alt="" /></button>}
    </>
  );
}
