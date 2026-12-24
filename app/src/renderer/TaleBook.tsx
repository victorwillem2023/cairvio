import { useState } from 'react';
import { fixed, QUESTIONS, type Person, type Tale } from '../shared/tale';
import { Icon } from './Icon';

/** The people and the rules of the story. The agent reads this page before it writes. */
export function TaleBook({ tale, change }: { tale: Tale; change: (how: (t: Tale) => Tale, tag?: string) => void }) {
  const [name, setName] = useState('');
  const [rule, setRule] = useState('');
  const put = (key: string, k: keyof Person, v: string) => change((t) => ({ ...t, people: t.people.map((p) => (p.key === key ? { ...p, [k]: v } : p)) }), `${key} ${k}`);
  const talks = (key: string) => tale.scenes.some((s) => s.say.some((l) => l.who === key));
  return (
    <div className="scroll"><div className="column wide talebook">
      <section><h2>Characters</h2><p className="soft">Your agent reads this page before it writes a word.</p>
        <ul className="t-people">{tale.people.map((p) => (
          <li key={p.key}><div className="t-name"><input aria-label="Name" maxLength={80} value={p.name} onChange={(e) => put(p.key, 'name', e.target.value)} />{!p.looks && <button className="tool" aria-label={`Remove ${p.name}`} title={talks(p.key) ? 'Still speaks in a scene' : 'Remove'} disabled={talks(p.key)} onClick={() => change((t) => ({ ...t, people: t.people.filter((x) => x.key !== p.key) }))}><Icon name="close" size={14} /></button>}</div>
            <label>Who it is<textarea rows={3} maxLength={3000} value={p.who} onChange={(e) => put(p.key, 'who', e.target.value)} /></label><label>How they talk<textarea rows={3} maxLength={3000} value={p.talk} onChange={(e) => put(p.key, 'talk', e.target.value)} /></label><label>A line that sounds right<input maxLength={300} value={p.like} onChange={(e) => put(p.key, 'like', e.target.value)} /></label></li>
        ))}</ul>
        <form className="t-add" onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (!n) return; change((t) => ({ ...t, people: [...t.people, { key: fixed(n, t.people.map((p) => p.key), 'someone'), name: n, who: '', talk: '', like: '' }] })); setName(''); }}><input aria-label="Name of a new character" placeholder="Name of a new character" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /><button className="button" disabled={!name.trim()}>Add</button></form></section>
      <section><h2>Rules of the world</h2><p className="soft">What is always true here, such as “Nobody sails in the storm”.</p>
        <ul className="t-rules">{tale.rules.map((r, i) => <li key={i}><textarea aria-label="Rule" rows={1} maxLength={500} value={r} onChange={(e) => change((t) => ({ ...t, rules: t.rules.map((x, n) => (n === i ? e.target.value : x)) }), `rule ${i}`)} /><button className="tool" aria-label="Remove this rule" onClick={() => change((t) => ({ ...t, rules: t.rules.filter((_, n) => n !== i) }))}><Icon name="close" size={14} /></button></li>)}</ul>
        <form className="t-add" onSubmit={(e) => { e.preventDefault(); const r = rule.trim(); if (!r) return; change((t) => ({ ...t, rules: [...t.rules, r] })); setRule(''); }}><input aria-label="A new rule" placeholder="A new rule" maxLength={500} value={rule} onChange={(e) => setRule(e.target.value)} /><button className="button" disabled={!rule.trim()}>Add</button></form></section>
      <section><h2>What you want</h2>{QUESTIONS.map(([q, ideas], i) => <label key={q}>{q}<input maxLength={300} value={tale.told[i] ?? ''} placeholder={ideas[0]} onChange={(e) => change((t) => ({ ...t, told: QUESTIONS.map((_, n) => (n === i ? e.target.value : t.told[n] ?? '')) }), `told ${i}`)} /></label>)}</section>
    </div></div>
  );
}
