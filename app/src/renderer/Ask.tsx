import { useState } from 'react';
import type { Question } from '../shared/types';
import { agentSaid, kitSaid } from '../shared/plain';
import { Looser } from './Allow';
import { Icon } from './Icon';
import { Markdown } from './Markdown';
import { Sides } from './Points';
import { ToolWish } from './ToolAsk';
import { Facts, Swatches, Web } from './Shape';

export function Ask({ q, onAnswer }: { q: Question; onAnswer: (keys: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const many = q.kind === 'pick' && q.many;
  const tall = q.kind === 'pick' || (q.kind === 'reply' && q.choices.some((c) => c.label.length > 24));
  const press = (key: string) => {
    if (many) setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
    else onAnswer([key]);
  };
  return (
    <section className={`ask ${tall ? 'tall' : ''}${q.kind === 'tool' ? ' wish' : ''}`} aria-label="Question for you">
      <div className="words">
        <strong>{agentSaid(q.title)}</strong>
        {(q.kind === 'pick' || q.kind === 'differs') && q.of > 1 && <span className="soft">{q.nth} of {q.of}</span>}
        {q.kind === 'differs' && <Sides point={q.point} left="You asked" />}
        {q.kind === 'place' && <><Facts facts={q.heed.facts} />{q.heed.around && q.heed.around.usedBy.length > 0 && <Web left={q.heed.around.usedBy} middle={[q.heed.around.name]} labels={['Uses it', 'This part', '']} />}</>}
        {q.kind === 'clash' && <span className="soft">“{q.other.title}” also changes {q.files.slice(0, 3).join(', ')}{q.files.length > 3 && ` and ${q.files.length - 3} more`}. Nothing is lost: when both go on, they are joined at the end, and you hear it when they still clash.</span>}
        {q.kind === 'reach' && (q.ask.what === 'rules' ? <Looser rules={q.ask.rules} />
          : <span className="reaches">{q.ask.what === 'host' ? <>{q.ask.parts.map((p) => <span key={p} className="tag">{p}</span>)}<i /><Icon name="web" size={16} /><strong>{q.ask.host}</strong></> : <><Icon name="data" size={16} />{q.ask.files.slice(0, 4).map((f) => <span key={f} className="tag">{f}</span>)}{q.ask.files.length > 4 && <span className="soft">and {q.ask.files.length - 4} more</span>}</>}</span>)}
        {q.kind === 'tool' && <ToolWish ask={q.ask} />}
        {q.kind === 'style' && <Swatches values={q.values} />}
        {q.kind === 'allow' && <>{q.why && <span className="soft">Why it asks: {kitSaid(q.why)}</span>}<code>{q.detail}</code></>}
        {q.kind === 'trouble' && <span className="soft">{q.detail}</span>}
        {q.kind === 'plan' && <div className="plan"><Markdown text={agentSaid(q.plan)} /></div>}
      </div>
      {q.choices.length > 0 && (
        <div className="choices">
          {q.choices.map((c) => (
            <button key={c.key} className={`button ${c.main && !tall ? 'main' : ''}`} aria-pressed={many ? picked.includes(c.key) : undefined} onClick={() => press(c.key)}>
              {agentSaid(c.label)}{c.hint && <small>{agentSaid(c.hint)}</small>}
            </button>
          ))}
          {many && <button className="button main" disabled={!picked.length} onClick={() => onAnswer(picked)}>That’s it</button>}
        </div>
      )}
    </section>
  );
}
