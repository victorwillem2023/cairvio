import { useEffect, useRef, useState } from 'react';
import type { FindsNow, LaidPart, PartsNow, Project, ShelfPart } from '../shared/types';
import { Large } from './Collection';
import { Composer } from './Composer';
import { Film } from './Film';
import { Icon } from './Icon';
import { Markdown } from './Markdown';
import { PaneView } from './Panes';
import { StudioRules } from './StudioRules';
import { Found } from './Worth';
import './parts.css';

const { cairvio } = window;
const said = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');

const isSeen = (kind: ShelfPart['kind']) => kind === 'effect' || kind === 'material';
function Shows({ part }: { part: Pick<ShelfPart, 'title' | 'shows' | 'kind'> }) {
  if (!part.shows) return <Icon name={part.kind === 'script' ? 'run' : 'shape'} size={26} />;
  // the page of a part is somebody's text: it stands apart, and nothing in it can run
  return 'picture' in part.shows ? <img src={part.shows.picture} alt="" /> : <iframe srcDoc={part.shows.page} sandbox="" scrolling="no" tabIndex={-1} title={part.title} />;
}

type System = NonNullable<ShelfPart['system']>;
/** Where a project can add something of its own to a system. */
const Slots = ({ system }: { system: System }) => (system.slots.length > 0 ? <><h3>What you can add</h3><ul className="slots">{system.slots.map((s) => <li key={s.title}><Icon name="plus" size={14} /><span><strong>{s.title}</strong> <span className="soft">{s.adds}</span></span></li>)}</ul></> : null);
/** `whole`: every letter of it, before the person says yes. Agents will read it, and a page leaves out what stands in a comment. */
const Guide = ({ system, whole }: { system: System; whole?: boolean }) => <details className="guide"><summary>{whole ? 'Read the guide your agents get' : 'How it works'}<Icon name="down" size={14} /></summary>{whole ? <pre>{system.guide}</pre> : <Markdown text={system.guide} />}</details>;

/** The parts kept on this computer, for every app. */
export function Parts({ project, onSession, found, onFound }: { found: FindsNow | undefined; onFound: (n: FindsNow) => void; project: Project; onSession: (id: string) => void }) {
  const [now, setNow] = useState<PartsNow>();
  const [open, setOpen] = useState<string>();
  /** The part whose own window is open. */
  const [inside, setInside] = useState<string>();
  const [sure, setSure] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  /** How often a press changed something: an answer from before it is old. */
  const pressed = useRef(0);
  useEffect(() => {
    let here = true, soon: number | undefined;
    cairvio.parts.list(project.path).then((n) => { if (here) setNow(n); }, (e) => { if (here) { setNow({ shelf: [], laid: [] }); setWhy(said(e)); } });
    // a copy can come in while this page is open
    const again = () => { soon = window.setTimeout(() => {
      const at = pressed.current;
      cairvio.parts.laid(project.path).then((laid) => { if (here && at === pressed.current) setNow((n) => n && { ...n, laid }); }, () => undefined).finally(() => { if (here) again(); });
    }, 5000); };
    again();
    return () => { here = false; clearTimeout(soon); };
  }, [project.path]);
  const close = () => { setOpen(undefined); setSure(false); };
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);
  const act = async (run: () => Promise<PartsNow>) => { setBusy(true); setWhy(''); pressed.current++; try { setNow(await run()); onFound(await cairvio.finds.list()); } catch (e) { setWhy(said(e)); } pressed.current++; setBusy(false); };
  // when it fails, the words come back in the box
  const go = (run: Promise<string>) => run.then(onSession, (e) => { setWhy(said(e)); throw e; });
  if (!now) return <p className="thinking soft"><span className="spin" />Looking on your shelf</p>;
  const part = now.shelf.find((p) => p.name === open), here = part?.apps.find((a) => a.project === project.path);
  return (
    <div className="parts">
      {why && !part && <p className="notice" role="alert">{why}</p>}
      {now.laid.length > 0 && <section className="shelf laid"><h2>Ready to keep</h2><ul>{now.laid.map((l) => <Laid key={l.id} l={l} project={project.path} busy={busy} onSession={onSession} onKeep={() => void act(() => cairvio.parts.keep(project.path, l.id, l.print))} onNo={() => void act(() => cairvio.parts.no(project.path, l.id))} />)}</ul></section>}
      {([['Your effects', now.shelf.filter((p) => p.kind === 'effect')], ['Your materials', now.shelf.filter((p) => p.kind === 'material')], ['Your systems', now.shelf.filter((p) => p.system)], ['Your parts', now.shelf.filter((p) => !p.system && !p.kind)], ['Your scripts', now.shelf.filter((p) => p.kind === 'script')], ['Your pictures, models and sound', now.shelf.filter((p) => p.kind === 'media')]] as const).map(([name, list]) => list.length > 0 && (
        <section className="shelf made" key={name}>
          <h2>{name}</h2>
          <ul>{list.map((p) => {
            const has = p.apps.find((a) => a.project === project.path);
            return <li key={p.name}><button className="tile" onClick={() => { setWhy(''); setOpen(p.name); }}><span className="face">{isSeen(p.kind) ? <Film project={project.path} of={{ name: p.name }} title={p.title} print={p.version} /> : <Shows part={p} />}</span><span className="name">{p.title}<small>{has ? (has.old ? 'Newer than in this app' : 'In this app') : p.apps.length ? `In ${p.apps.map((a) => a.name).join(', ')}` : 'Not in an app yet'}</small></span></button></li>;
          })}</ul>
        </section>
      ))}
      {now.godot && <MakeEffect onSend={(t) => go(cairvio.parts.effect(project.path, t, true))} />}
      <Found now={found} onNow={onFound} onSession={onSession} />
      <KeepSome project={project} godot={now.godot} go={go} />
      <Studio project={project.path} now={now} busy={busy} onStudio={(off) => void act(() => cairvio.parts.studio(project.path, off))} />
      {inside && <PaneView title={now.shelf.find((p) => p.name === inside)?.title ?? 'Part'} open={() => cairvio.panes.part(inside)} onClose={() => setInside(undefined)} />}
      <section className="shelf">
        <h2>Look into a part of {project.name}</h2>
        <p className="soft">Say which part you can’t see well in the app itself. An agent makes a window on it: the part running alone, with what a change did beside how it was. Your app stays as it is.</p>
        <Composer placeholder="Like “how the map is built”" onSend={(t) => go(cairvio.panes.make(project.path, t))} />
      </section>
      {part && (
        <Large name={part.title} onClose={close}>
          <div className="paper part">
            {isSeen(part.kind) ? <Film key={part.name} project={project.path} of={{ name: part.name }} title={part.title} print={part.version} large /> : <span className="face"><Shows part={part} /></span>}
            <h2>{part.title}</h2>
            <p>{part.description}</p>
            {part.files.includes('look/window.json') && <button className="button" onClick={() => { close(); setInside(part.name); }}><Icon name="see" size={14} />Look inside</button>}
            {part.system && <><Slots system={part.system} /><Guide key={part.name} system={part.system} /></>}
            <dl>
              {isSeen(part.kind) && <><dt>Made for</dt><dd>Godot</dd></>}
              {part.system?.madeFor && <><dt>Made for</dt><dd>{part.system.madeFor}</dd></>}
              {part.apps.length > 0 && <><dt>Used in</dt><dd>{part.apps.map((a) => `${a.name}${a.old ? ' (an older version)' : ''}`).join(', ')}</dd></>}
              {part.from && <><dt>Comes from</dt><dd>{part.from}</dd></>}
              {part.studio && <><dt>Shared by</dt><dd>Your studio</dd></>}
              {part.plugin && <><dt>In the plugin</dt><dd>{part.plugin}</dd></>}
              {part.needs.length > 0 && <><dt>Brings along</dt><dd>{part.needs.map((n) => now.shelf.find((p) => p.name === n)?.title ?? n).join(', ')}</dd></>}
              <dt>Version</dt><dd>{part.version}</dd><dt>Licence</dt><dd>{part.license}</dd>
            </dl>
            {why && <p className="notice" role="alert">{why}</p>}
            {here && !here.old ? <p className="green has"><Icon name="ok" size={14} />{project.name} has it</p>
              : here ? <button className="button main" disabled={busy} onClick={() => void go(cairvio.parts.use(project.path, part.name, '')).catch(() => undefined)}>Bring the newer one into {project.name}</button>
                : <><h3>Use it in {project.name}</h3><Composer placeholder={part.system ? 'Say what you want to make with it' : part.kind === 'effect' ? 'Say where, like “in the lantern on the boat”' : part.kind === 'material' ? 'Say on what, like “on the rocks”' : 'Say where, like “to sort the list of routes”'} onSend={(t) => go(cairvio.parts.use(project.path, part.name, t))} /></>}
            {now.studio && !part.plugin && !part.studio && <p className="choices"><button className="button" disabled={busy} onClick={() => void act(() => cairvio.parts.share(project.path, part.name))}>Share it with your studio</button></p>}
            {!part.plugin && !part.studio && (sure
              ? <p className="choices"><span className="grow soft">Take it off your shelf? Projects that have it keep it.</span><button className="button" autoFocus onClick={() => setSure(false)}>Leave it</button><button className="button" disabled={busy} onClick={() => { close(); void act(() => cairvio.parts.drop(project.path, part.name)); }}>Take it off</button></p>
              : <button className="link off" onClick={() => setSure(true)}>Take it off your shelf</button>)}
          </div>
        </Large>
      )}
    </div>
  );
}

function Laid({ l, project, busy, onSession, onKeep, onNo }: { l: LaidPart; project: string; busy: boolean; onSession: (id: string) => void; onKeep: () => void; onNo: () => void }) {
  const { part } = l;
  return (
    <li>
      {part && (isSeen(part.kind) ? <div className="seen"><Film project={project} of={{ id: l.id }} title={part.title} print={l.print} large /></div> : <span className="face"><Shows part={part} /></span>)}
      <div className="grow">
        <strong>{part?.title ?? l.id.split('/')[1]}</strong>
        {part && <p className="soft">{part.description}</p>}
        {part && <small className="dim">{[part.from && `From ${part.from}`, `Licence ${part.license}`, part.files.length === 1 ? 'One file' : `${part.files.length} files`, l.after && 'Follows the one on your shelf'].filter(Boolean).join(' · ')}</small>}
        {part?.system && <><Slots system={part.system} /><Guide system={part.system} whole /></>}
        {l.why && <p className="amber"><Icon name="alert" size={14} />{l.why}</p>}
        <div className="choices">
          <button className="button quiet" onClick={() => onSession(l.session)}>Open the session</button><span className="grow" />
          <button className="button" disabled={busy} onClick={onNo}>Not needed</button>
          {!l.why && <button className="button main" disabled={busy} onClick={onKeep}>Put it on the shelf</button>}
        </div>
      </div>
    </li>
  );
}

/** The folder where a team keeps its parts together. */
function Studio({ project, now: { studio, shelf }, busy, onStudio }: { project: string; now: PartsNow; busy: boolean; onStudio: (off?: boolean) => void }) {
  const n = shelf.filter((p) => p.studio).length;
  return (
    <section className="shelf">
      <h2>Parts of your studio</h2>
      {studio
        ? <><p className="soft">{n === 1 ? 'One part comes' : `${n} parts come`} from {studio.folder}. Open one of your own parts to share it there.</p>{!studio.there && <p className="amber"><Icon name="alert" size={14} />That folder can’t be reached now, so you see how it was the last time.</p>}</>
        : <p className="soft">Do you work with others? Choose a folder you can all reach, such as a shared drive. What one of you shares there, everyone can use.</p>}
      <div className="choices">{studio ? <button className="link off" disabled={busy} onClick={() => onStudio(true)}>Stop using it on this computer</button> : <button className="button" disabled={busy} onClick={() => onStudio()}>Choose the folder</button>}</div>
      {studio && <StudioRules project={project} folder={studio.folder} />}
    </section>
  );
}

function MakeEffect({ onSend }: { onSend: (words: string) => Promise<void> }) {
  return (
    <section className="shelf">
      <h2>Make a new effect</h2>
      <p className="soft">Say how it should look. An agent makes it in Godot’s own form, looks at it in Godot and repairs what isn’t right. Then you see it here as Godot shows it.</p>
      <Composer placeholder="Like “green flames with stars and a little smoke”" onSend={onSend} />
    </section>
  );
}

/** What else the person wants in their other projects. */
function KeepSome({ project, godot, go }: { project: Project; godot?: true | undefined; go: (run: Promise<string>) => Promise<void> }) {
  const [what, setWhat] = useState<'part' | 'system' | 'effect'>('part');
  return (
    <section className="shelf">
      <h2>Keep something of {project.name}</h2>
      <div className="switch which" role="group" aria-label="What to keep">{([['part', 'One part'], ['system', 'A whole system'], ...(godot ? [['effect', 'An effect or material']] as const : [])] as const).map(([k, name]) => <button key={k} aria-pressed={what === k} onClick={() => setWhat(k)}>{name}</button>)}</div>
      <p className="soft">{what === 'effect' ? 'Say which effect or material you want in your other games too. An agent takes it out of this game with the files it needs, and checks the licence. You see it as Godot shows it before it goes on your shelf.' : what === 'system' ? 'Say which system or way of working you want in other projects too: how a world is made, or how your 3D models are set up. An agent makes a loose copy with a guide, and you look at it before it goes on your shelf.' : 'Say which part you want in your other apps too. An agent makes a loose copy, and you look at it before it goes on your shelf.'}</p>
      <Composer placeholder={what === 'effect' ? 'Like “the fire in the lantern”' : what === 'system' ? 'Like “how the islands are made”' : 'Like “the menu above the list”'} onSend={(t) => go(what === 'effect' ? cairvio.parts.effect(project.path, t, false) : cairvio.parts.make(project.path, t, what === 'system'))} />
    </section>
  );
}
