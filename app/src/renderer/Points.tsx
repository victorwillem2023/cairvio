import type { Item, Point } from '../shared/types';
import { labels } from '../engine/intent';
import { Icon } from './Icon';

const NOTHING = { asked: 'Nothing about this', does: 'Not there' } as const;

/** What was asked and what the code does, side by side. */
export function Sides({ point, left }: { point: Point; left: string }) {
  const side = (name: string, text: string, none: string, right: boolean) => (
    <div className={right ? 'side right' : 'side'}><small>{name}{right && <Icon name="ok" size={13} />}</small><p className={text ? '' : 'dim'}>{text || none}</p></div>
  );
  return (
    <div className="sides">
      {side(left, point.asked, NOTHING.asked, point.right === 'asked')}
      {side('The code does', point.does, NOTHING.does, point.right === 'code')}
    </div>
  );
}

/** The ones that differ stand open; what is the same waits behind one line. */
export function PointList({ points, left, onRight }: { points: Point[]; left: string; onRight?: (at: number, right: 'asked' | 'code') => void }) {
  const same = points.filter((p) => p.state === 'same');
  return (
    <>
      {points.map((p, i) => p.state !== 'same' && (
        <div className="pair" key={i}>
          <Sides point={p} left={left} />
          {onRight && <div className="choices">{labels(p).map((l, n) => { const right = n ? 'code' : 'asked'; return <button key={l} className="button small" aria-pressed={p.right === right} onClick={() => onRight(i, right)}>{l}</button>; })}</div>}
          {!onRight && p.right && <p className="path">You chose: {labels(p)[p.right === 'asked' ? 0 : 1].toLowerCase()}</p>}
        </div>
      ))}
      {same.length > 0 && (
        <details className="same"><summary><span className="green"><Icon name="ok" size={14} /></span>{same.length} {same.length === 1 ? 'thing matches' : 'things match'}<Icon name="down" size={14} /></summary>
          <ul>{same.map((p) => <li key={p.asked}>{p.does}</li>)}</ul>
        </details>
      )}
    </>
  );
}

/** `asking`: the open ones stand in the question above the chat already. */
export function IntentCard({ state, points, asking }: Pick<Extract<Item, { kind: 'intent' }>, 'state' | 'points'> & { asking: boolean }) {
  const off = points.filter((p) => p.state !== 'same');
  const left = off.filter((p) => !p.right).length;
  return (
    <li className={`report ${state === 'read' && left ? 'open' : state === 'read' && points.length ? 'approved' : ''}`}>
      <div className="head">
        <span className="name">Asked and built</span>
        {state === 'reading' && <span className="mark soft"><span className="spin" />Reading the code</span>}
        {state === 'failed' && <span className="mark dim">Couldn’t read it this time</span>}
        {state === 'read' && (left ? <span className="amber mark"><Icon name="alert" size={14} />{left} to decide</span> : points.length > 0 && <span className="green mark"><Icon name="ok" size={14} />{off.length ? 'You decided' : 'The same'}</span>)}
      </div>
      {state === 'reading' && <p className="path pad">Someone new reads the code without knowing what you asked, then lays the two side by side.</p>}
      {state === 'read' && (points.length ? <PointList points={asking ? points.filter((p) => p.state === 'same' || p.right) : points} left="You asked" /> : <p className="path pad">There was nothing in it you would notice in the app.</p>)}
    </li>
  );
}
