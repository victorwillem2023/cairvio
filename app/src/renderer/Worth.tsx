import { useEffect, useState } from 'react';
import type { FindKind, FindRow, FindsNow } from '../shared/types';
import { Icon, type IconName } from './Icon';
import { Toggle } from './settings/rows';
import './worth.css';

const { cairvio } = window;
const said = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
const KIND: Record<FindKind, [name: string, icon: IconName]> = { part: ['Part', 'app'], system: ['System', 'shape'], script: ['Script', 'run'], media: ['Picture, model or sound', 'studio'] };

/** What Cairvio found in the projects, as it changes. */
export function useFinds() {
  const [now, setNow] = useState<FindsNow>();
  useEffect(() => {
    let here = true;
    cairvio.finds.list().then((n) => { if (here) setNow(n); }, () => { if (here) setNow({ finds: [] }); });
    const off = cairvio.finds.onChange((n) => { if (here) setNow(n); });
    return () => { here = false; off(); };
  }, []);
  return [now, setNow] as const;
}

/** Apart from what the person kept: nothing here is on the shelf before a press on Save. */
export function Found({ now, onNow, onSession }: { now: FindsNow | undefined; onNow: (n: FindsNow) => void; onSession: (id: string) => void }) {
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const act = async (run: () => Promise<FindsNow>) => { setBusy(true); setWhy(''); try { onNow(await run()); } catch (e) { setWhy(said(e)); } setBusy(false); };
  const scan = now?.scan, apps = [...new Set(now?.finds.map((f) => f.app))];
  return (
    <section className="shelf found">
      <div className="top-line">
        <h2>Found in your projects</h2>
        {scan?.now ? <button className="button small" disabled={stopping} onClick={() => { setStopping(true); void cairvio.finds.stop(); }}><Icon name="stop" size={14} />{stopping ? 'Stops after this one' : 'Stop'}</button>
          : <button className="button small" title="Looks at every project that changed since the last time. It uses a little of your plan." onClick={() => { setWhy(''); setStopping(false); cairvio.finds.scan().catch((e) => setWhy(said(e))); }}><Icon name="search" size={14} />Scan my projects</button>}
      </div>
      <p className="soft">Parts you could use again. They stay in their project, and only what you save goes on your shelf.</p>
      {now && <div className="alone"><Toggle label="Look by itself after finished work" on={now.alone !== false} onChange={(on) => void act(() => cairvio.finds.alone(on))} /><span>Look by itself after finished work</span><small className="dim">Uses a little of your Claude plan each time, and waits when that is nearly used up.</small></div>}
      <p className="scan" aria-live="polite">{scan?.now ? <span className="soft mark"><span className="spin" />Looking in {scan.now}, {scan.done + 1} of {scan.of}</span>
        : scan && <span className="soft">{scan.found ? `Found ${scan.found} new ${scan.found === 1 ? 'thing' : 'things'}.` : 'Nothing new found.'}{scan.missed.length > 0 && ` ${scan.missed.join(', ')} couldn’t be read this time.`}</span>}</p>
      {why && <p className="notice" role="alert">{why}</p>}
      {apps.map((app) => <div key={app} className="of-app"><h3>{app}</h3><ul>{now!.finds.filter((f) => f.app === app).map((f) => <One key={f.id} f={f} busy={busy} onSave={() => void act(() => cairvio.finds.save(f.id))} onNo={() => void act(() => cairvio.finds.no(f.id))} onSession={onSession} />)}</ul></div>)}
    </section>
  );
}

function One({ f, busy, onSave, onNo, onSession }: { f: FindRow; busy: boolean; onSave: () => void; onNo: () => void; onSession: (id: string) => void }) {
  const [kind, icon] = KIND[f.kind];
  return (
    <li>
      <span className="what blue"><Icon name={icon} /></span>
      <div className="grow">
        <strong>{f.name}</strong><span className="tag">{kind}</span>
        <p className="soft">{f.does}</p>
        {f.used.length > 0 && <small className="dim">Used by {f.used.join(', ')}</small>}
      </div>
      {f.into ? <span className="keep-or"><span className="soft mark">{f.making === 'working' ? <><span className="spin" />Making a copy</> : f.making === 'needs-you' ? 'It asks you something' : 'Look under “Ready to keep”'}</span><button className="button small" onClick={() => onSession(f.into!)}>Open the session</button></span>
        : <span className="keep-or">{f.pack && <span className="soft">New projects can use it as it is</span>}<button className="button small" disabled={busy} title="It isn’t brought up again" onClick={onNo}>Not needed</button>{!f.pack && <button className="button small main" disabled={busy} onClick={onSave}>Save</button>}</span>}
    </li>
  );
}
