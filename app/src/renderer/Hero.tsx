import { useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import type { Drawing, MadeBy, SessionInfo, Start } from '../shared/types';
import { Thumb } from './Collection';
import { fills, lookable, type Seen } from './landing';
import { ratio, Sheet } from './Studio';

const { cairvio } = window;

/** All there is to look at in a project, and the one that stands big. `all`: null as long as it is read. */
export function useSeen(project: string, sessions: SessionInfo[], { start, cover }: { start?: Start | undefined; cover?: string | undefined }) {
  const [found, setFound] = useState<{ made: MadeBy[]; drawings: Drawing[] } | null>(null);
  const [at, setAt] = useState<string | null>(null);
  /** Pictures that aren’t saved anymore, so the next one takes their place. */
  const [gone, setGone] = useState<string[]>([]);
  useEffect(() => {
    let here = true;
    void Promise.all([cairvio.made.list(project).catch(() => []), cairvio.studio.list(project).catch(() => [])]).then(([made, drawings]) => { if (here) setFound({ made, drawings }); });
    return () => { here = false; };
    // read once for each visit
  }, [project]);
  const all = useMemo(() => found && lookable(found.made, found.drawings, sessions.filter((s) => s.project === project), { start, cover }), [found, sessions, start, cover, project]);
  const there = (all ?? []).filter((s) => !gone.includes(s.key));
  return { all, there, now: there.find((s) => s.key === at) ?? there[0], setAt, lost: (key: string) => setGone((g) => (g.includes(key) ? g : [...g, key])) };
}

const versionIn = (s: Extract<Seen, { drawing: unknown }>) => s.drawing.rounds.flatMap((r) => r.versions).find((v) => v.id === s.version)!;
/** `onLoad`: tells how large a picture is. */
export function Small({ seen, onGone, onLoad }: { seen: Seen; onGone: () => void; onLoad?: (e: SyntheticEvent<HTMLImageElement>) => void }) {
  return 'drawing' in seen ? <Sheet d={seen.drawing} v={versionIn(seen)} /> : 'by' in seen ? <Thumb by={seen.by} thing={seen.thing} onGone={onGone} {...(onLoad ? { onLoad } : {})} /> : <Shot session={seen.session} look={seen.look} onGone={onGone} onLoad={onLoad} />;
}
/** The app as Cairvio saw it, the last picture of that look. */
function Shot({ session, look, onGone, onLoad }: { session: string; look: string; onGone: () => void; onLoad?: ((e: SyntheticEvent<HTMLImageElement>) => void) | undefined }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.seen(session, look).then((all) => { if (!here) return; if (all.length) setSrc(all.at(-1)!); else onGone(); }, () => { if (here) onGone(); });
    return () => { here = false; };
  }, [session, look]);
  return src ? <img src={src} alt="" onLoad={onLoad} onError={onGone} /> : null;
}

/** One thing big. It leads to where it was made. */
export function Stage({ seen, onGone, onOpen }: { seen: Seen; onGone: () => void; onOpen: () => void }) {
  const [full, setFull] = useState(false), drawing = 'drawing' in seen;
  const small = <Small seen={seen} onGone={onGone} onLoad={(e) => setFull(fills(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))} />;
  return (
    <button className={`hero ${full ? 'full' : ''}`} title={drawing ? 'Open it in the Studio' : 'Open the session it was made in'} aria-label={`${seen.name}, big`} onClick={onOpen}>
      {drawing ? <span className="drawn" style={{ aspectRatio: ratio(seen.drawing) }}>{small}</span> : small}
      <span className="what-it-is">{drawing && <b className="amber">Drawing</b>}<span>{seen.name}</span></span>
    </button>
  );
}
