import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ExpoApp, PhoneEvent, PhoneOpened, PhoneState } from '../shared/phone';
import { Icon } from './Icon';
import { LetIn } from './LetIn';
import { broken, clock, cut, files, going, problem, readable, rows, same, size, slow, SLOW, took, words, type Place, type Request, type Row } from './phone-rows';
import type { Play } from '../shared/played';
import { PlayPlace } from './PlayPlace';
import './phone.css';

const LIMIT = 'Live camera, offline use and your real location can’t be tried over Wi-Fi. Taking a photo in your app works.';

const EXPO_LIMIT = 'You see the messages and errors of the app here. Its requests don’t pass through Cairvio.';

/** The app on the person's own phone: first the code to scan, then what the phone does, as it happens. */
export function Phone({ opened, qr, onSolve, onPlay, onRoutes, onClear, onStop, onRetry, onApk }: { /** Makes a file of the app for Android. Only an Expo app can. */ onApk?: (() => void) | undefined; onPlay: (what: Play) => Promise<void>; onRoutes: () => Promise<string[]>; opened: PhoneOpened | null; qr: string | null; onSolve: (e: PhoneEvent) => void; onClear: () => void; onStop: () => void; onRetry: () => void }) {
  /** The address the code was asked for again with. The address changes once a phone comes in, and then the code goes away by itself. */
  const [again, setAgain] = useState<string | null>(null);
  const state = opened?.ok ? opened.state : null;
  const phone = state?.phone;
  const showing = !!state && again === state.url;
  return (
    <section className="onphone" aria-label="On your phone">
      <header className="bar">
        {phone ? <span className="name" role="status"><i className={phone.live ? 'lamp on' : 'lamp'} />{phone.live || state.blind ? phone.device : 'Phone is away'}</span> : <span className="name">On your phone</span>}
        {phone && <button className="tool" aria-label="Show the QR code for another phone" title="Another phone" aria-pressed={showing} onClick={() => setAgain(showing ? null : state.url)}><Icon name="phone" /></button>}
        {phone && <button className="button small quiet" disabled={!state.events.length} onClick={onClear}>Clear</button>}
        <button className="button small quiet" onClick={onStop}>{opened && !opened.ok ? 'Close' : 'Stop'}</button>
      </header>
      {!opened ? <div className="middle"><span className="soft thinking"><span className="spin" />Getting it ready for your phone</span></div>
        : !opened.ok ? <Refused opened={opened} onRetry={onRetry} onApk={onApk} />
        : opened.state.expo?.native.length ? <NotInGo app={opened.state.expo} onApk={onApk} />
        : !phone || showing ? <Scan qr={qr} expo={opened.state.expo} onApk={onApk} />
        : <>{state?.blind && <p className="limit">Cairvio can’t look into this page. You see its requests here, not its errors. A played location doesn’t reach it.</p>}{!opened.state.expo && <PlayPlace played={opened.state.played ?? null} onPlay={onPlay} onRoutes={onRoutes} />}<Timeline state={opened.state} onSolve={onSolve} /></>}
      {state && !state.expo?.native.length && <p className="limit">{state.expo ? EXPO_LIMIT : LIMIT}</p>}
    </section>
  );
}

const ToApk = ({ onApk, main = false }: { onApk: (() => void) | undefined; main?: boolean }) => onApk && <button className={main ? 'button main' : 'button'} onClick={onApk}>Make an app for Android</button>;

function Refused({ opened, onRetry, onApk }: { opened: Extract<PhoneOpened, { ok: false }>; onRetry: () => void; onApk: (() => void) | undefined }) {
  return (
    <div className="middle">
      <strong>{opened.why === 'no-app' ? 'Start your app first, then it can go to your phone' : opened.why === 'no-network' ? 'This computer isn’t on a network your phone can reach' : 'Your app couldn’t go to your phone'}</strong>
      {opened.why === 'no-network' && <span className="soft">Connect it to the same Wi-Fi as your phone.</span>}
      {opened.why === 'failed' && opened.detail && <pre>{opened.detail}</pre>}
      <button className="button" onClick={onRetry}>Try again</button>
      <ToApk onApk={onApk} />
    </div>
  );
}

/** Expo Go is a finished app: it runs only the native parts it came with. */
const NotInGo = ({ app, onApk }: { app: ExpoApp; onApk: (() => void) | undefined }) => (
  <div className="middle">
    <strong>This app needs a build of its own</strong>
    <span className="soft">Expo Go can’t run {app.native.slice(0, 3).join(', ')}{app.native.length > 3 && ` and ${app.native.length - 3} more`}.</span>
    <span className="soft">On Android that is free, and Cairvio makes it. An iPhone needs Apple’s paid program for it.</span>
    <ToApk onApk={onApk} main />
  </div>
);

function Scan({ qr, expo, onApk }: { qr: string | null; expo?: ExpoApp | undefined; onApk?: (() => void) | undefined }) {
  const old = expo?.sdk && expo.store && expo.sdk !== expo.store ? `Expo Go on an iPhone runs Expo ${expo.store}, and your app uses Expo ${expo.sdk}. ${expo.sdk < expo.store ? 'Have the agent update your app first.' : 'Wait for the new Expo Go, or have the agent go back a version.'}` : null;
  const bar = qr?.indexOf('|') ?? -1;
  const count = qr ? Number(qr.slice(0, bar)) : 0;
  // whole pixels per module, or the edges blur
  const wide = count > 0 ? count * Math.max(1, Math.round(220 / count)) : 220;
  return (
    <div className="middle scan">
      <div className="code" style={{ width: wide, height: wide }}>
        {qr && count > 0 ? <svg role="img" aria-label="QR code that opens your app" width={wide} height={wide} viewBox={`0 0 ${count} ${count}`} shapeRendering="crispEdges"><path d={qr.slice(bar + 1)} /></svg> : <span className="spin" />}
      </div>
      <strong>Scan it with your phone’s camera</strong>
      <span className="soft">{expo ? 'It opens in Expo Go, a free app. Same Wi-Fi as this computer.' : 'Your phone has to be on the same Wi-Fi'}</span>
      <LetIn key={expo ? 'expo' : 'app'} to={expo ? 'expo' : 'cairvio'} />
      {old && <p className="warns amber"><Icon name="alert" size={14} />{old}</p>}
      {expo && !old && !expo.account && <p className="warns"><Icon name="lock" size={14} /><span>An iPhone asks for a free Expo account, the same one here and in Expo Go. Sign in here once yourself: type <code>npx expo login</code> in the terminal, in your app’s folder. Then press Stop and open this again.</span></p>}
      <details>
        <summary>It doesn’t open?<Icon name="down" size={14} /></summary>
        <ul>
          <li>Does Windows ask for your permission? Say yes, or your phone can’t get in.</li>
          <li>Guest Wi-Fi often keeps devices apart. Use your normal Wi-Fi on both.</li>
          {expo ? <li>While this is on, others on your Wi-Fi can open the app too. Press Stop when you’re done.</li> : <li>Over Wi-Fi, a phone’s browser blocks your real location, the live camera and offline use on this address. Cairvio can play a location instead, and a button that takes a photo works.</li>}
        </ul>
      </details>
      {onApk && <div className="or"><span className="soft">Or try the real app on an Android phone, also away from home.</span><ToApk onApk={onApk} /></div>}
    </div>
  );
}

function Timeline({ state, onSolve }: { state: PhoneState; onSolve: (e: PhoneEvent) => void }) {
  const [problems, setProblems] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [folds, setFolds] = useState<ReadonlySet<string>>(new Set());
  const [following, setFollowing] = useState(true);
  /** There is something below what is in sight. */
  const [below, setBelow] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const all = useMemo(() => rows(state.events, problems), [state.events, problems]);

  useLayoutEffect(() => { const l = list.current; if (l && following) l.scrollTop = l.scrollHeight; }, [all, following]);
  // what was opened is being read: it stays in sight, and new lines don't push it away
  useLayoutEffect(() => { if (open) list.current?.querySelector('.told-more')?.scrollIntoView({ block: 'nearest' }); }, [open]);
  const look = () => { const l = list.current!; const end = l.scrollHeight - l.scrollTop - l.clientHeight < 24; setBelow(!end); return end; };
  useLayoutEffect(() => { look(); }, [all, open, folds]);
  const scrolled = () => {
    const end = look();
    if (!end) setFollowing(false); else if (!open) setFollowing(true);
  };

  // the rows are kept as they are while nothing in them changed, so what they call has to stay the same too
  const solve = useRef(onSolve);
  solve.current = onSolve;
  const onAsk = useCallback((e: PhoneEvent) => solve.current(e), []);
  const onToggle = useCallback((id: string) => { setFollowing(false); setOpen((o) => (o === id ? null : id)); }, []);
  const fold = (key: string) => { setFollowing(false); setFolds((f) => { const n = new Set(f); if (!n.delete(key)) n.add(key); return n; }); };
  const line = (e: PhoneEvent, place: Place) => <Line key={e.id} e={e} left={place.left} width={place.width} open={open === e.id} onToggle={onToggle} onSolve={onAsk} />;

  return (
    <>
      <div className="showing">
        <div className="switch" role="group" aria-label="Show">
          <button aria-pressed={!problems} onClick={() => { setProblems(false); setFollowing(true); }}>All</button>
          <button aria-pressed={problems} onClick={() => { setProblems(true); setFollowing(true); }}>Problems{state.errors > 0 && <span className="red">{state.errors}</span>}</button>
        </div>
      </div>
      <div className="happened">
        <div className="events" ref={list} onScroll={scrolled}>
          {all.map((r) => (r.kind === 'burst' ? <Burst key={r.key} row={r} /> : r.kind === 'event' ? line(r.e, r.place)
            : <Files key={r.key} row={r} open={folds.has(r.key)} onToggle={() => fold(r.key)}>{r.files.map((f) => line(f.e, f.place))}</Files>))}
          {!all.length && <div className="middle"><span className="soft">{problems ? state.blind ? 'No request failed.' : 'No problems here.' : 'Use your app on your phone. What it does shows up here.'}</span></div>}
        </div>
        {!following && below && <button className="button small newest" onClick={() => setFollowing(true)}><Icon name="down" size={14} />Newest</button>}
      </div>
    </>
  );
}

const Burst = ({ row }: { row: Extract<Row, { kind: 'burst' }> }) => <div className="line burst"><span>{clock(row.at)}</span><span className="end" title="How long the bars below run">{row.span < SLOW ? took(row.span) : `${(row.span / 1000).toFixed(1)} s`}</span></div>;

const Bar = ({ left, width, tone }: { left: number; width: number; tone: string }) => <span className="lasted"><i className={tone} style={{ left: `min(${left}%, 100% - 3px)`, width: `max(${width}%, 3px)` }} /></span>;

function Files({ row, open, onToggle, children }: { row: Extract<Row, { kind: 'files' }>; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <>
      <button className="line files" aria-expanded={open} onClick={onToggle}>
        <span className="what"><span className="name">{files(row.files.length, row.bytes)}</span><Icon name="down" size={12} /></span>
        <Bar {...row.place} tone={row.going ? 'going' : ''} />
        <span className={row.ms > SLOW ? 'ms amber' : 'ms'}>{row.ms > 0 && took(row.ms)}</span><span />
      </button>
      {open && <div className="folded">{children}</div>}
    </>
  );
}

interface LineProps { e: PhoneEvent; left: number; width: number; open: boolean; onToggle: (id: string) => void; onSolve: (e: PhoneEvent) => void }
const Line = memo(function Line({ e, left, width, open, onToggle, onSolve }: LineProps) {
  if (e.kind === 'open') return <div className="line visited"><span className="name" title={readable(e.path)}>{readable(e.path)}</span></div>;
  const button = { 'aria-expanded': open, onClick: () => onToggle(e.id) };
  return (
    <>
      {e.kind === 'request' ? <Asked e={e} left={left} width={width} button={button} /> : (
        <button className={`line log ${e.level}`} {...button}>
          {e.level === 'info' ? <i className="dot" /> : <Icon name="alert" size={14} />}
          <span className="name">{e.text}</span>{(e.times ?? 1) > 1 && <span className="times">×{e.times}</span>}
        </button>
      )}
      {open && <More e={e} onSolve={onSolve} />}
    </>
  );
}, (a, b) => a.left === b.left && a.width === b.width && a.open === b.open && same(a.e, b.e));

function Asked({ e, left, width, button }: { e: Request; left: number; width: number; button: object }) {
  const [head, tail] = cut(e.path);
  const tone = broken(e) ? 'red' : going(e) ? 'going' : slow(e) ? 'amber' : '';
  return (
    <button className="line" {...button}>
      <span className="what">{e.method !== 'GET' && <small>{e.method}</small>}<span className="where"><span>{head}</span><span>{tail}</span></span></span>
      <Bar left={left} width={width} tone={tone} />
      <span className={`ms ${tone}`}>{e.ms !== null ? took(e.ms) : ''}</span>
      <span className={broken(e) ? 'status red' : 'status'}>{e.failed ? <span role="img" aria-label="No answer"><Icon name="alert" size={14} /></span> : e.status}</span>
    </button>
  );
}

function More({ e, onSolve }: { e: Exclude<PhoneEvent, { kind: 'open' }>; onSolve: (e: PhoneEvent) => void }) {
  return (
    <div className="told-more">
      {e.kind === 'request' ? (
        <>
          <p className="full">{e.method} {readable(e.path)}</p>
          <p className={broken(e) ? 'red' : ''}>{words(e)}</p>
          <p className="dim">{[clock(e.at), e.ms !== null && took(e.ms), e.bytes !== null && size(e.bytes)].filter(Boolean).join(' · ')}</p>
          {e.answer && <><h3>The answer</h3><pre>{e.answer}</pre></>}
          {!!e.server?.length && <><h3>What your app’s server said</h3><pre>{e.server.map((l, i) => <span key={i} className={l.level === 'error' ? 'red' : l.level === 'warn' ? 'amber' : ''}>{l.text}{'\n'}</span>)}</pre></>}
        </>
      ) : (
        <>
          <pre>{e.text}</pre>
          <p className="dim">{[clock(e.at), e.page && readable(e.page), (e.times ?? 1) > 1 && `${e.times} times in a row`].filter(Boolean).join(' · ')}</p>
        </>
      )}
      {problem(e) && <button className="button small" onClick={() => onSolve(e)}>Have it solved</button>}
    </div>
  );
}
