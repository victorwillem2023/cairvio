import { useEffect, useState } from 'react';
import type { Extra, ExtraChange, Project } from '../../shared/types';
import { said } from '../Studio';
import { Line, Toggle } from './rows';

const { cairvio } = window;

/** The parts of Cairvio a project can do without. A switch shows what it changes first, and one button does it. */
export function Extras({ project }: { project: Project }) {
  const [all, setAll] = useState<Extra[] | null>();
  const [asked, setAsked] = useState<{ x: Extra; look?: ExtraChange } | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.settings.extras(project.path).then((l) => { if (here) setAll(l.length ? l : null); }, () => { if (here) setAll(null); });
    return () => { here = false; };
  }, [project.path]);
  if (all === undefined) return <p className="thinking soft"><span className="spin" />Cairvio is looking</p>;
  if (all === null) return <p className="notice">Cairvio couldn’t say which extras this project has. Open Settings again to try it once more.</p>;
  const look = (x: Extra) => {
    setWhy(''); setAsked({ x });
    // whoever presses another switch meanwhile sees only that one
    const put = (l: ExtraChange) => setAsked((now) => (now?.x === x ? { x, look: l } : now));
    cairvio.settings.extraLook(project.path, x.id, !x.on).then(put, (e: unknown) => put({ files: [], why: said(e) }));
  };
  const go = async (x: Extra) => {
    setBusy(true); setWhy('');
    try { setAll(await cairvio.settings.extraSwitch(project.path, x.id, !x.on)); setAsked(null); } catch (e) { setWhy(said(e)); }
    setBusy(false);
  };
  return (
    <ul className="lines">{all.map((x) => {
      const now = asked?.x.id === x.id ? asked : null;
      return [
        <Line key={x.id} name={x.name} about={x.about}><span data-then="Look at what it changes, and press the button under it"><Toggle label={x.name} on={now ? !x.on : x.on} onChange={() => { if (busy) return; if (now) setAsked(null); else look(x); }} /></span></Line>,
        now && (
          <li key={`${x.id} asks`} className="missing">
            {!now.look ? <span className="thinking soft"><span className="spin" />Looking at what this changes</span> : now.look.why ? <span className="amber">{now.look.why}</span>
              : <><span>It changes {now.look.files.length === 1 ? 'one file' : `${now.look.files.length} files`} in {project.name}, in one commit. Nothing is pushed.{x.on && ' What you made with it stays.'}</span><ul>{now.look.files.map((f) => <li key={f}><code>{f}</code></li>)}</ul></>}
            {why && <p className="red" role="alert">{why}</p>}
            <div className="choices"><button className="button" disabled={busy} onClick={() => setAsked(null)}>Not now</button>{now.look && !now.look.why && <button className="button main" {...(x.on ? { 'data-by-hand': true } : {})} disabled={busy} onClick={() => void go(x)}>{busy && <span className="spin" />}Switch {x.on ? 'off' : 'on'} and commit</button>}</div>
          </li>
        ),
      ];
    })}</ul>
  );
}
