import { useMemo, useState } from 'react';
import type { Idea } from '../shared/types';
import { layout, ROOM, TALL, twoLines, type Node } from './atlas-layout';
import { LOOK } from './Flow';
import { Icon } from './Icon';

/** The whole app in one picture: what stands between a person and what they get. A line is there only when the code bears it out. */
export function Atlas({ ideas, picked, onPick, onOpen }: { ideas: Idea[]; picked: string | null; onPick: (key: string | null) => void; /** `step`: come in there instead of at the start. */ onOpen: (idea: string, step?: number) => void }) {
  const { nodes, lines, gone, unread, wide, high } = useMemo(() => layout(ideas), [ideas]);
  const fits = Math.floor((wide - 54) / 7.1);
  const [over, setOver] = useState<string | null>(null);
  const node = nodes.get(over ?? picked ?? '');
  const lit = (idea: string) => node?.ideas.some((i) => i.name === idea) === true;
  const press = (n: Node) => pressed(n, picked, onPick, onOpen);
  return (
    <>
      <div className="atlas"><svg viewBox={`-3 0 ${ROOM + 6} ${high}`} role="group" aria-label="The map of your app">
        <g className="lines">{[...lines].sort((a, b) => Number(lit(a.idea)) - Number(lit(b.idea))).map((l) => {
          const a = nodes.get(l.from)!, b = nodes.get(l.to)!;
          const [ay, by] = [a.y + TALL / 2, b.y + TALL / 2];
          const [x1, x2] = a.x < b.x ? [a.x + wide, b.x] : a.x > b.x ? [a.x, b.x + wide] : [a.x + wide, b.x + wide];
          const d = a.x === b.x ? `M${x1} ${ay}C${x1 + 42} ${ay} ${x1 + 42} ${by} ${x2} ${by}` : `M${x1} ${ay}C${(x1 + x2) / 2} ${ay} ${(x1 + x2) / 2} ${by} ${x2} ${by}`;
          return <path key={`${l.idea}\n${l.from}\n${l.to}`} className={!node ? '' : lit(l.idea) ? 'lit' : 'off'} d={d} />;
        })}</g>
        {[...nodes.values()].map((n) => {
          const name = twoLines(n.name, fits);
          return (
            <g
              key={n.key} data-zoom={n.key} className={`node is-${n.kind}${!node ? '' : n.ideas.some((i) => lit(i.name)) ? ' lit' : ' off'}`} role="button" tabIndex={0} aria-label={n.name} aria-pressed={n.ideas.length > 1 ? picked === n.key : undefined}
              onClick={() => press(n)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(n); } }} onMouseEnter={() => setOver(n.key)} onMouseLeave={() => setOver(null)} onFocus={() => setOver(n.key)} onBlur={() => setOver(null)}
            >
              {name.join(' ') !== n.name && <title>{n.name}</title>}
              <rect x={n.x} y={n.y} width={wide} height={TALL} rx={n.kind === 'you' || n.kind === 'result' ? TALL / 2 : 11} />
              <g transform={`translate(${n.x + 15} ${n.y + TALL / 2 - 9})`}><Icon name={LOOK[n.kind]} size={18} /></g>
              <text y={n.y + TALL / 2 + (name.length > 1 ? -3.5 : 4.5)}>{name.map((l, i) => <tspan key={i} x={n.x + 43} dy={i ? 16 : 0}>{l}</tspan>)}</text>
            </g>
          );
        })}
      </svg></div>
      <p className="uses-of" aria-live="polite">{!node ? 'Press something to come closer.' : node.kind === 'result' ? <strong>{ideas.find((i) => i.name === node.name)?.idea}</strong>
        : <><strong>{node.name}</strong>{node.ideas.map((i) => <button key={i.name} className="button" onClick={() => onOpen(i.name, i.step)}>{i.name}</button>)}</>}</p>
      {gone > 0 && <p className="soft unfound">{gone === 1 ? 'One line isn’t drawn, because Cairvio didn’t find it in the code.' : `${gone} lines aren’t drawn, because Cairvio didn’t find them in the code.`}</p>}
      {unread > 0 && <p className="soft unfound">{unread === 1 ? 'One line isn’t drawn, because Cairvio couldn’t check it.' : `${unread} lines aren’t drawn, because Cairvio couldn’t check them.`}</p>}
    </>
  );
}

/** What one idea uses opens that idea. What more of them use shows which, and the person picks. */
function pressed(n: Node, picked: string | null, onPick: (key: string | null) => void, onOpen: (idea: string, step?: number) => void) {
  const [only, more] = n.ideas;
  if (only && !more) onOpen(only.name, n.kind === 'result' ? undefined : only.step); else onPick(picked === n.key ? null : n.key);
}
/** The same for what the wheel comes closer to: there a second time never lets go of it. */
export function comeCloser(ideas: Idea[], key: string, onPick: (key: string | null) => void, onOpen: (idea: string, step?: number) => void) {
  const n = layout(ideas).nodes.get(key);
  if (n) pressed(n, null, onPick, onOpen);
}
