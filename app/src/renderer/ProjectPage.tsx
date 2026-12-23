import { useEffect, useState, type ReactNode } from 'react';
import type { Made, MadeBy, Project, Source, Start } from '../shared/types';
import { worthALook } from '../shared/drift';
import { bigParts, SmallPlan } from './Architecture';
import { Thumb } from './Collection';
import { Flow } from './Flow';
import { Icon, type IconName } from './Icon';
import { MENUS, type Where } from './Sidebar';
import { Sheet } from './Studio';
import { versionsIn } from './versions';

const { cairvio } = window;
/** The pages behind the tiles. */
export const BEHIND = ['ideas', 'architecture', 'docs', 'collection', 'goes', 'allow', 'scripts'] as const satisfies Where[];
type Behind = (typeof BEHIND)[number];
/** What a tile shows. Undefined while it is read, null when there is nothing behind it. */
type Shown = { face: ReactNode; says?: string } | null | undefined;
/** So many pages still show as squares; the line below always counts them all. */
const SQUARES = 72;
/** So many steps of an idea fit in a tile. */
const STEPS = 5;

/** The project at a glance: a picture of each page, and the page behind it one press away. */
export function ProjectPage({ project, start, places, onPlace }: { project: Project; start?: Start | undefined; /** The pages that have something in them by now. */ places: Where[]; onPlace: (to: Where) => void }) {
  const [tiles, setTiles] = useState<Partial<Record<Behind, Shown>>>({});
  useEffect(() => {
    let here = true;
    const icon = (name: IconName) => ({ face: <Icon name={name} size={26} /> });
    const read: Record<Behind, () => Promise<Shown>> = {
      ideas: async () => {
        const { ideas } = await cairvio.ideas.list(project.path);
        const old = ideas.filter((i) => i.old).length;
        return ideas[0] ? { face: <Flow steps={ideas[0].steps.slice(0, STEPS)} />, says: old ? `The code moved on for ${old} of ${ideas.length}` : `${ideas.length} ${ideas.length === 1 ? 'idea' : 'ideas'}` } : icon('light');
      },
      architecture: async () => {
        const level = bigParts(await cairvio.whole(project.path));
        return level.parts.length > 1 ? { face: <SmallPlan level={level} />, says: `${level.parts.length} parts` } : level.parts.length || start ? icon('shape') : null;
      },
      docs: async () => {
        const all = await cairvio.docs.list(project.path);
        const old = all.filter(worthALook).length;
        return all.length ? { face: <span className={`squares ${all.length > 24 ? '' : 'few'}`}>{all.slice(0, SQUARES).map((d) => <i key={d.path} className={worthALook(d) ? 'old' : ''} />)}</span>, says: old ? `The code moved on for ${old} of ${all.length}` : `${all.length} ${all.length === 1 ? 'page' : 'pages'}` } : null;
      },
      collection: async () => {
        const [made, drawings, tried] = await Promise.all([cairvio.made.list(project.path), cairvio.studio.list(project.path), cairvio.spikes.list(project.path)]);
        const last = made.flatMap((by) => versionsIn(by.things).map((g) => ({ by, thing: g.at(-1)! })));
        const drawn = drawings.flatMap((d) => { const v = d.rounds.findLast((r) => r.versions.length)?.versions[0]; return v ? [{ d, v }] : []; });
        const faces = [...last.filter((x) => x.thing.kind === 'picture').map(picture), ...drawn.map(({ d, v }) => <span key={d.id}><Sheet d={d} v={v} /></span>)].slice(0, 3);
        return faces.length ? { face: <span className="last">{faces}</span> } : last.length || tried.length ? icon('collection') : null;
      },
      goes: async () => {
        if (!project.cairvio) return null;
        const bars = (await cairvio.settings.ask(project.path, 'weeks')).blocks.find((b) => b.kind === 'bars');
        if (bars?.kind !== 'bars' || !bars.rows.length) return icon('goes');
        const most = Math.max(...bars.rows.map((r) => r.value), 1);
        return { face: <span className="weeks">{bars.rows.map((r) => <i key={r.label} title={`${r.label}: ${r.says}`} style={{ height: `${Math.max((r.value / most) * 100, 3)}%` }} />)}</span>, says: bars.title };
      },
      allow: async () => {
        if (!project.cairvio) return null;
        const { on, sources, loose } = await cairvio.allow.get(project.path);
        const look = sources.filter((s) => s.tone !== 'good').length + loose.length;
        return on && sources.length ? { face: <Reach tones={sources.map((s) => s.tone)} />, says: look ? `${look} to look at` : `${sources.length} from outside` } : icon('lock');
      },
      scripts: async () => {
        const all = await cairvio.scripts.list(project.path);
        return all.length ? { face: <span className="pills">{all.slice(0, 6).map((s) => <i key={s.id}><Icon name="run" size={13} />{s.name}</i>)}</span>, says: `${all.length} ${all.length === 1 ? 'script' : 'scripts'}` } : null;
      },
    };
    const names = { ideas: 'light', allow: 'lock', architecture: 'shape', docs: 'docs', collection: 'collection', goes: 'goes', scripts: 'run' } as const;
    // a page that can't be read says why itself, so its tile stays
    for (const p of BEHIND) if (places.includes(p)) read[p]().catch(() => icon(names[p])).then((shown) => { if (here) setTiles((t) => ({ ...t, [p]: shown })); });
    return () => { here = false; };
    // what is behind them is read once for each visit
  }, [project.path]);
  const seen = BEHIND.filter((p) => places.includes(p) && tiles[p] !== null);
  return (
    <main className="main">
      <header className="top"><h1>Project</h1>{start?.done && <button className="button quiet" onClick={() => onPlace('start')}>How it began</button>}</header>
      <div className="scroll"><div className="column wide">
        {seen.length ? (
          <ul className="glance">{seen.map((p) => (
            <li key={p}><button className="tile" onClick={() => onPlace(p)}>
              <span className="face" aria-hidden="true">{tiles[p]?.face ?? <span className="spin" />}</span>
              <span className="name">{MENUS.find(([to]) => to === p)![2]}{tiles[p]?.says && <small>{tiles[p].says}</small>}</span>
            </button></li>
          ))}</ul>
        ) : <p className="soft">This page fills as the work goes on.</p>}
      </div></div>
    </main>
  );
}
/** The app in the middle of what it uses from outside. */
function Reach({ tones }: { tones: Source['tone'][] }) {
  const spots = tones.slice(0, 12).map((tone, i, l) => { const a = (i / l.length) * 2 * Math.PI - Math.PI / 6; return { tone, x: 150 + Math.cos(a) * 118, y: 80 + Math.sin(a) * 62 }; });
  return (
    <svg className="reach" viewBox="0 0 300 160">
      {spots.map((s, i) => <path key={i} d={`M150 80L${s.x} ${s.y}`} />)}
      {spots.map((s, i) => <circle key={i} className={s.tone} cx={s.x} cy={s.y} r="11" />)}
      <rect x="122" y="60" width="56" height="40" rx="10" />
    </svg>
  );
}
const picture = ({ by, thing }: { by: MadeBy; thing: Made }) => <Thumb key={thing.id} by={by} thing={thing} />;
