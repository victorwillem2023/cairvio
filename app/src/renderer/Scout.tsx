import { useState, type ReactNode } from 'react';
import type { Goal, Rival, Start, Worth } from '../shared/types';
import { daysOld, GOALS, isOlder, twistOf } from '../shared/scout';
import { Icon } from './Icon';
import './scout.css';

type Say = Worth['say'];
const TONE: Record<Say, string> = { yes: 'green', maybe: 'amber', no: 'red' };
const CROWD = { quiet: 'Quiet', busy: 'Busy', full: 'Full' } as const;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const when = (at: number) => { const n = daysOld(at); return n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
const far = (b: { searches: number; pages: number }) => (b.searches || b.pages ? `${many(b.searches, 'search', 'searches')} and ${many(b.pages, 'page')} so far.` : 'Starting to search.');

const Goals = ({ goal, onGoal }: { goal?: Goal | undefined; onGoal: (g: Goal) => void }) => <div className="choices goals" role="group" aria-label="Why do you want to make it?">{GOALS.map((g) => <button key={g.id} className="button" aria-pressed={goal === g.id} title={g.about} onClick={() => onGoal(g.id)}>{g.label}</button>)}</div>;

/** On the page of a new project: the offer, how far it is, or the answer in short. It holds nothing up. */
export function ScoutLine({ s, onGoal, onStop, onOpen }: { s: Start; onGoal: (g: Goal, anew?: boolean) => void; onStop: () => void; onOpen: () => void }) {
  const [asking, setAsking] = useState(false);
  const c = s.scout, over = Boolean(s.path || s.doing);
  if (c?.busy) return <li className="quietly scouting"><span className="mark" role="status"><span className="spin" />Looking at what exists already. {far(c.busy)} You can go on meanwhile.</span><button className="link" onClick={onStop}>Stop</button></li>;
  if (c?.found) {
    const v = c.found.verdicts[c.goal], twist = twistOf(s);
    return (
      <li><span className="sign"><Icon name="search" size={15} /></span><section>
        <h2>Is it worth building?<span>{s.path ? 'Kept in your docs' : 'Advice, you decide'}</span></h2>
        <button className="frame scouted" onClick={onOpen}>
          <span className="words"><strong className={TONE[v.say]}>{v.head}</strong><span className="soft">{c.found.rivals.length ? `${CROWD[c.found.crowd]}: ${many(c.found.rivals.length, 'thing comes', 'things come')} close.` : 'Nothing close turned up.'} {twist ? `Your twist: ${twist.name}.` : c.found.twists.length ? `${many(c.found.twists.length, 'idea')} to make it yours.` : ''}</span></span>
          <span className="go">See it</span>
        </button>
        {c.failed && <p className="soft">Looking again didn’t work: {c.failed} This is the answer from before.</p>}
      </section></li>
    );
  }
  if (over) return null;
  if (c?.failed) return <li className="quietly scouting"><span>What exists already couldn’t be looked up. {c.failed} That says nothing about your idea.</span><button className="link" onClick={() => onGoal(c.goal, true)}>Try again</button></li>;
  if (!asking) return <li className="quietly scouting"><span>Not sure whether it exists already?</span><button className="link" onClick={() => setAsking(true)}>Check if it’s worth building</button></li>;
  return (
    <li className="scout-ask"><span className="sign"><Icon name="search" size={15} /></span><section>
      <h2>Why do you want to make it?<span>The advice depends on it</span></h2>
      <div className="frame"><Goals onGoal={(g) => onGoal(g)} /><p className="soft">Claude then searches the web for what exists already. That takes a few minutes and some of your Claude plan. <button className="link" onClick={() => setAsking(false)}>Not now</button></p></div>
    </section></li>
  );
}

function Close({ r }: { r: Rival }) {
  return (
    <li>
      <div className="head"><a href={r.link} target="_blank" rel="noreferrer">{r.name}</a><span className="soft">{r.price || 'Price not seen'}</span></div>
      <p>{r.near}</p>
      <dl><dt>Good</dt><dd>{r.good || <span className="dim">Nothing found about this.</span>}</dd><dt>Missing</dt><dd>{r.bad || <span className="dim">Nothing found about this.</span>}</dd></dl>
      {r.unopened && <small className="dim">It came up in a search. Its own page wasn’t opened.</small>}
    </li>
  );
}

/** Everything that was found, with what couldn't be checked. */
export function ScoutPage({ s, why, players, onBack, onGoal, onTwist, onStop }: { s: Start; why: string; players: ReactNode; onBack: () => void; onGoal: (g: Goal, anew?: boolean) => void; onTwist: (n: number | null) => void; onStop: () => void }) {
  const c = s.scout!, f = c.found!, v = f.verdicts[c.goal], over = Boolean(s.path || s.doing);
  const minutes = Math.round(f.took.ms / 60_000);
  return (
    <main className="main">
      <header className="top"><button className="button quiet" onClick={onBack}>Back</button><h1>Is it worth building?</h1></header>
      <div className="scroll"><div className="column scout">
        <p className="idea">{f.words}</p>
        {why && <p className="notice" role="status">{why}</p>}
        {isOlder(s) && <p className="notice">You added to your idea after this. What stands here is about the idea as it was.</p>}
        <section className="frame verdict">
          <Goals goal={c.goal} onGoal={(g) => onGoal(g)} />
          <h2 className={TONE[v.say]}>{v.head}</h2><p>{v.why}</p>
        </section>
        <section>
          <h2>What exists already</h2>
          <div className="crowd"><ol aria-label={`How crowded: ${CROWD[f.crowd]}`}>{(['quiet', 'busy', 'full'] as const).map((k) => <li key={k} className={k === f.crowd ? 'on' : ''}>{CROWD[k]}</li>)}</ol><p className="soft">{f.crowdWhy}</p></div>
          {f.rivals.length > 0 && <ul className="close">{f.rivals.map((r) => <Close key={r.link} r={r} />)}</ul>}
        </section>
        {players}
        {(f.twists.length > 0 || f.dropped) && <section>
          <h2>Make it yours</h2>
          <ul className="twists">{f.twists.map((t, i) => {
            const mine = c.twist === i;
            return (
              <li key={t.name} className={mine ? 'mine' : ''}>
                <div className="words"><strong>{t.name}{i === 0 && <small className="dim">Claude’s pick</small>}</strong><p>{t.what}</p><p className="soft">{t.why}</p>{t.risk && <p className="soft">What could go wrong: {t.risk}</p>}</div>
                {over ? mine && <span className="soft">You took this</span> : <button className="button" aria-pressed={mine} disabled={Boolean(c.busy)} onClick={() => onTwist(mine ? null : i)}>{mine ? 'Take it out' : 'Take this along'}</button>}
              </li>
            );
          })}</ul>
          {f.dropped && <p className="soft">Looked at and left out: {f.dropped}</p>}
        </section>}
        {f.test.do && <section><h2>Find out in one day</h2><div className="frame"><p>{f.test.do}</p><dl>{f.test.works && <><dt>It works when</dt><dd>{f.test.works}</dd></>}{f.test.stop && <><dt>Stop when</dt><dd>{f.test.stop}</dd></>}</dl></div></section>}
        <section>
          <h2>What this doesn’t know</h2>
          <ul className="gaps">{f.gaps.map((g) => <li key={g}>{g}</li>)}<li>What isn’t found can still exist.</li></ul>
          <p className="soft">Looked up {when(f.at)}, in {minutes ? many(minutes, 'minute') : 'less than a minute'}: {many(f.took.searches, 'search', 'searches')} and {many(f.took.pages, 'page')}.{f.took.cost ? ` If you paid per use it would have cost about $${f.took.cost.toFixed(2)}. With a Claude plan it counts toward your limit.` : ''}</p>
          {c.busy ? <p className="thinking soft"><span className="spin" /><span className="grow">Looking again. {far(c.busy)}</span><button className="button" onClick={onStop}>Stop</button></p>
            : <>{c.failed && <p className="notice" role="status">Looking again didn’t work: {c.failed}</p>}{!over && <button className="button" onClick={() => onGoal(c.goal, true)}>Look again</button>}</>}
        </section>
      </div></div>
    </main>
  );
}
