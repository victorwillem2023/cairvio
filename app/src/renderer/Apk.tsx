import { useEffect, useState, type ReactNode } from 'react';
import type { ApkAsk, ApkFailed, ApkFirst, ApkKey, ApkLook, ApkMade, ApkReady, ApkShown, ApkState } from '../shared/apk';
import { ASKS } from '../shared/apk-words';
import type { Pointed } from '../shared/types';
import { Icon } from './Icon';
import { LetIn } from './LetIn';
import './phone.css';
import './apk.css';

const { cairvio } = window;
const mb = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} GB` : `${Math.round(n)} MB`);
const plain = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');

/** The app as a file for an Android phone: what is needed, the making of it, and the code that brings it to the phone. */
export function Apk({ session, onPointed, onBack, onClose }: { session: string; onPointed: (p: Pointed) => void; onBack: () => void; onClose: () => void }) {
  const [s, setS] = useState<ApkLook | null>(null);
  const [why, setWhy] = useState('');
  const [shown, setShown] = useState<ApkShown | null>(null);
  const [waits, setWaits] = useState(false);
  /** The person wants a new one, so what is in the way of that counts now. An app that is ready stays there until then. */
  const [wants, setWants] = useState(false);
  useEffect(() => {
    let here = true;
    const off = cairvio.apk.onState((now: ApkState) => setS((was) => (was ? { ...was, ...now } : was)));
    cairvio.apk.look(session).then((l) => { if (here) setS(l); }, (e: unknown) => { if (here) setWhy(plain(e)); });
    return () => { here = false; off(); };
  }, [session]);
  // what is in the way can have changed while it worked
  const busy = Boolean(s?.busy);
  useEffect(() => { if (s && !busy) void cairvio.apk.look(session).then(setS, () => undefined); }, [busy, session]);

  const go = async (run: Promise<ApkLook>) => { setWhy(''); setShown(null); setWaits(true); try { setS(await run); } catch (e) { setWhy(plain(e)); } finally { setWaits(false); } };
  const make = (key?: string) => { setWants(true); void go(cairvio.apk.make(session, key)); };
  const show = async () => { setWants(false); setWaits(true); setShown(await cairvio.apk.show(session).catch(() => ({ ok: false, why: 'failed' }) as const)); setWaits(false); };
  const solve = () => void cairvio.apk.solve(session).then((p) => { if (p) onPointed(p); }, (e: unknown) => setWhy(plain(e)));
  const ready = s?.ready;

  return (
    <section className="onphone" aria-label="App for Android">
      <header className="bar">
        <button className="tool" onClick={onBack} aria-label="Back to the code for Expo Go" title="Back"><Icon name="back" /></button>
        <span className="name">App for Android</span>
        <button className="button small quiet" onClick={onClose}>Close</button>
      </header>
      {!s ? <div className="middle">{why ? <strong>{why}</strong> : <span className="soft thinking"><span className="spin" />Looking what is needed</span>}</div>
        : s.busy ? <Busy busy={s.busy} />
        : s.door ? <Door door={s.door} onStop={() => void cairvio.apk.shut()} />
        : ready && !ready.ok && !(s.made && !wants) && !s.failed ? <InTheWay ready={ready} waits={waits} onAgain={() => void go(cairvio.apk.look(session))} onTools={() => void go(cairvio.apk.tools(session))} onNode={() => void go(cairvio.apk.node(session))} onKey={make} onBack={s.made ? () => setWants(false) : undefined} />
        : s.failed ? <Failed failed={s.failed} made={s.made} waits={waits} shown={shown} onAgain={() => make()} onSolve={solve} onShow={() => void show()} />
        : s.made ? <Made made={s.made} waits={waits} shown={shown} others={s.others ?? []} onShow={() => void show()} onMake={make} />
        : <Start first={ready?.ok ? ready.first : null} waits={waits} onMake={() => make()} />}
      {s?.left && !s.busy && <p className="limit">Cairvio couldn’t see that everything stopped, so a part of the last build may still be running. Restarting your computer ends it for sure.</p>}
      {s && why && <p className="limit red">{why}</p>}
    </section>
  );
}

const Middle = ({ title, children }: { title: string; children: ReactNode }) => <div className="middle"><strong>{title}</strong>{children}</div>;

const Start = ({ first, waits, onMake }: { first: ApkFirst; waits: boolean; onMake: () => void }) => (
  <Middle title="Your app as a real app on an Android phone">
    <span className="soft">Cairvio makes one file of it. You scan a code, and your phone installs it. It then works everywhere. Only what your app gets from a server on this computer isn’t there.</span>
    {first && <span className="soft">The first time takes about ten minutes{first === 'computer' && ', and gets about 2.5 GB from the internet'}. After that it is much faster.</span>}
    <button className="button main" disabled={waits} onClick={onMake}>Make the app</button>
  </Middle>
);

function Busy({ busy }: { busy: NonNullable<ApkState['busy']> }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((now - busy.since) / 1000));
  if (!busy.mine) return <Middle title={`Cairvio is making the app of ${busy.title} now`}><span className="soft">It makes one at a time. This one can start when that is done.</span></Middle>;
  return (
    <div className="middle making">
      <strong role="status">{busy.stopping ? 'Stopping' : busy.step}</strong>
      <div className={busy.part === null || busy.stopping ? 'goes' : 'goes known'} aria-hidden="true"><i style={busy.part === null || busy.stopping ? undefined : { width: `${Math.round(busy.part * 100)}%` }} /></div>
      <span className="soft since">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}{busy.first && !busy.stopping && ' of about ten minutes, this first time'}</span>
      {!busy.stopping && <span className="soft">You can go on working. Closing Cairvio stops it.</span>}
      <button className="button" disabled={busy.stopping} onClick={() => void cairvio.apk.cancel()}>Cancel</button>
    </div>
  );
}

function InTheWay({ ready, waits, onAgain, onTools, onNode, onKey, onBack }: { ready: Extract<ApkReady, { ok: false }>; waits: boolean; onAgain: () => void; onTools: () => void; onNode: () => void; onKey: (key: string) => void; onBack?: () => void }) {
  const again = <div className="both"><button className="button" disabled={waits} onClick={onAgain}>Look again</button>{onBack && <button className="button quiet" onClick={onBack}>Use the one that is ready</button>}</div>;
  if (ready.why === 'tools') {
    const all = ready.parts.reduce((n, p) => n + p.mb, 0);
    return (
      <Middle title={ready.parts.length > 4 ? 'The Android tools aren’t on this computer yet' : 'Some of the Android tools are missing'}>
        <span className="soft">They are free, from Google and Eclipse. Together they take about {mb(all)}.</span>
        <ul className="parts">{ready.parts.map((p) => <li key={p.name}><span>{p.name}<small>{p.what}</small></span><span className="far">{mb(p.mb)}</span></li>)}</ul>
        <span className="soft">Cairvio looked in <code>{ready.folder}</code>. It doesn’t get them by itself: ask your agent for it, and read <a href="https://developer.android.com/studio/terms" target="_blank" rel="noreferrer">Google’s terms</a> before you say yes.</span>
        <button className="button" disabled={waits} onClick={onTools}>They are in another folder</button>{again}
      </Middle>
    );
  }
  if (ready.why === 'space') return <Middle title="There is too little room on your disk"><span className="soft">This needs about {ready.needs} GB, and {ready.free.toFixed(1)} GB is free. Make some room first.</span>{again}</Middle>;
  if (ready.why === 'node') return <Middle title="Making an app needs Node.js"><span className="soft">It is a free program that isn’t on this computer yet. Windows can ask for your permission.</span><button className="button main" disabled={waits} onClick={onNode}>{waits && <span className="spin" />}Install Node.js</button>{onBack && again}</Middle>;
  if (ready.why === 'packages') return <Middle title={`This app gets its packages with ${ready.name}`}><span className="soft">Cairvio can only make an app file of one that uses npm. Your agent can change that.</span>{again}</Middle>;
  if (ready.why === 'key') return <WhichKey ask={ready} waits={waits} again={again} onKey={onKey} />;
  return ready.why === 'copy' ? <Middle title="This is a live copy of Cairvio"><span className="soft">It stays on this computer. Make the app in Cairvio itself.</span></Middle> : <Middle title="There is no Expo app here"><span className="soft">Cairvio can only make an app file of an app that uses Expo.</span></Middle>;
}

const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
/** An app that can be this one, with its key. */
const Keys = ({ keys, waits, onKey, words }: { keys: ApkKey[]; waits: boolean; onKey: (key: string) => void; words: (k: ApkKey, nth: number) => string }) => (
  <ul className="keys">{keys.map((k, i) => <li key={k.print}><span>{k.name}<small>{k.folder}</small><small>Key made on {day(k.at)}</small></span><button className="button" disabled={waits} onClick={() => onKey(k.print)}>{words(k, i)}</button></li>)}</ul>
);
function WhichKey({ ask, waits, again, onKey }: { ask: ApkAsk; waits: boolean; again: ReactNode; onKey: (key: string) => void }) {
  const fresh = (words: string) => <button className="button" disabled={waits} onClick={() => onKey('new')}>{words}</button>;
  if (ask.about === 'two') return (
    <Middle title="This app has two keys. Which one is right?">
      <span className="soft">With its key your phone knows that a new version comes from you. One was in use here, the other came with your backup. Pick the one of the app that is on your phone. Cairvio keeps the other one too, so you can change it later.</span>
      <Keys keys={ask.keys} waits={waits} onKey={onKey} words={(_k, i) => (i ? 'Use the one from the backup' : 'Keep the one from here')} />
    </Middle>
  );
  if (ask.about === 'same') return (
    <Middle title="Is this still the same app?">
      <span className="soft">{ask.moved ? <>The app you made before now also stands in {ask.moved}, and this one has the same name.</> : 'The app in this folder calls itself something else than the one you made before.'} If it is the same, your phone puts the new version over the old one and keeps what is in it. If it is another app, it comes beside the old one.</span>
      <Keys keys={ask.keys} waits={waits} onKey={onKey} words={(_k, i) => (i ? 'No, it is this one' : 'Yes, the same app')} />
      {fresh('No, this is another app')}
    </Middle>
  );
  if (ask.about === 'moved') return (
    <Middle title="Is this the same app as before?">
      <span className="soft">You made {ask.keys.length === 1 ? 'an Android app that can be this one' : 'Android apps, and one of them can be this one'}, in a folder that was moved, renamed or copied. If it is the same, your phone puts the new version over the old one and keeps what is in it.</span>
      <Keys keys={ask.keys} waits={waits} onKey={onKey} words={() => 'Yes, the same app'} />
      {fresh('No, this is a new app')}
    </Middle>
  );
  return (
    <Middle title="The key of this app is gone">
      <span className="soft">With that key your phone knows that a new version comes from you. Did you make a backup in Cairvio after you made the app? Put it back first, in Settings, and the key is there again.</span>
      {ask.keys.length > 0 && <><span className="soft">Or is it this one?</span><Keys keys={ask.keys} waits={waits} onKey={onKey} words={() => 'Use this key'} /></>}
      {again}
      <details><summary>There is no backup<Icon name="down" size={14} /></summary><div className="lost"><span className="soft">Then a new key is needed. Your phone won’t put the new app over the old one. You have to remove the old one from your phone first, and what you kept in it is gone then.</span>{fresh('Make a new key and the app')}</div></details>
    </Middle>
  );
}

const Failed = ({ failed, made, waits, shown, onAgain, onSolve, onShow }: { failed: ApkFailed; made: ApkMade | null; waits: boolean; shown: ApkShown | null; onAgain: () => void; onSolve: () => void; onShow: () => void }) => (
  <Middle title="The app couldn’t be made">
    <span className="soft">{failed.say}</span>
    {failed.detail && <details className="error"><summary>Show the error<Icon name="down" size={14} /></summary><pre>{failed.detail}</pre></details>}
    <div className="both"><button className="button main" onClick={onSolve}>Have it solved</button><button className="button" onClick={onAgain}>Try again</button></div>
    {made && <button className="button quiet" disabled={waits} onClick={onShow}>Put the one from {when(made.at)} on my phone</button>}
    <NotShown shown={shown} />
  </Middle>
);

const when = (at: number) => new Date(at).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
const NotShown = ({ shown }: { shown: ApkShown | null }) => (shown && !shown.ok ? <p className="warns amber"><Icon name="alert" size={14} />{shown.why === 'no-network' ? 'This computer isn’t on a network your phone can reach. Connect it to the same Wi-Fi as your phone.' : shown.why === 'gone' ? 'That file is gone. Make it again.' : 'The code couldn’t be shown. Try it again.'}</p> : null);
const Made = ({ made, waits, shown, others, onShow, onMake }: { made: ApkMade; waits: boolean; shown: ApkShown | null; others: ApkKey[]; onShow: () => void; onMake: (key?: string) => void }) => (
  <Middle title={`${made.name} is ready`}>
    <span className="soft">Made {when(made.at)}, {mb(made.bytes / 1e6)}.</span>
    {made.renamed && <p className="warns amber"><Icon name="alert" size={14} />Its name for Android changed, so it comes beside the one that is on your phone.</p>}
    {made.left && <p className="warns"><Icon name="alert" size={14} /><span>Not in it: {made.left.slice(0, 3).join(', ')}{made.left.length > 3 && ` and ${made.left.length - 3} more`}. {made.left.length === 1 ? 'That is a link' : 'Those are links'} to another place, and Cairvio doesn’t follow {made.left.length === 1 ? 'it' : 'them'}.</span></p>}
    <NotShown shown={shown} />
    <div className="both"><button className="button main" disabled={waits} onClick={onShow}>Put it on my phone</button><button className="button" disabled={waits} onClick={() => onMake()}>Make it again</button></div>
    {others.length > 0 && <details><summary>Does your phone refuse it?<Icon name="down" size={14} /></summary><div className="lost"><span className="soft">Then the app on your phone can have another key. Cairvio kept {others.length === 1 ? 'one' : 'some'} for this app.</span><Keys keys={others} waits={waits} onKey={onMake} words={() => 'Make it with this key'} /></div></details>}
  </Middle>
);

function Door({ door, onStop }: { door: NonNullable<ApkState['door']>; onStop: () => void }) {
  const bar = door.qr?.indexOf('|') ?? -1, count = door.qr ? Number(door.qr.slice(0, bar)) : 0;
  // whole pixels per module, or the edges blur
  const wide = count > 0 ? count * Math.max(1, Math.round(200 / count)) : 200;
  return (
    <div className="middle scan">
      <div className="code" style={{ width: wide, height: wide }}>{count > 0 && <svg role="img" aria-label="QR code that brings the app to your phone" width={wide} height={wide} viewBox={`0 0 ${count} ${count}`} shapeRendering="crispEdges"><path d={door.qr!.slice(bar + 1)} /></svg>}</div>
      <strong role="status">{door.phone === 'none' ? 'Scan it with your Android phone' : door.phone === 'in' ? 'Your phone is here. Press “Get the app” on it' : door.phone === 'loading' ? 'Your phone is getting the app' : 'Sent to your phone. Open the file there'}</strong>
      <span className="soft">On the same Wi-Fi as this computer. The code works until {new Date(door.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.</span>
      {door.phone === 'none' && <LetIn />}
      <div className="first-time"><span>The first time, Android asks:</span><ul>{ASKS.map((a) => <li key={a}>{a}</li>)}</ul></div>
      <details>
        <summary>It doesn’t work?<Icon name="down" size={14} /></summary>
        <ul>
          <li>Does Windows ask whether Cairvio may use the network? Press Allow for private networks.</li>
          <li>Guest Wi-Fi often keeps devices apart. Use your normal Wi-Fi on both.</li>
          <li>Does Android say that the app isn’t installed? Then one with another key is on your phone, such as one made on another computer. Put the backup of Cairvio from there back, and Cairvio asks which of the two keys you want. Or remove that app from your phone, but what you kept in it goes too.</li>
          <li>Some very simple or old phones can’t run this kind of app file.</li>
        </ul>
      </details>
      <button className="button" onClick={onStop}>Done</button>
    </div>
  );
}
