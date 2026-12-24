import { useEffect, useRef, useState } from 'react';
import type { Project, QuickLook, QuickWay, SessionInfo, SessionView, Start as Started } from '../shared/types';
import { BY, isPlaying, MOST_VERSIONS, wayOfLook } from '../shared/quick';
import { Icon } from './Icon';
import { Composer } from './Composer';
import { Say } from './Say';
import { said } from './Studio';
import './first.css';

const { cairvio } = window;

/** The first sentence about a new project, and the two ways to start it. */
export function Begin({ onBegun }: { onBegun: (id: string) => void }) {
  const [why, setWhy] = useState(''), [words, setWords] = useState(''), [busy, setBusy] = useState(false);
  const go = (way: 'quick' | 'begin') => { setBusy(true); setWhy(''); cairvio.starting[way](words).then(onBegun, (e) => { setWhy(said(e)); setBusy(false); }); };
  const none = busy || !words.trim();
  return (
    <main className="main">
      <header className="top"><h1>New project</h1></header>
      <div className="scroll"><div className="column"><section className="begin">
        <h2>What do you want to make?</h2>
        <Composer focus placeholder="I want an app that plans our dinners for the week" onWords={setWords} onSend={() => undefined} />
        <div className="ways">
          <button disabled={none} onClick={() => go('quick')}><strong><Icon name="start" />Just build it</strong><span className="soft">You get a first version to try, without questions. It can use what you made in other projects.</span></button>
          <button disabled={none} onClick={() => go('begin')}><strong><Icon name="shape" />Plan it first</strong><span className="soft">Four short questions, three looks, and then the first piece of work.</span></button>
        </div>
        <p className="soft" role={why ? 'alert' : undefined}>{why || 'Both make a project in a folder of its own. Nothing goes to GitHub until you say so.'}</p>
      </section></div></div>
    </main>
  );
}

/** The start of a project that began with a first version: until there is one, then what has to be known before it is built on, and then its first cards. */
export function QuickStart({ s, project, sessions, onSession, onThrow, onAgents }: { s: Started; project: Project; sessions: SessionInfo[]; onSession: (id: string) => void; onThrow: () => void; onAgents: () => void }) {
  const quick = s.quick!, { look, versions, end, going } = quick;
  const [why, setWhy] = useState('');
  const run = (what: Promise<unknown>) => { setWhy(''); what.catch((e) => setWhy(said(e))); };
  const saving = Boolean((s.doing && look?.open) || going);
  // while there is something to play with, that is where the person belongs
  const to = !end && !s.doing && !look?.open ? (versions.find((v) => v.session === look?.session) ?? versions.at(-1))?.session : undefined;
  const there = to !== undefined && sessions.some((x) => x.id === to);
  useEffect(() => { if (there) onSession(to); }, [to, there]);

  const at = versions.find((v) => v.session === (end ?? look)?.session), nth = at ? versions.indexOf(at) + 1 : 0;
  return (
    <main className="main">
      <header className="top"><h1>{s.name && s.path ? s.name : 'New project'}</h1>
        {!end && look?.open && <button className="button quiet" disabled={saving} onClick={() => run(cairvio.starting.playOn(s.id))}><Icon name="back" />Back to playing</button>}
        {!end && !look?.open && <button className="button quiet" disabled={!!s.doing} onClick={onThrow}>Throw it away</button>}
      </header>
      <div className="scroll"><div className="column building">
        {end ? <Next s={s} nth={nth} onSession={onSession} onWhy={setWhy} />
          : look?.open ? (look.busy ? <><h2>Looking at your version</h2><p className="thinking soft"><span className="spin" />Cairvio reads what you said and how it was made. That takes a few minutes, and nothing changes in it.</p></>
            : look.why ? <><h2>That didn’t work</h2><p className="soft">{look.why}</p><div className="choices"><button className="button" onClick={() => run(cairvio.starting.buildOn(s.id, look.session))}>Look again</button><button className="button quiet" onClick={() => run(cairvio.starting.unlooked(s.id))}>Go on without it</button></div></>
            : <Found s={s} look={look} off={saving} run={run} />)
          : <><div className="you"><p>{s.words}</p></div>
              {s.doing ? <p className="thinking soft"><span className="spin" />{s.doing}</p>
                : !versions.length && <><p className="soft">It stopped before there was a version. What was done already is kept.</p><button className="button" onClick={() => run(cairvio.starting.quickOn(s.id))}>Go on</button></>}</>}
      </div></div>
      {(why || (s.why && !s.done) || end || (look?.open && !look.busy && !look.why)) && <footer className="dock"><div className="column">
        {(why || (s.why && !s.done)) && <p className="notice" role="alert">{why || s.why}</p>}
        {end ? <Say project={project} onOpen={onSession} onAgents={onAgents} />
          : look?.open && !look.busy && !look.why && (s.doing ? <p className="thinking soft"><span className="spin" />{s.doing}</p>
            : <div className="play-bar"><span className="soft">{going ? 'It stopped before everything was saved. What was done already is kept.' : wayOfLook(look) === 'repair' ? 'Your yes saves this version as the start of your project.' : 'Your yes keeps this version as the example beside the new one.'}</span><button className="button main" onClick={() => run(cairvio.starting.goOn(s.id))}>{going ? 'Finish it' : 'Yes, go on from here'}</button></div>)}
      </div></footer>}
    </main>
  );
}

const WAYS: [QuickWay, string, string][] = [
  ['repair', 'Repair it first', 'You keep this version. The first cards make it strong enough to build on.'],
  ['again', 'Build it again, with a plan', 'This version stays as the example of how it looks and works. Its code isn’t copied.'],
];
function Found({ s, look, off, run }: { s: Started; look: QuickLook; off: boolean; run: (what: Promise<unknown>) => void }) {
  const settle = (item: string, to: 'keep' | 'out' | 'off', now: boolean) => run(cairvio.starting.settle(s.id, item, now ? null : to));
  const way = wayOfLook(look);
  return (
    <>
      {look.unread && <p className="notice">Cairvio didn’t read this version, so it can’t tell what is weak in it or what you asked for. You can still go on.</p>}
      {!look.unread && <section>
        <h2>What it must keep doing<span>Only what you said yourself</span></h2>
        {look.keeps.length ? <ul className="lines">{look.keeps.map((k) => (
          <li key={k.id} className={k.off ? 'off' : ''}><Icon name={k.off ? 'close' : 'ok'} size={15} /><span className="grow">{k.say}</span><span className="dim" title={k.quote}>{k.off ? 'No promise' : BY[k.from]}</span><button className="link" disabled={off} aria-label={`${k.off ? 'Put back' : 'Leave out'}: ${k.say}`} onClick={() => settle(k.id, 'off', Boolean(k.off))}>{k.off ? 'Put back' : 'Leave out'}</button></li>
        ))}</ul> : <p className="soft">Nothing you said is a promise yet. You can say with every piece of work what has to stay.</p>}
      </section>}
      {look.extras.length > 0 && <section>
        <h2>It also does this<span>You never asked for it</span></h2>
        <p className="soft">Leave it open, and it stays without a promise.</p>
        <ul className="lines">{look.extras.map((e) => (
          <li key={e.id}><span className="grow">{e.say}</span><span className="switch" role="group" aria-label={e.say}><button disabled={off} aria-pressed={e.choice === 'keep'} onClick={() => settle(e.id, 'keep', e.choice === 'keep')}>Keep it</button><button disabled={off} aria-pressed={e.choice === 'out'} onClick={() => settle(e.id, 'out', e.choice === 'out')}>Take it out</button></span></li>
        ))}</ul>
      </section>}
      <section>
        <h2>{look.unread ? 'How to go on' : <>What is weak underneath<span>It was made quickly</span></>}</h2>
        {look.unread ? null : look.weak.length ? <ul className="lines weak">{look.weak.map((w) => <li key={w.fix}><Icon name="alert" size={15} /><span className="grow"><strong>{w.say}</strong><span className="soft">{w.why}</span></span></li>)}</ul> : <p className="soft">Cairvio found nothing that gets in the way.</p>}
        <div className="ways" role="radiogroup" aria-label="How to go on">{WAYS.map(([id, name, what]) => (
          <button key={id} role="radio" aria-checked={way === id} disabled={off} onClick={() => run(cairvio.starting.way(s.id, id))}><strong>{name}{!look.unread && look.advice === id && <span className="tag">My advice</span>}</strong><span className="soft">{what}</span>{look.advice === id && look.because && <span className="soft">{look.because}</span>}</button>
        ))}</div>
      </section>
    </>
  );
}

function Next({ s, nth, onSession, onWhy }: { s: Started; nth: number; onSession: (id: string) => void; onWhy: (why: string) => void }) {
  const { end, versions } = s.quick!;
  return (
    <>
      <p className="kept-as soft"><Icon name="ok" size={15} /><span className="grow">{versions.length > 1 ? `Version ${nth}` : 'Your first version'} is saved as {end!.way === 'repair' ? 'the start of your project' : 'the example for the new one'}. From here every piece of work gets a plan, promises, checks and a review.</span><button className="link" onClick={() => onSession(end!.session)}>Open it</button></p>
      <section>
        <h2>The first cards<span>In order</span></h2>
        <ol className="firsts">{(s.cards ?? []).map((c, i) => <li key={`${i} ${c.title}`}><button className={`card ${i || s.done ? '' : 'start'}`} onClick={() => { onWhy(''); cairvio.starting.build(s.id, i).then(onSession, (e) => onWhy(said(e))); }}>{!i && !s.done && <span className="why">Start here</span>}<strong>{c.title}</strong><span className="soft">{c.what}</span><span className="meta"><span className="tag">{c.size}</span><span className={i ? 'go dim' : 'go'}>{c.session ? 'Open' : 'Start'}</span></span></button></li>)}</ol>
      </section>
    </>
  );
}

/** The versions beside each other, on top of the talk of one. */
export function Versions({ s, at, onSession }: { s: Started; at: string; onSession: (id: string) => void }) {
  const { versions } = s.quick!;
  if (versions.length < 2) return null;
  return <div className="switch" role="group" aria-label="Versions">{versions.map((v, i) => <button key={v.session} aria-pressed={v.session === at} title={v.asked} onClick={() => onSession(v.session)}>Version {i + 1}</button>)}</div>;
}

/** Under the talk of a first version: another one, or building on this one. */
export function PlayBar({ s, view, asking, setAsking, onStart, onSession }: { /** The person says what the next one should do differently: then that is the only box. */ asking: boolean; setAsking: (on: boolean) => void; s: Started; view: SessionView; onStart: () => void; onSession: (id: string) => void }) {
  const [why, setWhy] = useState('');
  const { look, versions } = s.quick!, busy = view.state === 'working' || Boolean(view.wakeAt);
  const open = look?.open && look.session === view.id ? look.key : '';
  const was = useRef(open);
  useEffect(() => { if (open && open !== was.current) onStart(); was.current = open; }, [open]);
  if (!isPlaying(s)) return null;
  if (s.doing) return <p className="thinking soft"><span className="spin" />{s.doing}</p>;
  const again = async (t: string) => { setWhy(''); try { const id = await cairvio.starting.another(s.id, t); setAsking(false); onSession(id); } catch (e) { setWhy(said(e)); throw e; } };
  return (
    <>
      {why && <p className="notice" role="alert">{why}</p>}
      {asking ? (
        <div className="ask tall"><div className="words"><strong>What should the next one do differently?</strong><span className="soft">This version stays, so you can compare.</span></div>
          <Composer focus placeholder="A calmer look, for example" onSend={again} /><button className="button quiet" onClick={() => setAsking(false)}>Not now</button></div>
      ) : (
        <div className="play-bar">{busy && <span className="soft">You can do something else meanwhile.</span>}
          {versions.length < MOST_VERSIONS && <button className="button" disabled={busy} onClick={() => setAsking(true)}>Try again</button>}
          <button className={`button ${view.question ? '' : 'main'}`} disabled={busy} onClick={() => { setWhy(''); if (open) onStart(); else cairvio.starting.buildOn(s.id, view.id).catch((e) => setWhy(said(e))); }}>Build on this</button></div>
      )}
    </>
  );
}
