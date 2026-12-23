import { useMemo, useState } from 'react';
import type { Actor, Idea } from '../shared/types';
import { LOOK } from './Flow';
import { Icon } from './Icon';

const TALL = 46, DOWN = 66, ROOM = 1100;
const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

interface Node { key: string; kind: Actor; name: string; ideas: string[]; /** How far along it stands: the furthest of its places. */ step: number; x: number; y: number }

/** Every idea laid over the others: a part that serves more ideas stands there once, so you see what the app leans on. */
function layout(ideas: Idea[]) {
  const nodes = new Map<string, Node>();
  const lines: { idea: string; from: string; to: string }[] = [];
  for (const i of ideas) {
    // what comes out carries the name of its idea, so no two of them fall together
    const keys = i.steps.map((s) => (s.kind === 'result' ? `result ${i.name}` : `${s.kind === 'you' ? 'you' : s.who.toLowerCase()}`));
    i.steps.forEach((s, n) => {
      const node = nodes.get(keys[n]!) ?? { key: keys[n]!, kind: s.kind, name: s.kind === 'result' ? i.name : s.who, ideas: [], step: 0, x: 0, y: 0 };
      node.step = s.kind === 'result' ? Infinity : Math.max(node.step, n);
      if (!node.ideas.includes(i.name)) node.ideas.push(i.name);
      nodes.set(node.key, node);
      if (n && keys[n - 1] !== keys[n]) lines.push({ idea: i.name, from: keys[n - 1]!, to: keys[n]! });
    });
  }
  const at = (n: Node) => n.ideas.reduce((sum, name) => sum + ideas.findIndex((i) => i.name === name), 0) / n.ideas.length;
  const columns = [...new Set([...nodes.values()].map((n) => n.step))].sort((a, b) => a - b).map((step) => [...nodes.values()].filter((n) => n.step === step).sort((a, b) => at(a) - at(b)));
  const most = Math.max(...columns.map((c) => c.length));
  const high = Math.max(most * DOWN, 300);
  const wide = Math.min(216, (ROOM - 46 * (columns.length - 1)) / columns.length);
  columns.forEach((c, i) => {
    // a short column is spread over the height, so its lines stay apart
    const each = Math.min(high / c.length, DOWN * 1.7);
    c.forEach((n, j) => { n.x = columns.length > 1 ? (i * (ROOM - wide)) / (columns.length - 1) : 0; n.y = (high - each * c.length) / 2 + each * j + (each - TALL) / 2; });
  });
  return { nodes, lines, wide, high };
}

/** The whole app in one picture: what stands between a person and what they get. */
export function Atlas({ ideas, onOpen }: { ideas: Idea[]; onOpen: (idea: string) => void }) {
  const { nodes, lines, wide, high } = useMemo(() => layout(ideas), [ideas]);
  const fits = Math.floor((wide - 50) / 6.8);
  const [over, setOver] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const node = nodes.get(over ?? picked ?? '');
  const lit = (idea: string) => node?.ideas.includes(idea) === true;
  const press = (n: Node) => { if (n.kind === 'result') onOpen(n.name); else setPicked(picked === n.key ? null : n.key); };
  return (
    <>
      <div className="atlas"><svg viewBox={`-3 0 ${ROOM + 6} ${high}`} role="group" aria-label="All ideas together">
        <g className="lines">{[...lines].sort((a, b) => Number(lit(a.idea)) - Number(lit(b.idea))).map((l) => {
          const a = nodes.get(l.from)!, b = nodes.get(l.to)!;
          const [ay, by] = [a.y + TALL / 2, b.y + TALL / 2];
          const [x1, x2] = a.x < b.x ? [a.x + wide, b.x] : a.x > b.x ? [a.x, b.x + wide] : [a.x + wide, b.x + wide];
          const d = a.x === b.x ? `M${x1} ${ay}C${x1 + 42} ${ay} ${x1 + 42} ${by} ${x2} ${by}` : `M${x1} ${ay}C${(x1 + x2) / 2} ${ay} ${(x1 + x2) / 2} ${by} ${x2} ${by}`;
          return <path key={`${l.idea}\n${l.from}\n${l.to}`} className={!node ? '' : lit(l.idea) ? 'lit' : 'off'} d={d} />;
        })}</g>
        {[...nodes.values()].map((n) => (
          <g
            key={n.key} className={`node is-${n.kind}${!node ? '' : n.ideas.some(lit) ? ' lit' : ' off'}`} role="button" tabIndex={0} aria-label={n.name} aria-pressed={n.kind === 'result' ? undefined : picked === n.key}
            onClick={() => press(n)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(n); } }} onMouseEnter={() => setOver(n.key)} onMouseLeave={() => setOver(null)} onFocus={() => setOver(n.key)} onBlur={() => setOver(null)}
          >
            <rect x={n.x} y={n.y} width={wide} height={TALL} rx={n.kind === 'you' || n.kind === 'result' ? TALL / 2 : 11} />
            <g transform={`translate(${n.x + 14} ${n.y + TALL / 2 - 9})`}><Icon name={LOOK[n.kind]} size={18} /></g>
            <text x={n.x + 42} y={n.y + TALL / 2 + 4.5}>{short(n.name, fits)}{n.name.length > fits && <title>{n.name}</title>}</text>
          </g>
        ))}
      </svg></div>
      <p className="uses-of" aria-live="polite">{!node ? 'Point at a part to see what leans on it.' : node.kind === 'result' ? <strong>{ideas.find((i) => i.name === node.name)?.idea}</strong>
        : <><strong>{node.name}</strong>{node.ideas.map((i) => <button key={i} className="button" onClick={() => onOpen(i)}>{i}</button>)}</>}</p>
    </>
  );
}
