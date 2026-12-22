import { useState } from 'react';
import type { Question } from '../shared/types';
import { Markdown } from './Markdown';

export function Ask({ q, onAnswer }: { q: Question; onAnswer: (keys: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const many = q.kind === 'pick' && q.many;
  const tall = q.kind === 'pick' || (q.kind === 'reply' && q.choices.some((c) => c.label.length > 24));
  const press = (key: string) => {
    if (many) setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
    else onAnswer([key]);
  };
  return (
    <section className={`ask ${tall ? 'tall' : ''}`} aria-label="Question for you">
      <div className="words">
        <strong>{q.title}</strong>
        {q.kind === 'pick' && q.of > 1 && <span className="soft">{q.nth} of {q.of}</span>}
        {q.kind === 'allow' && <code>{q.detail}</code>}
        {q.kind === 'trouble' && <span className="soft">{q.detail}</span>}
        {q.kind === 'plan' && <div className="plan"><Markdown text={q.plan} /></div>}
      </div>
      {q.choices.length > 0 && (
        <div className="choices">
          {q.choices.map((c) => (
            <button key={c.key} className={`button ${c.main && !tall ? 'main' : ''}`} aria-pressed={many ? picked.includes(c.key) : undefined} onClick={() => press(c.key)}>
              {c.label}{c.hint && <small>{c.hint}</small>}
            </button>
          ))}
          {many && <button className="button main" disabled={!picked.length} onClick={() => onAnswer(picked)}>That’s it</button>}
        </div>
      )}
    </section>
  );
}
