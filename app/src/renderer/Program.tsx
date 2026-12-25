import { useEffect, useState } from 'react';
import type { ProgramNow } from '../shared/types';
import { lasted } from '../shared/lasted';
import './program.css';

const { cairvio } = window;

/** What the agent does in a real program, and the way to it. The picture is a still, so it says how old it is. */
export function ProgramCard({ session, busy }: { session: string; busy: boolean }) {
  const [now, setNow] = useState<ProgramNow | null>(null);
  const [time, setTime] = useState(Date.now);
  const [why, setWhy] = useState(''), [opening, setOpening] = useState(false);
  useEffect(() => {
    let here = true, told = false;
    const off = cairvio.program.onNow((n) => { if (n.session !== session) return; told = true; setTime(Date.now()); setNow('gone' in n ? null : n); });
    setNow(null); setWhy('');
    void cairvio.program.now(session).then((n) => { if (here && !told) { setTime(Date.now()); setNow(n); } }, () => undefined);
    return () => { here = false; off(); };
  }, [session]);
  const there = Boolean(now?.picture);
  useEffect(() => { if (!there) return; const t = setInterval(() => setTime(Date.now()), 1000); return () => clearInterval(t); }, [there]);
  if (!now) return null;
  const { program, how, picture, file } = now, old = time - now.at;
  const age = picture && `${now.made ? 'Made' : 'Picture from'} ${old < 1500 ? 'just now' : `${lasted(old)} ago`}`;
  const can = how === 'unseen' ? Boolean(file) : how !== 'many' && how !== 'other';
  const open = async () => { setOpening(true); setWhy(''); setWhy(await cairvio.program.open(session).catch(() => 'That didn’t work. Try it again.')); setOpening(false); };
  const say = how === 'many' ? `More than one ${program} is open, so Cairvio can’t tell which one your agent uses.`
    : how === 'other' ? `Cairvio doesn’t see this project in the ${program} on your screen, so it isn’t shown here.`
      : how === 'away' ? `No window of ${program} is on your screen. It can be minimized${picture ? ', so this picture isn’t new' : ', so there is no picture'}.`
      : how === 'unseen' ? (file ? `Opens ${file} as it was last saved.${busy ? ' Your agent still works on it, so save your own changes under another name.' : ''}` : '')
        : picture ? '' : `Cairvio couldn’t take a picture of ${program}.`;
  return (
    <li className="report program">
      <div className="head"><span className="name">{how === 'unseen' ? `${program} works without a window` : busy ? `Your agent works in ${program}` : `Your agent worked in ${program}`}</span>{age && <span className="dim mark">{age}</span>}</div>
      {picture && (can ? <button className="shot" disabled={opening} onClick={() => void open()} aria-label={how === 'unseen' ? `Open ${file} in ${program}` : `Open ${program}`}><img src={picture} alt={`${program}, as it was then`} /></button> : <span className="shot"><img src={picture} alt={`Made by ${program}`} /></span>)}
      {(can || say) && <div className="under">{can && <button className="button" disabled={opening} onClick={() => void open()}>{opening && <span className="spin" />}{how === 'unseen' ? `Open the model in ${program}` : `Open ${program}`}</button>}{(why || say) && <span className={why ? 'amber' : 'soft'} role={why ? 'alert' : undefined}>{why || say}</span>}</div>}
    </li>
  );
}
