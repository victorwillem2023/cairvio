import { useEffect, useState } from 'react';
import type { Phase, Project, SwitchOn as Look } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const PHASES: [Phase, string][] = [['prototype', 'Only me'], ['pilot', 'A few people'], ['production', 'People rely on it']];

/** For a project without Cairvio: what it adds, and one button that does it. */
export function SwitchOn({ project, onDone }: { project: Project; onDone: () => void }) {
  const [look, setLook] = useState<Look | null>(null);
  const [phase, setPhase] = useState<Phase>('prototype');
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    let here = true;
    cairvio.switchOn.look(project.path).then((l) => { if (here) setLook(l); }, (e: Error) => { if (here) setLook({ files: [], why: e.message }); });
    return () => { here = false; };
  }, [open, project.path]);
  const go = async () => {
    setBusy(true); setWhy('');
    try { await cairvio.switchOn.go(project.path, phase); onDone(); } catch (e) { setWhy((e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')); setBusy(false); }
  };
  return (
    <section className="switchon" aria-label="Switch Cairvio on">
      <div className="head"><div className="grow"><h2>Cairvio isn’t switched on here yet</h2><p className="soft">Without it, a commit doesn’t wait for your yes and nothing checks the work.</p></div>{!open && <button className="button main" onClick={() => setOpen(true)}>Switch it on</button>}</div>
      {open && !look && <p className="soft"><span className="spin" /> Looking at your project</p>}
      {open && look?.why && <p className="amber">{look.why}</p>}
      {open && look && !look.why && (
        <>
          <div><p>Who uses this app now?</p><span className="switch" role="group" aria-label="Who uses this app now?">{PHASES.map(([p, label]) => <button key={p} aria-pressed={p === phase} onClick={() => setPhase(p)}>{label}</button>)}</span></div>
          <p className="soft">The more people rely on it, the more checks stop a mistake. You can change it later in the settings.</p>
          <details><summary>It adds {look.files.filter((f) => !f.there).length} small files, in one commit<Icon name="down" size={14} /></summary><ul>{look.files.map((f) => <li key={f.path}><code>{f.path}</code>{f.there && <span className="dim">gets a few lines</span>}</li>)}</ul></details>
          {why && <p className="red">{why}</p>}
          <div className="choices"><button className="button" disabled={busy} onClick={() => setOpen(false)}>Not now</button><button className="button main" disabled={busy} onClick={() => void go()}>{busy && <span className="spin" />}Switch on and commit</button></div>
        </>
      )}
    </section>
  );
}
