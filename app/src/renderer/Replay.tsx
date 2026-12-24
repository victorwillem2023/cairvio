import { useState } from 'react';
import type { Example, Examples as Now, Outcome, Ran } from '../shared/types';
import { Icon, type IconName } from './Icon';

const { cairvio } = window;
const MARK: Record<Ran['is'], [tone: string, icon: IconName, say: string]> = {
  else: ['red', 'alert', 'Not what you agreed'], also: ['amber', 'alert', 'Changed, and you never asked'], changed: ['blue', 'change', 'Changed. Is this what you want?'], agreed: ['green', 'ok', 'As you agreed'], same: ['soft', 'ok', 'Stayed the same'], new: ['soft', 'plus', 'New, with nothing to compare it with'], unknown: ['dim', 'other', 'Couldn’t be checked'],
};
const ORDER: Ran['is'][] = ['else', 'also', 'changed', 'agreed', 'same', 'new', 'unknown'];
const WHY = {
  language: 'Cairvio can only run JavaScript and TypeScript here for now, so it couldn’t run the old and the new code beside each other.',
  screens: 'This change is in the screens. Cairvio can’t run those beside each other here yet.',
  failed: 'Cairvio couldn’t run the old and the new code beside each other this time.',
};
const FEW = 3;

/** The same input through the old and the new code, really run, with what came out side by side. It stands in the card that asks for a yes, or in one of its own. */
export function Examples({ session, now }: { session: string; now: Now | 'busy' }) {
  const [all, setAll] = useState(false);
  if (now === 'busy') return <div className="replay" aria-live="polite"><div className="head"><span className="name">Before and after</span><span className="soft mark"><span className="spin" />Running both versions</span></div></div>;
  if (now.cannot) return <p className="soft cannot"><Icon name="other" size={14} />{WHY[now.cannot]}</p>;
  if (!now.list.length) return null;
  const rank = (e: Example) => ORDER.indexOf(e.choice === 'keep' ? 'same' : e.ran?.is ?? 'unknown');
  const rows = now.list.map((e, n) => ({ e, n })).sort((a, b) => rank(a.e) - rank(b.e));
  const counts = ORDER.map((is) => [is, now.list.filter((e) => (e.ran?.is ?? 'unknown') === is).length] as const).filter(([, n]) => n);
  return (
    <div className="replay" aria-live="polite">
      <div className="head"><span className="name">Before and after</span>
        <span className="tally">{counts.map(([is, n]) => <span key={is} className={MARK[is][0]} title={MARK[is][2]}><Icon name={MARK[is][1]} size={14} />{n}<span className="cut"> {is === 'unknown' ? 'not checked' : is === 'same' ? 'the same' : is === 'agreed' ? 'as agreed' : is === 'also' ? 'not asked' : is === 'changed' ? 'changed' : is === 'new' ? 'new' : 'wrong'}</span></span>)}</span>
      </div>
      <ul>{rows.slice(0, all ? undefined : FEW).map(({ e, n }) => <Row key={n} session={session} e={e} n={n} />)}</ul>
      {rows.length > FEW && <button className="more-of" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}<Icon name={all ? 'up' : 'down'} size={14} /></button>}
    </div>
  );
}

function Row({ session, e, n }: { session: string; e: Example; n: number }) {
  const ran = e.ran ?? { is: 'unknown' as const };
  const [tone, icon, says] = MARK[ran.is];
  const say = ran.asked ? 'Changed. Is this what you meant?' : says;
  const judge = (ran.is === 'also' || ran.is === 'changed') && !e.choice;
  const send = (choice: NonNullable<Example['choice']>) => void cairvio.app.example(session, n, choice);
  return (
    <li className={`is-${ran.is}`}>
      <div className="goes-in"><strong>{e.input}</strong>{e.limit && <Limit at={e.limit} />}</div>
      {ran.before && ran.after ? (
        <div className="fromto"><Side name="Before" o={ran.before} /><span className="to"><Icon name="right" size={16} /></span><Side name="Now" o={ran.after} was={ran.before} tone={ran.is === 'same' || ran.is === 'new' ? '' : tone} /></div>
      ) : <div className="fromto nil"><span>?</span><p>{ran.why ?? 'It didn’t run'}</p></div>}
      <div className="says-it">
        <span className={`${tone} mark`}><Icon name={icon} size={14} />{e.choice === 'keep' ? 'You kept this' : say}</span>
        {ran.is === 'else' && e.expect && <small className="dim">You agreed: “{e.expect.agreed}”</small>}
        {ran.before && ran.why && <small className="dim">{ran.why}</small>}
        {ran.asked && <small className="dim">This may be about “{ran.asked}”</small>}
        {judge && <span className="keep-or"><button className="button small" onClick={() => send('keep')}>Keep it</button>{ran.asked ? <button className="button small" onClick={() => send('fix')}>Not what I meant</button> : <button className="button small" onClick={() => send('undo')}><Icon name="undo" size={14} />Undo it</button>}</span>}
        {ran.is === 'else' && !e.choice && <span className="keep-or"><button className="button small main" onClick={() => send('fix')}>Have it solved</button></span>}
      </div>
    </li>
  );
}

/** One result. A small number of things is drawn too, with the new ones lit up. */
function Side({ name, o, was, tone = '' }: { name: string; o: Outcome; was?: Outcome; tone?: string }) {
  const from = was?.count;
  return (
    <div className={`result ${tone}`}><small>{name}</small><b>{o.say}</b>
      {o.count !== undefined && o.count > 0 && <span className="pieces" aria-hidden="true">{Array.from({ length: Math.max(o.count, from ?? 0) }, (_, i) => <i key={i} className={i >= o.count! ? 'less' : from !== undefined && i >= from ? 'added' : ''} style={{ '--i': i } as React.CSSProperties} />)}</span>}
    </div>
  );
}

const PLACE = { under: 'just under the limit', on: 'exactly on the limit', over: 'just over the limit' };
/** A dot that moves to its place beside the limit. */
const Limit = ({ at }: { at: NonNullable<Example['limit']> }) => <span className={`limit at-${at}`}><i aria-hidden="true"><b /></i>{PLACE[at]}</span>;
