import { useMemo, useState } from 'react';
import { floorOf, type ChangeFigure, type ChangePart, type Mark, type Moved, type TroubleFigure, type TroublePart } from '../shared/figures';
import { agentSaid } from '../shared/plain';
import { Icon } from './Icon';

/** A long list shows a few, and the rest after a press. One more than that is just shown. */
const FEW_FILES = 4, FEW_STILL = 10, FEW_PARTS = 6, FEW_LOOKS = 6;
const MARKS: Record<Mark, string> = { changed: 'Changes', new: 'New', removed: 'Goes away' }, DONE: Record<Mark, string> = { changed: 'Changed', new: 'New', removed: 'Taken out' };

function PartOf({ p, on, built, onPick }: { p: ChangePart; on: boolean; built: boolean; onPick: () => void }) {
  const [all, setAll] = useState(false), folds = p.files.length > FEW_FILES + 1, files = all || !folds ? p.files : p.files.slice(0, FEW_FILES);
  return (
    <li className={on ? 'on' : ''}>
      <button className="part-name" aria-pressed={on} onClick={onPick}><strong>{p.name}</strong><span className="soft">{p.n === 1 ? '1 thing' : `${p.n} things`}</span></button>
      <ul>{files.map((f, i) => <li key={i}><span className={`fig-mark ${f.mark}`}>{(built ? DONE : MARKS)[f.mark]}</span><span>{agentSaid(f.title)}{f.unplanned && <small className="amber"> Not in the plan</small>}</span></li>)}</ul>
      {folds && <button className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${p.files.length - FEW_FILES} more`}</button>}
      {(all || !folds) && p.n > p.files.length && <p className="dim">And {p.n - p.files.length} more</p>}
    </li>
  );
}

/** Every part of the app as a block. The ones it is about stand in front. */
function Floor({ parts, still, quiet, words, rest, hard = false, pick, onPick }: { parts: string[]; still: string[]; quiet: number; words: string; rest: string; hard?: boolean; pick: number | null; onPick: (at: number) => void }) {
  const { tiles, view, left } = useMemo(() => floorOf(parts.length, quiet), [parts.length, quiet]);
  return (
    <figure className={hard ? 'fig-floor hard' : 'fig-floor'}>
      <svg viewBox={view.join(' ')} role="img" aria-label={`${words}: ${parts.join(', ')}`} style={{ maxWidth: Math.max(180, view[2] * 1.6) }}>
        {tiles.map(({ x, y, at }) => {
          const part = parts[at], h = part ? 14 : 4;
          return (
            <g key={at} className={part ? (pick === null || pick === at ? 'fig-tile lit' : 'fig-tile dimmed') : 'fig-tile'} onClick={part === undefined ? undefined : () => onPick(at)}>
              <title>{part ?? still[at - parts.length] ?? 'Another part'}</title>
              <polygon className="top" points={`${x},${y - 10 - h} ${x + 20},${y - h} ${x},${y + 10 - h} ${x - 20},${y - h}`} />
              <polygon className="left" points={`${x - 20},${y - h} ${x},${y + 10 - h} ${x},${y + 10} ${x - 20},${y}`} />
              <polygon className="right" points={`${x + 20},${y - h} ${x},${y + 10 - h} ${x},${y + 10} ${x + 20},${y}`} />
            </g>
          );
        })}
      </svg>
      <figcaption><strong>{words}</strong><span className="soft">{rest}{left ? ` ${left} parts aren’t drawn.` : ''}</span></figcaption>
    </figure>
  );
}

/** A value that moved, as two bars of one scale when both are numbers. */
function MovedOf({ m }: { m: Moved }) {
  const most = Math.max(m.from ?? 0, m.to ?? 0), wide = (n: number) => ({ width: `${most ? Math.max(1, (n / most) * 100) : 1}%` });
  return (
    <li>
      <strong>{agentSaid(m.title)}</strong>
      {m.from !== undefined && m.to !== undefined ? <div className="was-now"><span className="soft">Before</span><i><b style={wide(m.from)} /></i><span className="soft">{m.was}</span><span>Now</span><i><b className="lit" style={wide(m.to)} /></i><span>{m.now}</span></div>
        : m.now && <p>{m.was && <><span className="soft">{m.was}</span><Icon name="right" size={12} /></>}<span className="fig-now">{m.now}</span>{!m.was && !m.same && <span className="tag">New</span>}</p>}
      {m.lines.length > 0 && <ul className="soft">{m.lines.map((l, i) => <li key={i}>{agentSaid(l)}</li>)}</ul>}
      {m.why && <small className="soft">{agentSaid(m.why)}</small>}
    </li>
  );
}

export function Change({ d }: { d: ChangeFigure }) {
  const [pick, setPick] = useState<number | null>(null), [still, setStill] = useState(false), [all, setAll] = useState(false), [looks, setLooks] = useState(false);
  const folds = d.parts.length > FEW_PARTS + 1, many = d.looks.length > FEW_LOOKS + 1;
  const choose = (at: number) => { setPick(pick === at ? null : at); if (at >= FEW_PARTS) setAll(true); }, built = Boolean(d.built), names = useMemo(() => d.parts.map((p) => p.name), [d]);
  return (
    <>
      {d.headline && <strong className="title">{agentSaid(d.headline)}</strong>}
      {d.fits && <p className="green fig-verdict"><Icon name="ok" size={15} /><span>{agentSaid(d.fits)}</span></p>}
      {d.watch && <p className="amber fig-verdict"><Icon name="alert" size={15} /><span>{agentSaid(d.watch)}</span></p>}
      {d.words.length > 0 && <div className="fig-words"><h4>What is different<small className="soft">In the agent’s words</small></h4><ul>{d.words.map((w, i) => <li key={i}><strong>{agentSaid(w.title)}{w.unplanned && <small className="amber"> Not in the plan</small>}</strong>{w.before && <span className="soft">Before: {agentSaid(w.before)}</span>}{w.now && <span>{agentSaid(w.now)}</span>}</li>)}</ul></div>}
      {d.moved.length > 0 && <div className="fig-moved"><h4>What moved<small className="soft">Read from the code</small></h4><ul>{d.moved.map((m, i) => <MovedOf key={i} m={m} />)}</ul></div>}
      {!d.parts.length && <p className="soft">None of the parts of your app changed.</p>}
      {d.parts.length > 0 && <div className="fig-changes">
        <Floor parts={names} still={d.still} quiet={d.quiet} pick={pick} onPick={choose} words={`${d.n} of ${d.n + d.quiet} parts ${built ? 'changed' : 'change'}`} rest={d.quiet ? `The other ${d.quiet === 1 ? `one ${built ? 'stayed' : 'stays'} as it ${built ? 'was' : 'is'}` : `${d.quiet} ${built ? 'stayed' : 'stay'} as they ${built ? 'were' : 'are'}`}.` : `Every part of your app ${built ? 'changed' : 'changes'}.`} />
        <ul className="parts-of">{(folds && !all ? d.parts.slice(0, FEW_PARTS) : d.parts).map((p, i) => <PartOf key={p.name + i} p={p} on={pick === i} built={built} onPick={() => choose(i)} />)}
          {folds && <li><button className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer parts' : `Show ${d.parts.length - FEW_PARTS} more parts`}</button></li>}
          {d.n > d.parts.length && (all || !folds) && <li className="dim">And {d.n - d.parts.length} more parts</li>}
        </ul>
      </div>}
      {d.about.length > 0 && <p className="soft">{d.about.map((a) => `${agentSaid(a)}.`).join(' ')}</p>}
      {d.way.length > 0 && <div className="fig-way"><small className="soft">How it goes through your app</small><ol>{d.way.map((s, i) => <li key={i} className={s.changes ? 'lit' : ''}><strong>{s.name}</strong>{s.does && <small>{agentSaid(s.does)}</small>}</li>)}</ol></div>}
      {d.looks.length > 0 && <div className="looks-of"><h4>Worth checking</h4><ul>{(many && !looks ? d.looks.slice(0, FEW_LOOKS) : d.looks).map((l, i) => <li key={i}><span className="amber">{l.what}</span><span>{agentSaid(l.says)}</span></li>)}</ul>{many && <button className="more" aria-expanded={looks} onClick={() => setLooks(!looks)}>{looks ? 'Show fewer' : `Show ${d.looks.length - FEW_LOOKS} more`}</button>}</div>}
      {d.still.length > 0 && <div className="still-of"><button className="more" aria-expanded={still} onClick={() => setStill(!still)}>{still ? 'Hide the parts that stay' : 'Which parts stay as they are'}</button>{still && <Still names={d.still} n={d.quiet} />}</div>}
    </>
  );
}
function Still({ names, n }: { names: string[]; n: number }) {
  const [all, setAll] = useState(false), some = all ? names : names.slice(0, FEW_STILL), rest = n - some.length;
  return <p>{some.map((s, i) => <span key={i} className="tag">{s}</span>)}{rest > 0 && (all ? <span className="dim">and {rest} more</span> : <button className="more" onClick={() => setAll(true)}>and {rest} more</button>)}</p>;
}

function TroubleOf({ p, on, onPick }: { p: TroublePart; on: boolean; onPick: () => void }) {
  const [last, setLast] = useState(false), most = Math.max(...p.files.map((f) => f.changes + f.repairs), 1);
  return (
    <li className={on ? 'on' : ''}>
      <button className="part-name" aria-pressed={on} onClick={onPick}><strong>{p.name}</strong><span className="soft">of the last {p.of} changes</span></button>
      {p.files.length ? <ul className="often">{p.files.map((f, i) => <li key={i}><span>{agentSaid(f.title)}</span><i><b style={{ width: `${(f.changes / most) * 100}%` }} /></i><small className="soft">{f.changes === 1 ? '1 change' : `${f.changes} changes`}{f.repairs > 0 && <span className="amber">, {f.repairs === 1 ? '1 repair' : `${f.repairs} repairs`} right after</span>}</small></li>)}</ul> : <p className="soft">No single place stands out: the changes are spread over this part.</p>}
      {p.last.length > 0 && <><button className="more" aria-expanded={last} onClick={() => setLast(!last)}>{last ? 'Hide the last changes' : 'The last changes there'}</button>{last && <ul>{p.last.map((l, i) => <li key={i}><span className="dim">{l.at}</span><span>{agentSaid(l.says)}{l.repair && <small className="amber"> A repair</small>}</span></li>)}</ul>}</>}
    </li>
  );
}
export function Trouble({ d }: { d: TroubleFigure }) {
  const [pick, setPick] = useState<number | null>(null), choose = (at: number) => setPick(pick === at ? null : at), names = useMemo(() => d.parts.map((p) => p.name), [d]);
  return (
    <>
      <div className="fig-changes">
        <Floor hard parts={names} still={d.still} quiet={d.quiet} pick={pick} onPick={choose} words={d.parts.length === 1 ? 'One part keeps changing' : `${d.parts.length} parts keep changing`} rest={d.quiet ? `The other ${d.quiet === 1 ? 'one is' : `${d.quiet} are`} quiet.` : ''} />
        <ul className="parts-of">{d.parts.map((p, i) => <TroubleOf key={p.name + i} p={p} on={pick === i} onPick={() => choose(i)} />)}</ul>
      </div>
      {d.why.length > 0 && <div className="looks-of"><h4>Why this came up</h4><ul className="lines-of">{d.why.map((w, i) => <li key={i}>{agentSaid(w)}</li>)}</ul></div>}
    </>
  );
}
