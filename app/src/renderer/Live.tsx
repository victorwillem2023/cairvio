import { useEffect, useRef, useState } from 'react';
import type { AppState, Opened, Pointed } from '../shared/types';
import { Icon } from './Icon';
import { InsidePanel } from './Inside';
import { useRoom } from './room';

const { cairvio } = window;

/** The app that was just built, beside the timeline. The page itself is drawn by the program, in the room this leaves for it. */
/** `page`: the page of it that the person asked for. */
/** `own`: it runs only for this talk, so it starts by itself. */
export function Live({ session, turn, page, own = false, busy = false, onPointed, onSay, onDraw, onClose }: { /** The person's own words, typed beside the app, with the moment they are about. */ onSay?: ((text: string, moment: Pointed | null) => void) | undefined; onDraw: () => Promise<void>; session: string; turn: number; own?: boolean; busy?: boolean; page?: { url: string } | undefined; onPointed: (p: Pointed) => void; onClose: () => void }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [starting, setStarting] = useState(false);
  const [app, setApp] = useState<AppState | null>(null);
  const [phone, setPhone] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [missed, setMissed] = useState(false);
  const [looking, setLooking] = useState(false);
  const room = useRef<HTMLDivElement>(null);
  /** How often something else was opened here, so a late start doesn't take its place. */
  const asks = useRef(0);

  useEffect(() => cairvio.app.onState(setApp), []);
  useEffect(() => {
    let here = true;
    asks.current++;
    setOpened(null);
    void cairvio.app.open(session, page?.url).then((o) => { if (here) setOpened(o); });
    return () => { here = false; };
  }, [session, turn, page]);
  useEffect(() => () => { void cairvio.app.close(); }, []);

  useRoom(room, opened?.ok === true, phone);

  const start = async () => { setStarting(true); const nth = asks.current; const o = await cairvio.app.start(session, page?.url); if (nth === asks.current) setOpened(o); setStarting(false); };
  const hand = async (what: Promise<Pointed | null>) => { const p = await what; if (p) onPointed(p); };
  const tried = useRef(false);
  useEffect(() => { if (own && opened && !opened.ok && opened.start && !opened.why && !tried.current) { tried.current = true; void start(); } }, [own, opened]);
  const live = opened?.ok ? app : null;
  const path = live?.url ? new URL(live.url).pathname + new URL(live.url).search : '';

  return (
    <section className="live" aria-label="Your app">
      <header>
        {/* at the left: at the right it would stand against the button that closes all of Cairvio */}
        <button className="tool" onClick={onClose} aria-label="Close the app"><Icon name="close" /></button>
        <button className="tool" disabled={!live?.canBack} onClick={() => cairvio.app.back()} aria-label="Back"><Icon name="back" /></button>
        <button className="tool" disabled={!live} onClick={() => cairvio.app.reload()} aria-label="Reload">{live?.loading ? <span className="spin" /> : <Icon name="reload" />}</button>
        <span className="name dim">{path}</span>
        {live && live.errors > 0 && <button className="button small amber" title="Add them to your message" onClick={() => hand(cairvio.app.faults())}><Icon name="alert" size={14} />{live.errors === 1 ? '1 error' : `${live.errors} errors`}</button>}
        {live?.inside && <button className={`button small ${looking ? 'on' : ''}`} aria-pressed={looking} title="What goes on inside your app" onClick={() => setLooking(!looking)}><Icon name="run" size={14} />Debug</button>}
        <div className="switch" role="group" aria-label="Screen">
          <button aria-pressed={!phone} onClick={() => setPhone(false)}>Browser</button>
          <button aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button>
        </div>
        <button className={`button small ${live?.pointing ? 'on' : ''}`} disabled={!live} aria-pressed={live?.pointing ?? false} onClick={() => hand(cairvio.app.point())}><Icon name="point" size={14} />Point</button>
        <button className="button small" disabled={!live || live.loading || drawing} title="Take this screen into the studio and change it yourself" onClick={async () => { setDrawing(true); try { await onDraw(); } catch { setMissed(true); } finally { setDrawing(false); } }}><Icon name="studio" size={14} />Draw</button>
      </header>
      {own && <Make session={session} busy={busy} />}
      {missed && <p className="hint">This screen could not be copied.</p>}
      {live?.pointing && <p className="hint">Click what you mean in your app. Esc stops.</p>}
      <div className="beside">
      <div className="room" ref={room}>
        {!opened && <span className="soft thinking"><span className="spin" />Opening your app</span>}
        {opened && !opened.ok && (
          <div className="empty">
            {starting ? <span className="soft thinking"><span className="spin" />Starting your app, this can take a minute</span> : (
              <>
                <strong>{opened.why ? 'Your app didn’t start' : 'Your app isn’t running'}</strong>
                {opened.why && <pre>{opened.why}</pre>}
                {opened.start ? <button className="button main" onClick={start}>{opened.why ? 'Try again' : 'Start it'}</button>
                  : <span className="soft">It opens here as soon as the agent has something to try.</span>}
              </>
            )}
          </div>
        )}
      </div>
      {looking && live?.inside && <InsidePanel onSay={onSay} />}
      </div>
    </section>
  );
}

/** Turns what was made here into the program itself. Only for a project that says how, like Cairvio. */
function Make({ session, busy }: { session: string; busy: boolean }) {
  const [can, setCan] = useState(false);
  const [now, setNow] = useState<'' | 'busy' | 'ready'>('');
  const [why, setWhy] = useState('');
  useEffect(() => { void cairvio.live.makes(session).then(setCan); }, [session]);
  // what was built is not what is there anymore
  useEffect(() => { if (busy) setNow((n) => (n === 'ready' ? '' : n)); }, [busy]);
  if (!can) return null;
  const said = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
  const make = async () => { setNow('busy'); setWhy(''); const no = await cairvio.live.make(session).catch(said); setWhy(no ?? ''); setNow(no === null ? 'ready' : ''); };
  return (
    <div className="make">
      <span className="soft">{now === 'busy' ? 'Making your new Cairvio. This takes a few minutes, and you can go on meanwhile.' : now === 'ready' ? 'It is ready. Installing it closes this one, and your talks come back. This one stays on your desktop as “Cairvio (earlier)”.' : 'A live copy, with made-up projects.'}</span>
      {now === 'busy' ? <span className="spin" /> : now === 'ready' ? <button className="button small main" onClick={() => void cairvio.live.install(session).catch((e: unknown) => { setNow(''); setWhy(said(e)); })}>Install it</button>
        : <button className="button small" disabled={busy} onClick={() => void make()}>Make it my Cairvio</button>}
      {why && <details open><summary className="red">That didn’t work</summary><pre>{why}</pre></details>}
    </div>
  );
}
