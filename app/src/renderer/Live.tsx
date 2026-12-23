import { useEffect, useRef, useState } from 'react';
import type { AppState, Opened, Pointed } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;

const PHONE = { width: 390, height: 844 };

/** The app that was just built, beside the timeline. The page itself is drawn by the program, in the room this leaves for it. */
/** `page`: the page of it that the person asked for. */
export function Live({ session, turn, page, onPointed, onClose }: { session: string; turn: number; page?: { url: string } | undefined; onPointed: (p: Pointed) => void; onClose: () => void }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [starting, setStarting] = useState(false);
  const [app, setApp] = useState<AppState | null>(null);
  const [phone, setPhone] = useState(false);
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

  useEffect(() => {
    const el = room.current;
    if (!el || !opened?.ok) return;
    const put = () => {
      const r = el.getBoundingClientRect();
      const fit = phone ? Math.min(1, (r.height - 32) / PHONE.height, (r.width - 32) / PHONE.width) : 1;
      const [width, height] = phone ? [PHONE.width * fit, PHONE.height * fit] : [r.width, r.height];
      void cairvio.app.put({ x: r.left + (r.width - width) / 2, y: r.top + (r.height - height) / 2, width, height, phone });
    };
    const watch = new ResizeObserver(put);
    watch.observe(el);
    put();
    return () => { watch.disconnect(); void cairvio.app.put(null); };
  }, [opened, phone]);

  const start = async () => { setStarting(true); const nth = asks.current; const o = await cairvio.app.start(session, page?.url); if (nth === asks.current) setOpened(o); setStarting(false); };
  const hand = async (what: Promise<Pointed | null>) => { const p = await what; if (p) onPointed(p); };
  const live = opened?.ok ? app : null;
  const path = live?.url ? new URL(live.url).pathname + new URL(live.url).search : '';

  return (
    <section className="live" aria-label="Your app">
      <header>
        <button className="tool" disabled={!live?.canBack} onClick={() => cairvio.app.back()} aria-label="Back"><Icon name="back" /></button>
        <button className="tool" disabled={!live} onClick={() => cairvio.app.reload()} aria-label="Reload">{live?.loading ? <span className="spin" /> : <Icon name="reload" />}</button>
        <span className="name dim">{path}</span>
        {live && live.errors > 0 && <button className="button small amber" title="Add them to your message" onClick={() => hand(cairvio.app.faults())}><Icon name="alert" size={14} />{live.errors === 1 ? '1 error' : `${live.errors} errors`}</button>}
        <div className="switch" role="group" aria-label="Screen">
          <button aria-pressed={!phone} onClick={() => setPhone(false)}>Browser</button>
          <button aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button>
        </div>
        <button className={`button small ${live?.pointing ? 'on' : ''}`} disabled={!live} aria-pressed={live?.pointing ?? false} onClick={() => hand(cairvio.app.point())}><Icon name="point" size={14} />Point</button>
        <button className="tool" onClick={onClose} aria-label="Close the app"><Icon name="close" /></button>
      </header>
      {live?.pointing && <p className="hint">Click what you mean in your app. Esc stops.</p>}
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
    </section>
  );
}
