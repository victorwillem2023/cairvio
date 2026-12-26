import { useState } from 'react';
import type { Question } from '../shared/types';
import { advised, inTwo } from '../shared/asked';
import { agentSaid, kitSaid } from '../shared/plain';
import { Looser } from './Allow';
import { Icon } from './Icon';
import { Markdown } from './Markdown';
import { Sides } from './Points';
import { useUnsent } from './unsent';
import { SignInButton, useAccount } from './SignIn';
import { HOW_TO_SIGN_IN, needsYou, SIGN_IN } from '../shared/account';
import { ToolWish } from './ToolAsk';
import './chatcard.css';
import './ask.css';
import { Facts, Swatches, Web } from './Shape';

type Each = Extract<Question, { kind: 'reply' }>;
/** More than one question: each gets its own answer, and they go in one message. */
function AskEach({ q, each, session, onAnswer }: { q: Each; each: NonNullable<Each['each']>; session: string; onAnswer: (keys: string[]) => void }) {
  const [said, setSaid, clear] = useUnsent<Record<number, string>>(`${session} ${each.map((e) => e.text).join(' ')}`, () => ({}));
  const keys = Object.values(said).filter(Boolean);
  // what belongs to none of the questions, such as repairing a check that fails, stands beside them
  const apart = q.choices.filter((c) => !each.some((e) => e.choices.some((x) => x.key === c.key)));
  const send = () => { if (keys.length) { clear(); onAnswer(keys); } };
  const typed = (i: number) => (said[i]?.startsWith(`${i}=`) ? said[i].slice(`${i}=`.length) : '');
  return (
    <section className="ask each" aria-label="Questions for you">
      <strong>{agentSaid(q.title)}</strong>
      <ol>{each.map((e, i) => (
        <li key={i}>
          <span id={`${q.id}-${i}`}>{e.n && `${e.n}. `}{agentSaid(e.text)}</span>
          <div role="group" aria-labelledby={`${q.id}-${i}`}>
            {e.choices.map((c) => { const key = `${i}:${c.key}`; return <button key={key} className="button small" aria-pressed={said[i] === key} onClick={() => setSaid({ ...said, [i]: said[i] === key ? '' : key })}>{agentSaid(c.label)}</button>; })}
            <input aria-labelledby={`${q.id}-${i}`} placeholder={e.choices.length ? 'Or in your own words' : 'Your answer'} value={typed(i)} onChange={(ev) => setSaid({ ...said, [i]: ev.target.value.trim() && `${i}=${ev.target.value}` })} onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.nativeEvent.isComposing && each.every((_, n) => said[n])) send(); }} />
          </div>
        </li>
      ))}</ol>
      <div className="choices">
        {apart.map((c) => <button key={c.key} className="button" onClick={() => { clear(); onAnswer([c.key]); }}>{agentSaid(c.label)}</button>)}
        <button className="button main" disabled={!keys.length} onClick={send}>{keys.length > 1 ? 'Send my answers' : 'Send my answer'}</button>
      </div>
    </section>
  );
}

export function Ask({ q, session, onAnswer }: { q: Question; session: string; onAnswer: (keys: string[]) => void }) {
  return q.kind === 'reply' && q.each ? <AskEach q={q} each={q.each} session={session} onAnswer={onAnswer} /> : <AskOne q={q} onAnswer={onAnswer} />;
}

function Named({ label }: { label: string }) {
  const [name, advice] = advised(label);
  return <span className="label">{name}{advice && <span className="tag">My advice</span>}</span>;
}

/** A yes to these gives the agent something it may do from then on. */
const BY_HAND: ReadonlySet<Question['kind']> = new Set(['allow', 'reach', 'tool']);
function AskOne({ q, onAnswer }: { q: Question; onAnswer: (keys: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]), account = useAccount();
  const many = q.kind === 'pick' && q.many;
  // room for a text under an answer, or for a whole sentence; a few words are a button
  const long = q.choices.some((c) => c.hint || c.label.length > (q.kind === 'pick' ? 24 : 40)), tall = q.kind === 'pick' || (q.kind === 'reply' && long);
  // short names without a word beside them stand next to each other
  const rows = tall && long, [ask, rest] = q.kind === 'pick' ? inTwo(agentSaid(q.title)) : [agentSaid(q.title), ''];
  // going on would only stop again
  const signs = q.kind === 'trouble' && Boolean(q.account) && q.choices.some((c) => c.key === 'go-on') && !q.choices.some((c) => c.key === 'sign-in') && needsYou(account);
  const press = (key: string) => {
    if (many) setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
    else onAnswer([key]);
  };
  return (
    <section className={`ask ${tall ? 'tall' : ''}${rows ? ' rows' : ''}${q.kind === 'tool' ? ' wish' : ''}`} aria-label="Question for you" {...(BY_HAND.has(q.kind) ? { 'data-by-hand': true } : {})}>
      <div className="words">
        <strong>{ask}</strong>{rest && <p>{rest}</p>}
        {(q.kind === 'pick' || q.kind === 'differs') && q.of > 1 && <span className="soft">{q.nth} of {q.of}</span>}
        {q.kind === 'differs' && <Sides point={q.point} left="You asked" />}
        {q.kind === 'place' && <><Facts facts={q.heed.facts} />{q.heed.around && q.heed.around.usedBy.length > 0 && <Web left={q.heed.around.usedBy} middle={[q.heed.around.name]} labels={['Uses it', 'This part', '']} />}</>}
        {q.kind === 'clash' && <span className="soft">“{q.other.title}” also changes {q.files.slice(0, 3).join(', ')}{q.files.length > 3 && ` and ${q.files.length - 3} more`}. Nothing is lost: when both go on, they are joined at the end, and you hear it when they still clash.</span>}
        {q.kind === 'reach' && (q.ask.what === 'rules' ? <Looser rules={q.ask.rules} />
          : <span className="reaches">{q.ask.what === 'host' ? <>{q.ask.parts.map((p) => <span key={p} className="tag">{p}</span>)}<i /><Icon name="web" size={16} /><strong>{q.ask.host}</strong></> : <><Icon name="data" size={16} />{q.ask.files.slice(0, 4).map((f) => <span key={f} className="tag">{f}</span>)}{q.ask.files.length > 4 && <span className="soft">and {q.ask.files.length - 4} more</span>}</>}</span>)}
        {q.kind === 'tool' && <ToolWish ask={q.ask} />}
        {q.kind === 'style' && <Swatches values={q.values} />}
        {q.kind === 'allow' && <>{q.why && <span className="soft">Why it asks: {kitSaid(q.why)}</span>}<code>{q.detail}</code></>}
        {q.kind === 'trouble' && <span className="soft">{signs ? `${SIGN_IN} ${HOW_TO_SIGN_IN} Then you can go on.` : q.detail}</span>}
        {q.kind === 'plan' && <div className="plan"><Markdown text={agentSaid(q.plan)} /></div>}
      </div>
      {q.choices.length > 0 && (
        <div className="choices">
          {q.choices.map((c) => ((c.key === 'sign-in' && q.kind === 'trouble' && q.account) || (signs && c.key === 'go-on') ? <SignInButton key={c.key} /> :
            <button key={c.key} className={`button ${c.main && !tall ? 'main' : ''}`} aria-pressed={many ? picked.includes(c.key) : undefined} onClick={() => press(c.key)}>
              {rows ? <Named label={agentSaid(c.label)} /> : agentSaid(c.label)}{c.hint && <small>{agentSaid(c.hint)}</small>}
            </button>
          ))}
          {many && <button className="button main" disabled={!picked.length} onClick={() => onAnswer(picked)}>That’s it</button>}
        </div>
      )}
    </section>
  );
}
