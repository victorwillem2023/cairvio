import { useEffect, useState } from 'react';
import type { ClipHow, ClipNow } from '../shared/clip';
import { Clip } from './Clip';

const { cairvio } = window;
type Of = { name: string } | { id: string };

/** What Godot shows of an effect or a material. Without a film it says so: Cairvio never draws one itself. `print`: changes when the thing does. */
export function Film({ project, of, title, print, large }: { project: string; of: Of; title: string; print: string; large?: true }) {
  const [now, setNow] = useState<ClipNow>();
  const [how, setHow] = useState<ClipHow>('dark');
  const key = JSON.stringify(of);
  useEffect(() => {
    let here = true, soon: number | undefined;
    const look = () => cairvio.parts.clip(project, of, how).then((n) => { if (!here) return; setNow(n); if (n.state === 'making') soon = window.setTimeout(look, 1500); }, () => { if (here) setNow({ state: 'none', why: 'It can’t be shown now.' }); });
    void look();
    return () => { here = false; clearTimeout(soon); };
  }, [project, key, how, print]);
  const shown = now?.src && now.facts;
  const face = (
    <span className="film">
      {shown ? <Clip src={now.src!} facts={now.facts!} alt={title} /> : <p>{!now || now.state === 'making' ? <><span className="spin" /> Godot is filming it</> : now.why}</p>}
      {shown && now.old && <span className="new">{now.state === 'making' ? 'From before. Godot is filming the new one' : 'From before it changed'}</span>}
    </span>
  );
  if (!large) return face;
  return (
    <>
      <span className="face">{face}</span>
      <div className="made-by">
        <div className="switch" role="group" aria-label="Seen">{([['dark', 'In the dark'], ['day', 'In daylight']] as const).map(([k, name]) => <button key={k} aria-pressed={how === k} onClick={() => setHow(k)}>{name}</button>)}</div>
        {shown && <small className="dim">{`Filmed by ${now.by}${now.web ? ', as a browser shows it' : ''}`}</small>}
      </div>
      {shown && now.state === 'none' && now.why && <p className="soft">{now.why}</p>}
    </>
  );
}
