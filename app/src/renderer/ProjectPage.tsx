import { useEffect, useState, type ReactNode } from 'react';
import type { Made, MadeBy, Project, Start } from '../shared/types';
import { worthALook } from '../shared/drift';
import { bigParts, SmallPlan } from './Architecture';
import { Thumb } from './Collection';
import { Icon, type IconName } from './Icon';
import { MENUS, type Where } from './Sidebar';
import { Sheet } from './Studio';
import { versionsIn } from './versions';

const { cairvio } = window;
/** The pages behind the tiles. */
export const BEHIND = ['architecture', 'docs', 'collection', 'goes'] as const satisfies Where[];
type Behind = (typeof BEHIND)[number];
/** What a tile shows. Undefined while it is read, null when there is nothing behind it. */
type Shown = { face: ReactNode; says?: string } | null | undefined;
/** So many pages still show as squares; the line below always counts them all. */
const SQUARES = 72;

/** The project at a glance: a picture of each page, and the page behind it one press away. */
export function ProjectPage({ project, start, places, onPlace }: { project: Project; start?: Start | undefined; /** The pages that have something in them by now. */ places: Where[]; onPlace: (to: Where) => void }) {
  const [tiles, setTiles] = useState<Partial<Record<Behind, Shown>>>({});
  useEffect(() => {
    let here = true;
    const icon = (name: IconName) => ({ face: <Icon name={name} size={26} /> });
    const read: Record<Behind, () => Promise<Shown>> = {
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
        const [made, drawings] = await Promise.all([cairvio.made.list(project.path), cairvio.studio.list(project.path)]);
        const last = made.flatMap((by) => versionsIn(by.things).map((g) => ({ by, thing: g.at(-1)! })));
        const drawn = drawings.flatMap((d) => { const v = d.rounds.findLast((r) => r.versions.length)?.versions[0]; return v ? [{ d, v }] : []; });
        const faces = [...last.filter((x) => x.thing.kind === 'picture').map(picture), ...drawn.map(({ d, v }) => <span key={d.id}><Sheet d={d} v={v} /></span>)].slice(0, 3);
        return faces.length ? { face: <span className="last">{faces}</span> } : last.length ? icon('collection') : null;
      },
      goes: async () => {
        if (!project.cairvio) return null;
        const bars = (await cairvio.settings.ask(project.path, 'weeks')).blocks.find((b) => b.kind === 'bars');
        if (bars?.kind !== 'bars' || !bars.rows.length) return icon('goes');
        const most = Math.max(...bars.rows.map((r) => r.value), 1);
        return { face: <span className="weeks">{bars.rows.map((r) => <i key={r.label} title={`${r.label}: ${r.says}`} style={{ height: `${Math.max((r.value / most) * 100, 3)}%` }} />)}</span>, says: bars.title };
      },
    };
    const names = { architecture: 'shape', docs: 'docs', collection: 'collection', goes: 'goes' } as const;
    // a page that can't be read says why itself, so its tile stays
    for (const p of BEHIND) if (places.includes(p)) read[p]().catch(() => icon(names[p])).then((shown) => { if (here) setTiles((t) => ({ ...t, [p]: shown })); });
    return () => { here = false; };
    // what is behind them is read once for each visit
  }, [project.path]);
  const seen = BEHIND.filter((p) => places.includes(p) && tiles[p] !== null);
  return (
    <main className="main">
      <header className="top"><h1>Project</h1></header>
      <div className="scroll"><div className="column wide">
        {seen.length ? (
          <ul className="glance">{seen.map((p) => (
            <li key={p}><button className="tile" onClick={() => onPlace(p)}>
              <span className={`face ${p}`} aria-hidden="true">{tiles[p]?.face ?? <span className="spin" />}</span>
              <span className="name">{MENUS.find(([to]) => to === p)![2]}{tiles[p]?.says && <small>{tiles[p].says}</small>}</span>
            </button></li>
          ))}</ul>
        ) : <p className="soft">This page fills as the work goes on.</p>}
      </div></div>
    </main>
  );
}
const picture = ({ by, thing }: { by: MadeBy; thing: Made }) => <Thumb key={thing.id} by={by} thing={thing} />;
