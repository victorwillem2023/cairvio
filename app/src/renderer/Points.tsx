import type { Point } from '../shared/types';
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
