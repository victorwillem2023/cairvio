import { useEffect, useState } from 'react';
import type { Made, MadeBy, Project } from '../shared/types';
import { Icon, type IconName } from './Icon';
import { Markdown } from './Markdown';

const { cairvio } = window;
const KINDS: [Made['kind'], string, IconName][] = [['picture', 'Pictures', 'app'], ['plan', 'Plans', 'read'], ['page', 'Docs', 'docs'], ['link', 'Pages on claude.ai', 'web']];
type Open = { by: MadeBy; thing: Made; src: string };

/** Everything the sessions of a project made, in one place. */
export function Collection({ project, onSession, onPage }: { project: Project; onSession: (id: string) => void; onPage: (path: string) => void }) {
  const [all, setAll] = useState<MadeBy[] | null>(null);
  const [kind, setKind] = useState<Made['kind'] | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  useEffect(() => {
    let here = true;
    void cairvio.made.list(project.path).then((l) => { if (here) setAll(l); });
    return () => { here = false; };
  }, [project.path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  const things = (all ?? []).flatMap((by) => by.things);
  const kinds = KINDS.filter(([k]) => things.some((t) => t.kind === k));
  const shown = (all ?? []).map((by) => ({ ...by, things: by.things.filter((t) => !kind || t.kind === kind) })).filter((by) => by.things.length);
  const press = (by: MadeBy, thing: Made, src: string) => {
    if (thing.kind === 'page') onPage(thing.path!);
    else if (thing.kind === 'link') window.open(thing.url);
    else if (src) setOpen({ by, thing, src });
  };
  return (
    <main className="main">
      <header className="top"><h1>Collection</h1></header>
      <div className="scroll"><div className="column wide">
        {!all && <p className="thinking soft"><span className="spin" />Looking for what was made</p>}
        {all && !things.length && <p className="soft">Pictures, plans you approved and pages show up here as the work goes on.</p>}
        {kinds.length > 1 && (
          <div className="kinds" role="group" aria-label="Show">
            <button className="button quiet" aria-pressed={!kind} onClick={() => setKind(null)}>Everything</button>
            {kinds.map(([k, label]) => <button key={k} className="button quiet" aria-pressed={kind === k} onClick={() => setKind(k)}>{label} <span className="dim">{things.filter((t) => t.kind === k).length}</span></button>)}
          </div>
        )}
        {shown.map((by) => (
          <section className="shelf made" key={by.session}>
            <h2><button className="link" onClick={() => onSession(by.session)}>{by.title}</button><span className="dim">{new Date(by.at).toLocaleDateString([], { day: 'numeric', month: 'long' })}</span></h2>
            <ul>{by.things.map((t) => <li key={t.id}><Tile by={by} thing={t} onPress={press} /></li>)}</ul>
          </section>
        ))}
      </div></div>
      {open && (
        <div className="big sheet" role="dialog" aria-label={open.thing.name} onClick={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          <div className="choices"><button className="button" onClick={() => onSession(open.by.session)}>Open the session</button><button className="button" autoFocus onClick={() => setOpen(null)}>Close</button></div>
          {open.thing.kind === 'picture' ? <div className="shot"><img src={open.src} alt={open.thing.name} onLoad={(e) => { const i = e.currentTarget; i.classList.toggle('tall', i.naturalHeight > i.naturalWidth * 2.5); }} /></div> : <div className="paper"><Markdown text={open.src} /></div>}
        </div>
      )}
    </main>
  );
}

function Tile({ by, thing, onPress }: { by: MadeBy; thing: Made; onPress: (by: MadeBy, thing: Made, src: string) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const inside = thing.kind === 'picture' || thing.kind === 'plan';
  useEffect(() => {
    if (!inside) return;
    let here = true;
    void cairvio.made.open(by.session, thing.id).then((s) => { if (here) setSrc(s); });
    return () => { here = false; };
  }, [by.session, thing.id, inside]);
  const [, , icon] = KINDS.find(([k]) => k === thing.kind)!;
  return (
    <button className="tile" disabled={inside && !src} onClick={() => onPress(by, thing, src ?? '')}>
      <span className="face">
        {thing.kind === 'picture' && src ? <img src={src} alt="" /> : thing.kind === 'plan' && src ? <span className="note">{src.replace(/[#*_`>]/g, '').slice(0, 260)}</span> : <Icon name={icon} size={26} />}
      </span>
      <span className="name">{thing.name}{inside && src === '' && <small>It isn’t saved anymore</small>}</span>
    </button>
  );
}
