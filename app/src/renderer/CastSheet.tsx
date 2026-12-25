import { useState } from 'react';
import { changesIn, coloursOf, isOlder, LEAST, markOf, MOST, soundLook, tall, WAYS, type Change, type Look, type Way } from '../shared/cast';
import { MOODS, PARTS, VIEWS, type Mood, type Part } from '../shared/figure';
import { Drawing, type CastProps } from './CastDrawing';
import { Icon } from './Icon';

const { cairvio } = window;
const NAMES = { front: 'Front', side: 'Side', back: 'Back' }, PLACES: Record<Part, string> = { hat: 'On the head', hair: 'Hair', coat: 'Body', beard: 'Beard', extra: 'Worn or carried' };
const QUICK: [label: string, how: (l: Look) => Look][] = [
  ['Taller', (l) => tall(l, Math.min(MOST, Math.round(l.height * 1.08)))], ['Smaller', (l) => tall(l, Math.max(LEAST, Math.round(l.height / 1.08)))],
  ['Broader', (l) => soundLook({ ...l, shoulders: l.shoulders * 1.1 }, l)], ['Slimmer', (l) => soundLook({ ...l, shoulders: l.shoulders / 1.1 }, l)],
  ['Larger head', (l) => soundLook({ ...l, head: l.head * 1.08 }, l)], ['Smaller head', (l) => soundLook({ ...l, head: l.head / 1.08 }, l)],
];

/** Everything about how one of them looks, from three sides. All of it comes from the same few choices. */
export function CastSheet({ m, project, busy, change, ask, onCard, onBoard, to, onRemove }: CastProps & { onRemove: (() => void) | undefined }) {
  const [wish, setWish] = useState('');
  const [rule, setRule] = useState('');
  const [next, setNext] = useState<(Change & { of: string }) | null>(null);
  const [height, setHeight] = useState<string | null>(null);
  const l = m.look!, put = (look: Look, tag = '') => change((x) => ({ ...x, look }), tag);
  // it was made for the look of that moment
  const shown = next?.of === JSON.stringify(l) ? next : null;
  const size = () => { const n = Number(height); if (height?.trim() && Number.isFinite(n) && n >= LEAST && n <= MOST && n !== l.height) put(tall(l, Math.round(n))); setHeight(null); };
  const views = (look: Look, words: string) => <figure><div className="c-stage c-turn">{VIEWS.map((v) => <span key={v}><Drawing look={look} view={v} />{!shown && <em className="soft">{NAMES[v]}</em>}</span>)}</div><figcaption>{words}</figcaption></figure>;
  return (
    <div className="t-work">
      <div className="scroll c-sheet">
        {shown ? <section className="c-both"><div>{views(l, 'Now')}{views(shown.look, 'After')}</div><p>{shown.said}</p><ul className="soft">{changesIn(l, shown.look).map((t) => <li key={t}>{t}</li>)}</ul>
          <div className="btnrow"><button className="button main" onClick={() => { put({ ...shown.look, always: l.always }); setNext(null); setWish(''); }}>Keep it</button><button className="button" onClick={() => setNext(null)}>Leave it as it was</button></div></section>
          : <section className="c-main"><span className="c-tag">Concept</span>{views(l, '')}</section>}
        <form className="c-say" onSubmit={(e) => { e.preventDefault(); if (wish.trim() && !busy) void ask('change', () => cairvio.cast.change(project, m.key, wish), (c) => setNext({ ...c, of: JSON.stringify(l) })); }}>
          <input aria-label="What should change?" placeholder="Say what should change, such as: a darker coat with a hood" maxLength={1000} value={wish} onChange={(e) => setWish(e.target.value)} /><button className="button" disabled={!wish.trim() || busy !== ''}>{busy === 'change' && <span className="spin" />}{busy === 'change' ? 'Drawing it' : 'Show me'}</button></form>
        <div className="btnrow">{QUICK.slice(0, l.drawn ? 2 : 6).map(([label, how]) => <button key={label} className="button small" onClick={() => put(how(l))}>{label}</button>)}</div>
        {!l.drawn && <section><h2>Faces</h2><ul className="c-faces">{(Object.entries(MOODS) as [Mood, string][]).map(([k, label]) => <li key={k}><Drawing look={l} mood={k} face /><span className="soft">{label}</span></li>)}</ul></section>}
      </div>
      <aside className="t-side"><div className="t-in">
        <label>Name<input maxLength={80} value={m.name} onChange={(e) => change((x) => ({ ...x, name: e.target.value }), `${m.key} name`)} /></label>
        <label>Who it is<textarea rows={2} maxLength={3000} value={m.who} onChange={(e) => change((x) => ({ ...x, who: e.target.value }), `${m.key} who`)} /></label>
        <label>Height in centimetres<input type="number" min={LEAST} max={MOST} value={height ?? l.height} onChange={(e) => setHeight(e.target.value)} onBlur={size} onKeyDown={(e) => { if (e.key === 'Enter') size(); }} /></label>
        {!l.drawn && <div className="c-parts">{(Object.keys(PARTS) as Part[]).map((p) => <label key={p}>{PLACES[p]}<select value={l.shapes[p]} onChange={(e) => put({ ...l, shapes: { ...l.shapes, [p]: e.target.value } })}>{Object.entries(PARTS[p]).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>)}</div>}
        <fieldset><legend>Colours</legend><div className="c-colours">{coloursOf(l).map(([k, label]) => <label key={k}><input type="color" value={l.colours[k]} onChange={(e) => put({ ...l, colours: { ...l.colours, [k]: e.target.value } }, `${m.key} ${k}`)} />{label}</label>)}</div></fieldset>
        <section className="c-rules"><h3>What always stays the same</h3>{l.always.length > 0 && <ul>{l.always.map((t, i) => <li key={i}><span>{t}</span><button className="tool" aria-label={`Remove: ${t}`} onClick={() => put({ ...l, always: l.always.filter((_, n) => n !== i) })}><Icon name="close" size={14} /></button></li>)}</ul>}
          <form onSubmit={(e) => { e.preventDefault(); const t = rule.trim(); if (!t) return; put({ ...l, always: [...l.always, t] }); setRule(''); }}><input aria-label="Something that stays the same" placeholder="Never without the scarf" maxLength={300} value={rule} onChange={(e) => setRule(e.target.value)} /><button className="button" disabled={!rule.trim()}>Add</button></form></section>
        <div className="btnrow"><button className="button quiet small" onClick={() => change((x) => ({ ...x, look: null, cards: {} }))}>Take the look away</button>{onRemove && <button className="button quiet small" onClick={onRemove}>Remove {m.name}</button>}</div>
      </div>
      <footer><Make {...{ m, busy, onCard, onBoard, to }} /></footer></aside>
    </div>
  );
}

/** From the sheet to the game: that is work for a session, with Blender or as sprites. */
export function Make({ m, busy, onCard, onBoard, to }: Pick<CastProps, 'm' | 'busy' | 'onCard' | 'onBoard' | 'to'>) {
  const now = m.look && markOf(m.look), older = isOlder(m), waits = (Object.keys(WAYS) as Way[]).find((w) => m.cards[w]?.mark === now), done = m.file && (m.from === now || (!older && !waits)), sprites = m.file?.endsWith('.png');
  if (done) return <><p className="soft">{m.from ? `The game has ${m.name} like this.` : `The game has a file for ${m.name}, and it doesn’t say which look that was made from.`}</p><button className="button" onClick={() => to('game')}>See it in the game</button>{!m.from && <button className="button" disabled={busy !== ''} onClick={() => onCard(sprites ? 'sprites' : 'model')}>Make it like this sheet</button>}</>;
  if (waits) return <><p className="soft">Making the {waits === 'model' ? '3D model' : 'sprites'} is in What’s next, as card {m.cards[waits]!.number}.</p><button className="button" onClick={onBoard}>Open What’s next</button></>;
  const ways: Way[] = older ? [sprites ? 'sprites' : 'model'] : ['model', 'sprites'];
  return <>{older && <p className="amber">The game still has an older look.</p>}{ways.map((w, i) => <button key={w} className={`button ${i ? '' : 'main'}`} disabled={busy !== ''} onClick={() => onCard(w)}>{busy === 'card' && !i && <span className="spin" />}{older ? `Bring the ${w === 'model' ? 'model' : 'sprites'} up to date` : w === 'model' ? 'Make the 3D model' : 'Make sprites'}</button>)}</>;
}
