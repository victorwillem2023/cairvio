import type { Advised, Outline } from '../shared/types';
import './suggested.css';

const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** One box with a name in the middle. */
const Box = ({ x, y, w, h = 30, name, as }: { x: number; y: number; w: number; h?: number; name: string; as: string }) => (
  <g className={as}><title>{name}</title><rect x={x} y={y} width={w} height={h} rx="8" /><text x={x + w / 2} y={y + h / 2 + 4} textAnchor="middle">{short(name, Math.floor(w / 7))}</text></g>
);
/** An app as a frame, with its name on top. */
const App = ({ x, y, w, h, name, as = 'app' }: { x: number; y: number; w: number; h: number; name: string; as?: string }) => (
  <g className={as}><title>{name}</title><rect x={x} y={y} width={w} height={h} rx="11" /><text x={x + 11} y={y + 18}>{short(name, Math.floor((w - 16) / 6.6))}</text></g>
);

/** Where the part is now, and where it could be. */
function Apart({ name, other, door, alone }: { name: string; other?: string; door?: true; alone: boolean }) {
  const says = door ? `Now your app reaches ${name} in many ways. Later it goes through one front door.` : other ? `Now your app and ${other} each hold ${name}. Later both use one.` : `Now ${name} is inside your app. Later it could stand beside it, and somebody else could use it too.`;
  return (
    <svg className="apart" viewBox="0 0 470 176" role="img" aria-label={says}>
      <text className="when" x="0" y="11">Now</text><text className="when" x="252" y="11">Later</text>
      <path className="on" d="M219 98h14m-5 -5l5 5l-5 5" />
      {door ? (
        <>
          <App x={0} y={22} w={206} h={150} name="Your app" />
          {[46, 82, 118, 154].map((x, i) => <path key={x} className="line bad" d={`M${x + 4} 66C${x + 4} 96 ${40 + i * 42} 96 ${40 + i * 42} 124`} />)}
          {[46, 82, 118, 154].map((x) => <circle key={x} className="dot" cx={x + 4} cy="62" r="5" />)}
          <Box x={16} y={124} w={174} name={name} as="own" />
          <App x={252} y={22} w={206} h={150} name="Your app" />
          {[46, 82, 118, 154].map((x) => <path key={x} className="line" d={`M${x + 256} 66C${x + 256} 90 355 82 355 104`} />)}
          {[46, 82, 118, 154].map((x) => <circle key={x} className="dot" cx={x + 256} cy="62" r="5" />)}
          <rect className="door" x="345" y="102" width="20" height="14" rx="4" /><path className="line go" d="M355 116v8" />
          <Box x={268} y={124} w={174} name={name} as="own" />
        </>
      ) : (
        <>
          <App x={0} y={22} w={206} h={other ? 70 : 150} name="Your app" />
          <Box x={16} y={other ? 50 : 82} w={174} name={name} as="own" />
          {other && <><App x={0} y={102} w={206} h={70} name={other} /><Box x={16} y={130} w={174} name={name} as="own again" /></>}
          <Box x={268} y={30} w={174} h={36} name={name} as="own" />
          <path className="line go" d="M302 122C302 92 336 96 336 68" /><path className={`line ${alone ? 'maybe' : 'go'}`} d="M408 122C408 92 374 96 374 68" />
          <App x={252} y={122} w={100} h={50} name="Your app" /><App x={358} y={122} w={100} h={50} name={other ?? 'Who else?'} as={alone ? 'app maybe' : 'app'} />
        </>
      )}
    </svg>
  );
}

/** One piece as its own style says it: its colours, its corners and its edge. */
const Drawn = ({ kind, on, draw }: Outline) => (
  <li>
    <div className="stand"><i className={`piece is-${kind}`} style={{ ...(draw.back ? { background: draw.back } : {}), ...(draw.ink ? { color: draw.ink } : {}), ...(draw.round ? { borderRadius: draw.round } : {}), ...(draw.line ? { borderColor: draw.line } : {}) }}><b /><b /><b /></i></div>
    <small title={on}>{on}</small>
  </li>
);

const Held = ({ name, all, fill, most }: { name: string; all: number; fill: number; most?: boolean }) => (
  <figure className={most ? 'most' : ''}>
    <div>{Array.from({ length: Math.min(all, 48) }, (_, i) => <i key={i} className={i < all - fill ? '' : 'fill'} style={{ animationDelay: `${i * 14}ms` }} />)}</div>
    <figcaption><b>{all}</b> {name}</figcaption>
  </figure>
);

export function Picture({ a }: { a: Advised }) {
  if (a.apart) return <div className="suggested"><Apart {...a.apart} alone={a.do === 'product'} />{!a.apart.door && <p className="soft">What it costs later: each change to it is a small release, and each app takes it with one line.</p>}</div>;
  if (a.looks) return <ul className="suggested pieces-of" aria-label="The pieces beside each other">{a.looks.map((l, i) => <Drawn key={i} {...l} />)}</ul>;
  if (a.full) return <div className="suggested held"><Held name="on this screen" all={a.full.all} fill={a.full.fill} most /><Held name="on most others" all={a.full.usual} fill={a.full.usualFill} /></div>;
  return null;
}

/** What the two buttons of a suggestion say; the second one goes to the Studio or asks the other question. */
export function wordsOf(a: Advised): { go: string; also?: string; draws?: true } | null {
  const plan = a.apart?.door ? 'Plan the front door' : 'Plan the split';
  if (a.do === 'split') return { go: plan, also: 'Could it be a product?' };
  if (a.do === 'product') return { go: 'Find out who wants it', also: `${plan} anyway` };
  if (a.do === 'screens') return { go: a.kind === 'full' ? 'Make it calmer' : 'Make them one', also: 'Show me three ways', draws: true };
  return null;
}
