import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react';
import type { Drawing, Look, Made, MadeBy, Project } from '../shared/types';
import { Icon, type IconName } from './Icon';
import { Markdown } from './Markdown';
import { Likes } from './Likes';
import { Parts } from './Parts';
import { IdeasShelf } from './Spike';
import { Sheet } from './Studio';
import { useFinds } from './Worth';
import { versionsIn } from './versions';

const { cairvio } = window;
type Kind = Made['kind'] | 'look' | 'drawing';
const KINDS: [Kind, string, IconName][] = [['look', 'Taste', 'light'], ['drawing', 'Screens', 'studio'], ['picture', 'Pictures', 'app'], ['plan', 'Plans', 'read'], ['page', 'Docs', 'docs'], ['link', 'Pages on claude.ai', 'web']];
type Open = { by: MadeBy; things: Made[]; at: number };
const keyIn = (o: Open) => `${o.by.session} ${o.things[o.at]!.id}`;
const day = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long' });
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const count = (n: number) => (n > 1 ? <small>{n} versions</small> : null);

/** Everything the sessions of a project made, in one place, with the versions of one thing behind each other. */
export function Collection({ project, onSession, onPage, onDrawing, onArchitecture, onIdeas, onBack }: { project: Project; onSession: (id: string) => void; onPage: (path: string) => void; onDrawing: (id: string) => void; onArchitecture: () => void; onIdeas: () => void; onBack: () => void }) {
  const [all, setAll] = useState<MadeBy[] | null>(null);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [looks, setLooks] = useState<Look[]>([]);
  const [kind, setKind] = useState<Kind | null>(null);
  const [open, setOpen] = useState<Open | 'looks' | null>(null);
  const [shared, setShared] = useState(false);
  /** The picture they just put on top of the page of the project. */
  const [cover, setCover] = useState('');
  const [found, setFound] = useFinds();
  const fresh = found?.finds.filter((f) => !f.into).length ?? 0;
  useEffect(() => {
    let here = true;
    void cairvio.made.list(project.path).then((l) => { if (here) setAll(l); });
    void cairvio.studio.list(project.path).then((l) => { if (here) setDrawings(l.filter((d) => d.rounds.some((r) => r.versions.length))); });
    cairvio.made.looks(project.path).then((l) => { if (here) setLooks(l); }, () => {});
    return () => { here = false; };
  }, [project.path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  const shelves = (all ?? []).map((by) => ({ by, groups: versionsIn(by.things) }));
  const many: Partial<Record<Kind, number>> = { look: looks.length ? 1 : 0, drawing: drawings.length };
  for (const g of shelves.flatMap((s) => s.groups)) many[g[0]!.kind] = (many[g[0]!.kind] ?? 0) + 1;
  const kinds = KINDS.filter(([k]) => many[k]);
  const press = (by: MadeBy, things: Made[]) => {
    const last = things.at(-1)!;
    if (last.kind === 'page') onPage(last.path!);
    else if (last.kind === 'link') window.open(last.url);
    else setOpen({ by, things, at: things.length - 1 });
  };
  const now = looks.at(-1);
  /** Everything beside each other, the newest first, each as high as it is. */
  const wall = [
    ...shelves.flatMap(({ by, groups }) => groups.map((g) => ({ key: g.at(-1)!.id + by.session, at: by.at, tile: <Tile by={by} things={g} onPress={press} from /> })).reverse()),
    ...drawings.map((d) => ({ key: d.id, at: d.at, tile: <button className="tile" onClick={() => onDrawing(d.id)}><span className="face"><Sheet near d={d} v={d.rounds.findLast((r) => r.versions.length)!.versions[0]!} /></span><span className="name">{d.name}<small>From the Studio</small></span></button> })),
  ].sort((a, b) => b.at - a.at);
  return (
    <main className="main">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Collection</h1><div className="switch whose" role="group" aria-label="Of"><button aria-pressed={!shared} onClick={() => setShared(false)}>This project</button><button aria-pressed={shared} onClick={() => setShared(true)}>All my apps{fresh > 0 && <span className="count" title={`${fresh} found to use again`}>{fresh}</span>}</button></div></header>
      <div className="scroll"><div className="column wide">
        {shared ? <><div className="learned"><Likes /></div><Parts project={project} onSession={onSession} found={found} onFound={setFound} /></> : <>
        {!all && <p className="thinking soft"><span className="spin" />Looking for what was made</p>}
        {all && !kinds.length && <p className="soft">Pictures, plans you approved, drawings and pages show up here as the work goes on.</p>}
        {kinds.length > 1 && (
          <div className="kinds" role="group" aria-label="Show">
            <button className="button quiet" aria-pressed={!kind} onClick={() => setKind(null)}>Everything</button>
            {kinds.map(([k, label]) => <button key={k} className="button quiet" aria-pressed={kind === k} onClick={() => setKind(k)}>{label} <span className="dim">{many[k]}</span></button>)}
          </div>
        )}
        {!kind && wall.length > 0 && <ul className="wall">{wall.map((w) => <li key={w.key}>{w.tile}</li>)}</ul>}
        {now && (!kind || kind === 'look') && (
          <section className="shelf made">
            <h2>Your app</h2>
            <ul>
              <li><button className="tile" onClick={() => setOpen('looks')}><span className="face"><Swatches look={now} /></span><span className="name">Your taste{count(looks.length)}</span></button></li>
              {!kind && <li><button className="tile" onClick={onArchitecture}><span className="face"><Icon name="shape" size={26} /></span><span className="name">How it fits together<small>From the first day to now</small></span></button></li>}
            </ul>
          </section>
        )}
        {!kind && <IdeasShelf project={project.path} onAll={onIdeas} onSession={onSession} onPage={onPage} />}
        {drawings.length > 0 && kind === 'drawing' && (
          <section className="shelf made drawings">
            <h2>From the Studio</h2>
            <ul>{drawings.map((d) => {
              const round = d.rounds.findLast((r) => r.versions.length)!;
              return <li key={d.id}><button className="tile" onClick={() => onDrawing(d.id)}><span className="face"><Sheet near d={d} v={round.versions[0]!} /></span><span className="name">{d.name}{count(d.rounds.reduce((n, r) => n + r.versions.length, 0))}</span></button></li>;
            })}</ul>
          </section>
        )}
        {kind && shelves.map(({ by, groups }) => ({ by, groups: groups.filter((g) => g[0]!.kind === kind) })).filter((s) => s.groups.length).map(({ by, groups }) => (
          <section className="shelf made" key={by.session}>
            <h2><button className="link" onClick={() => onSession(by.session)}>{by.title}</button><span className="dim">{day(by.at)}</span></h2>
            <ul>{groups.map((g) => <li key={g.at(-1)!.id}><Tile by={by} things={g} onPress={press} /></li>)}</ul>
          </section>
        ))}
        </>}
      </div></div>
      {open === 'looks' ? (
        <Large name="Your taste" onClose={() => setOpen(null)}>
          <ol className="looks">{looks.map((l, i) => (
            <li key={l.commit}>
              <h2>{i === looks.length - 1 ? 'Now' : i || looks.length > 7 ? `Version ${i + 1}` : 'The start'}<span className="dim">{day(l.at)}</span></h2>
              <Swatches look={l} />
              <p>{l.name}</p>
              {l.changed.length > 0 && <p className="soft">New colours for {l.changed.slice(0, 5).map((c) => c.replaceAll('-', ' ')).join(', ')}{l.changed.length > 5 ? ` and ${l.changed.length - 5} more` : ''}</p>}
              {l.taught.map((t) => <p key={t} className="learnt"><Icon name="light" size={14} />{capital(t)}</p>)}
            </li>
          ))}</ol>
        </Large>
      ) : open && (
        <Large name={open.things[0]!.name} onClose={() => setOpen(null)} beside={<>
          {open.things.length > 1 && <div className="switch" role="group" aria-label="Version">{open.things.map((t, i) => <button key={t.id} aria-pressed={open.at === i} onClick={() => setOpen({ ...open, at: i })}>{i === open.things.length - 1 ? 'Now' : `Version ${i + 1}`}</button>)}{<button aria-pressed={open.at < 0} onClick={() => setOpen({ ...open, at: -1 })}>Side by side</button>}</div>}
          {open.at >= 0 && open.things[open.at]!.kind === 'picture' && <button className="button" disabled={cover === keyIn(open)} title="It becomes the big picture of this project" onClick={() => void cairvio.path.cover(project.path, keyIn(open)).then(() => setCover(keyIn(open)), () => undefined)}>{cover === keyIn(open) ? 'On the project page now' : 'Use as cover'}</button>}
          <button className="button" onClick={() => onSession(open.by.session)}>Open the session</button>
        </>}>
          <div className={`side-by-side ${open.at < 0 ? 'all' : ''}`}>{(open.at < 0 ? open.things : [open.things[open.at]!]).map((t) => <Whole key={t.id} by={open.by} thing={t} />)}</div>
        </Large>
      )}
    </main>
  );
}

export function Large({ name, beside, onClose, children }: { name: string; beside?: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <div className="big sheet" role="dialog" aria-label={name} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="choices">{beside}<button className="button" autoFocus onClick={onClose}>Close</button></div>
      {children}
    </div>
  );
}

function Swatches({ look }: { look: Look }) {
  if (!look.colours.length) return <span className="note">{look.taught.at(-1)}</span>;
  return <span className="hues">{look.colours.map((c) => <i key={c.name} className={look.changed.includes(c.name) ? 'fresh' : ''} title={c.name.replaceAll('-', ' ')}><b style={{ background: c.day }} />{c.night && <b style={{ background: c.night }} />}</i>)}</span>;
}

function useThing(by: MadeBy, thing: Made) {
  const [src, setSrc] = useState<string | null>(null);
  const inside = thing.kind === 'picture' || thing.kind === 'plan';
  useEffect(() => {
    if (!inside) return;
    let here = true;
    void cairvio.made.open(by.session, thing.id).catch(() => '').then((s) => { if (here) setSrc(s); });
    return () => { here = false; };
  }, [by.session, thing.id, inside]);
  return { src, inside };
}

/** A picture small, without its name. Nothing while it isn't there. */
export function Thumb({ by, thing, onGone, onLoad }: { by: MadeBy; thing: Made; /** It isn’t saved anymore. */ onGone?: () => void; onLoad?: (e: SyntheticEvent<HTMLImageElement>) => void }) {
  const { src } = useThing(by, thing);
  useEffect(() => { if (src === '') onGone?.(); }, [src]);
  return src ? <img src={src} alt="" onLoad={onLoad} onError={onGone} /> : null;
}

function Whole({ by, thing }: { by: MadeBy; thing: Made }) {
  const { src } = useThing(by, thing);
  if (src === null) return <span className="spin" />;
  if (!src) return <p className="soft">This version isn’t saved anymore.</p>;
  return thing.kind === 'picture' ? <div className="shot"><img src={src} alt={thing.name} onLoad={(e) => { const i = e.currentTarget; i.classList.toggle('tall', i.naturalHeight > i.naturalWidth * 2.5); }} /></div> : <div className="paper"><Markdown text={src} /></div>;
}

function Tile({ by, things, onPress, from }: { /** Says which work it came from. */ from?: true; by: MadeBy; things: Made[]; onPress: (by: MadeBy, things: Made[]) => void }) {
  const thing = things.at(-1)!;
  const { src, inside } = useThing(by, thing);
  const [, , icon] = KINDS.find(([k]) => k === thing.kind)!;
  return (
    <button className="tile" disabled={inside && !src} onClick={() => onPress(by, things)}>
      <span className={`face ${things.length > 1 ? 'pile' : ''}`}>
        {thing.kind === 'picture' && src ? <img src={src} alt="" /> : thing.kind === 'plan' && src ? <span className="note">{src.replace(/[#*_`>]/g, '').slice(0, 260)}</span> : <Icon name={icon} size={26} />}
      </span>
      <span className="name">{thing.name}{inside && src === '' ? <small>It isn’t saved anymore</small> : <>{from && <small>{by.title}</small>}{count(things.length)}</>}</span>
    </button>
  );
}
