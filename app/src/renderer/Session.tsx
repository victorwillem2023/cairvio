import { useEffect, useRef, useState } from 'react';
import type { Item, Pointed, SessionView, Stage, Step, Trouble } from '../shared/types';
import { summary } from '../engine/steps';
import { NAMES } from '../shared/agents';
import { Ask } from './Ask';
import { Composer } from './Composer';
import { Diff } from './Diff';
import { Icon } from './Icon';
import { Live } from './Live';
import { LOCAL, Markdown } from './Markdown';
import { IntentCard } from './Points';
import { EffectCard } from './Shape';
import { ChangesCard, Checks, Pictures, Plan, Review } from './Reports';

const { cairvio } = window;
const RAIL: [Stage, string][] = [['plan', 'Plan'], ['build', 'Build'], ['check', 'Checks'], ['commit', 'Your yes'], ['push', 'On GitHub']];
const REACHED: Record<Stage, string> = { plan: 'You approved the plan', build: 'It works in its own folder, main stays safe', check: 'All checks passed', commit: 'Committed after your yes', push: 'On GitHub' };
const TROUBLE = (name: string): Record<Trouble['kind'], string> => ({ limit: `Your ${name} plan was used up`, signin: `${name} no longer knew you`, hooks: `${name} didn’t follow the stop points yet`, offline: 'The connection was gone', stopped: 'It stopped halfway' });

export function Session({ view }: { view: SessionView }) {
  const end = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const top = useRef(0);
  const list = useRef<HTMLOListElement>(null);
  const toEnd = () => { if (follow.current) end.current?.scrollIntoView({ block: 'end' }); };
  useEffect(toEnd, [view]);
  // It also gets longer without news: a picture comes in, or the app opens beside it and leaves less room.
  useEffect(() => {
    const watch = new ResizeObserver(toEnd);
    watch.observe(list.current!);
    return () => watch.disconnect();
  }, []);
  const busy = view.state === 'working';
  const q = view.question;

  // The app opens by itself each time the agent hands something over to try; closed, it stays closed until the next time.
  const turn = view.app?.turn ?? 0;
  const [app, setApp] = useState(false);
  const [page, setPage] = useState<{ url: string }>();
  const [pointed, setPointed] = useState<Pointed[]>([]);
  const shown = useRef(view.state === 'quiet' ? turn : 0);
  useEffect(() => { if (!busy && turn > shown.current) { shown.current = turn; setPage(undefined); setApp(true); } }, [turn, busy]);

  return (
    <main className={app ? 'main split' : 'main'}>
      <div className="talk">
      <header className="top">
        <h1>{view.title}{view.card && <span className="soft"> #{view.card}</span>}</h1>
        {view.app && !app && <button className="button quiet open" onClick={() => setApp(true)}><Icon name="app" />Open the app</button>}
        <button className="button quiet" disabled={!view.agentId || busy} title="Go on in your terminal" onClick={() => cairvio.terminal(view.id)}><Icon name="terminal" />Terminal</button>
      </header>
      {view.card && <Rail reached={view.stages} />}
      <div className="scroll" onScroll={(e) => {
        // only scrolling up lets go of the end, not a timeline that got longer
        const el = e.currentTarget;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) follow.current = true;
        else if (el.scrollTop < top.current - 2) follow.current = false;
        top.current = el.scrollTop;
      }}>
        <ol className="column timeline" ref={list} onClick={(e) => {
          const link = (e.target as Element).closest('a');
          if (link && LOCAL.test(link.href)) { e.preventDefault(); setPage({ url: link.href }); setApp(true); }
        }}>
          {view.items.filter((it, i) => !onlyProof(it, view.items[i + 1])).map((it, i, all) => <Row key={it.id} session={view.id} item={it} last={i === all.length - 1} busy={busy} asking={q?.kind === 'differs'} agent={NAMES[view.agent ?? 'claude'].short} />)}
          {view.live && <li className="say"><Markdown text={view.live} /></li>}
          {busy && !view.live && <li className="soft thinking"><span className="spin" />Working on it</li>}
          {view.wakeAt && <li className="soft thinking"><Icon name="clock" />Goes on by itself at {new Date(view.wakeAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Keep this program open.</li>}
        </ol>
        <div ref={end} />
      </div>
      <footer className="dock"><div className="column">
        {q && <Ask key={q.id} q={q} onAnswer={(keys) => cairvio.answer(view.id, q.id, keys)} />}
        <Composer placeholder={q ? 'Or say it in your own words' : 'Say what should change'} pointed={pointed} onDrop={(id) => setPointed((l) => l.filter((p) => p.id !== id))}
          onSend={(t) => { follow.current = true; void cairvio.say(view.id, t, pointed.map((p) => p.id)); setPointed([]); }} onStop={busy ? () => cairvio.stop(view.id) : undefined} />
        <p className="foot">{view.model && `${NAMES[view.agent ?? 'claude'].full}, ${view.model}`}{view.account === 'key' && <span className="amber"> · uses an API key, billed per use</span>}{view.account === 'plan' && ' · on your own plan'}</p>
      </div></footer>
      </div>
      {app && <Live session={view.id} turn={turn} page={page} onPointed={(p) => setPointed((l) => [...l, p])} onClose={() => { setApp(false); setPage(undefined); }} />}
    </main>
  );
}

/** One command right before the card it leads to adds a row and no news, so only the card shows. */
const CARDS = new Set<Item['kind']>(['stage', 'checks', 'review', 'pictures', 'changes']);
const onlyProof = (it: Item, next?: Item) => it.kind === 'work' && next !== undefined && CARDS.has(next.kind) && it.steps.length === 1 && it.steps[0]!.state === 'ok';

function Rail({ reached }: { reached: Stage[] }) {
  const now = RAIL.findIndex(([s]) => !reached.includes(s));
  return (
    <ol className="rail" aria-label="Steps of this card">
      {RAIL.map(([s, name], i) => {
        const state = reached.includes(s) ? 'done' : i === now ? 'now' : 'later';
        return <li key={s} className={state} aria-current={state === 'now' ? 'step' : undefined}><span>{state === 'done' ? <Icon name="ok" size={13} /> : i + 1}</span>{name}</li>;
      })}
    </ol>
  );
}

function Row({ session, item, last, busy, asking, agent }: { session: string; item: Item; last: boolean; busy: boolean; asking: boolean; agent: string }) {
  switch (item.kind) {
    case 'you': return <li className="you"><p>{item.text}</p>{item.pointed?.map((p) => <span key={p.id} className="at">{p.picture && <img src={p.picture} alt="" />}{p.label}</span>)}</li>;
    case 'say': return <li className="say"><Markdown text={item.text} /></li>;
    case 'plan': return <Plan item={item} />;
    case 'changes': return <ChangesCard session={session} changes={item.changes} />;
    case 'effect': return <EffectCard effect={item.effect} />;
    case 'intent': return <IntentCard state={item.state} points={item.points} asking={asking} />;
    case 'checks': return <Checks checks={item.checks} tries={item.tries} />;
    case 'review': return <Review rounds={item.rounds} />;
    case 'pictures': return <Pictures session={session} pictures={item.pictures} />;
    case 'stage': return <li className="stage"><Icon name="ok" />{REACHED[item.stage]}</li>;
    case 'trouble': return <li className="stage bad"><Icon name="alert" />{TROUBLE(agent)[item.trouble.kind]}{item.trouble.kind === 'stopped' && item.trouble.detail && <details><summary>Details</summary><pre>{item.trouble.detail}</pre></details>}</li>;
    case 'work': return <Work steps={item.steps} open={last && busy} />;
  }
}

function Work({ steps, open }: { steps: Step[]; open: boolean }) {
  const [shown, setShown] = useState(false);
  const busy = steps.find((s) => s.state === 'busy');
  const failed = steps.filter((s) => s.state === 'failed').length;
  return (
    <li className="work">
      <button aria-expanded={shown} onClick={() => setShown(!shown)}>
        <span className="tiles" aria-hidden="true">{[...new Set(steps.map((s) => s.kind))].slice(0, 5).map((k) => <Icon key={k} name={k} size={14} />)}</span>
        <span className="name">{open && busy ? busy.label : summary(steps)}</span>
        {failed > 0 && <span className="red">{failed} didn’t work</span>}
        <span className={shown ? 'flip' : ''}><Icon name="down" size={14} /></span>
      </button>
      {shown && <ol>{steps.map((s) => <StepRow key={s.id} step={s} />)}</ol>}
    </li>
  );
}

function StepRow({ step }: { step: Step }) {
  const more = step.detail || step.output || step.patch;
  const line = (
    <><Icon name={step.kind} size={14} /><span className="name">{step.label}{step.inner ? <span className="soft"> · {step.inner} steps</span> : null}</span>
      {step.state === 'busy' ? <span className="spin" /> : step.state === 'failed' ? <span className="red">Didn’t work</span> : <span className="green"><Icon name="ok" size={13} /></span>}</>
  );
  return <li>{more ? <details><summary>{line}</summary>{step.patch ? <Diff patch={step.patch} /> : <pre>{[step.detail, step.output].filter(Boolean).join('\n\n')}</pre>}</details> : <div>{line}</div>}</li>;
}
