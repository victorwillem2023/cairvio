import { useEffect, useRef, useState } from 'react';
import type { AppState, Opened, Project } from '../shared/types';
import { Icon } from './Icon';
import { useRoom } from './room';

const { cairvio } = window;
const said = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '') : 'That didn’t work.');

/** The running app, to walk to a screen and take a copy of it into the studio. */
export function FromApp({ project, onMade, onClose }: { project: Project; onMade: (id: string) => void; onClose: () => void }) {
  const room = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [app, setApp] = useState<AppState | null>(null);
  const [at, setAt] = useState('');
  const [phone, setPhone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => cairvio.app.onState(setApp), []);
  const show = (url?: string) => { setWhy(''); void cairvio.app.show(project.path, url).then((o) => { setOpened(o); if (!o.ok && url) setWhy('Nothing answers there. Is it running?'); }, (e) => setWhy(said(e))); };
  useEffect(() => { show(); return () => { void cairvio.app.close(); }; }, [project.path]);
  useRoom(room, opened?.ok === true, phone);
  const take = async () => { setBusy(true); setWhy(''); try { onMade(await cairvio.studio.copy(project.path)); } catch (e) { setWhy(said(e)); setBusy(false); } };
  const live = opened?.ok ? app : null;
  return (
    <main className="main live">
      <header>
        <button className="tool" onClick={onClose} aria-label="Back to the studio"><Icon name="back" /></button>
        <h1 className="name">{live ? 'Go to the screen you want to change' : 'From your app'}</h1>
        {live && <>
          <div className="switch" role="group" aria-label="Screen"><button aria-pressed={!phone} onClick={() => setPhone(false)}>Browser</button><button aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button></div>
          <button className="button main" disabled={busy || live.loading} onClick={take}>{busy && <span className="spin" />}Change this screen</button>
        </>}
      </header>
      {why && <p className="notice" role="status">{why}</p>}
      <div className="room" ref={room}>
        {!opened && !why && <span className="soft thinking"><span className="spin" />Looking for your app</span>}
        {opened && !opened.ok && (
          <form className="empty" onSubmit={(e) => { e.preventDefault(); if (at.trim()) show(at); }}>
            <strong>Your app isn’t running</strong>
            <span className="soft">Start it the way you always do, and say where it opens.</span>
            <span className="go-on"><input value={at} onChange={(e) => setAt(e.target.value)} placeholder="localhost:5173" aria-label="Where it opens" /><button className="button main">Open it</button></span>
          </form>
        )}
      </div>
    </main>
  );
}
