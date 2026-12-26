import { useEffect, useState } from 'react';
import type { FreeTool, Plugin, PluginWhere, Project } from '../../shared/types';
import { ask } from '../../shared/skills';
import { Composer } from '../Composer';
import { GetNeed } from '../GetNeed';
import { Icon } from '../Icon';
import { Toggle } from './rows';
import '../wanted.css';

const { cairvio } = window;
const said = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const holds = (p: Plugin) => [p.skills.length && many(p.skills.length, 'skill'), p.tools.length && many(p.tools.length, 'tool'), p.parts.length && many(p.parts.length, 'part')].filter(Boolean).join(', ');

/** "recipe-checker" as a person writes it. */
const plainly = (name: string) => { const s = name.replace(/[-.]+/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };

/** The person's own skills and tools. Nothing of a plugin works before they saw what it can do and said yes here. */
export function Plugins({ project, onSession }: { project: Project; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Plugin[]>();
  const [open, setOpen] = useState<string>();
  const [{ tools: free, game }, setFree] = useState<{ tools: FreeTool[]; game: boolean }>({ tools: [], game: false });
  // one that is switched off here stays in its place until the page is opened again
  const [stay, setStay] = useState<string[]>([]);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [alone, setAlone] = useState<boolean>();
  /** The studio said which ones count. */
  const [chosen, setChosen] = useState(false);
  useEffect(() => { let here = true; cairvio.studioRules.now(project.path).then((r) => { if (here) setChosen(r.only); }, () => undefined); return () => { here = false; }; }, [project.path]);
  useEffect(() => { let here = true; cairvio.fits.alone().then((on) => { if (here) setAlone(on); }, () => undefined); return () => { here = false; }; }, []);
  useEffect(() => {
    let here = true;
    cairvio.plugins.list(project.path).then((l) => { if (here) setAll(l); }, (e) => { if (here) { setAll([]); setWhy(said(e)); } });
    return () => { here = false; };
  }, [project.path]);
  // what is added changes with every press above
  useEffect(() => { let here = true; if (all) cairvio.plugins.free(project.path).then((l) => { if (here) setFree(l); }, () => undefined); return () => { here = false; }; }, [project.path, all]);
  const again = () => { cairvio.plugins.free(project.path).then(setFree, () => undefined); };
  const act = async (run: () => Promise<Plugin[] | null>, then?: (now: Plugin[]) => void) => {
    setBusy(true); setWhy('');
    try { const now = await run(); if (now) { setAll(now); then?.(now); } } catch (e) {
      setWhy(said(e).replace(/: cairvio plugin look .*/, ' below.'));
      // it may be something else now, and a yes is only for what is on the page
      await cairvio.plugins.list(project.path).then(setAll, () => undefined);
    }
    setBusy(false);
  };
  const add = () => act(() => cairvio.plugins.add(project.path), (now) => setOpen(now.find((p) => !all?.some((x) => x.name === p.name && x.print === p.print))?.name));
  const make = (words: string) => cairvio.begin({ project: project.path, ...ask('plugin', words) }).then(onSession, () => setWhy('That session couldn’t start.'));
  const row = (p: Plugin) => <One key={p.name} p={p} open={open === p.name} busy={busy} onOpen={() => setOpen(open === p.name ? undefined : p.name)}
    onOn={(where) => void act(() => cairvio.plugins.on(project.path, p.name, p.print, where), () => setOpen(undefined))}
    onOff={() => { setStay((s) => [...s, p.name]); void act(() => cairvio.plugins.off(project.path, p.name), () => setOpen(undefined)); }} onRemove={() => void act(() => cairvio.plugins.remove(project.path, p.name), () => setOpen(undefined))} />;
  if (!all) return <p className="thinking soft"><span className="spin" />Cairvio is looking</p>;
  const isHere = (p: Plugin) => p.here || stay.includes(p.name);
  const here = all.filter(isHere), rest = all.filter((p) => !isHere(p)), offered = free.filter((f) => f.added !== 'yes');
  // a tool that is on already, but misses a program that Cairvio can get
  const lacks = free.filter((f) => f.added !== 'other' && here.some((p) => p.name === f.name)).flatMap((f) => f.needs.filter((n) => n.winget && !n.here).map((n) => ({ f, n })));
  const tools = <><p className="soft">Ready to add to this project. Nothing is fetched or started before you switch one on.</p>
    <ul className="lines">{offered.map((f) => <Free key={f.name} f={f} project={project.path} busy={busy} onHere={again} onAdd={() => void act(() => cairvio.plugins.addFree(project.path, f.name), () => setOpen(f.name))} />)}</ul></>;
  return (
    <div className="plugins">
      <p className="soft">Your own skills and tools, for your agents to use. A plugin works only in the projects where you switched it on.</p>
      {chosen && <p className="soft">Your studio chose which plugins you can use. You find them in Collection, All my apps.</p>}
      {alone !== undefined && <div className="suggests"><Toggle label="Suggest one when it fits" on={alone} onChange={(on) => void cairvio.fits.alone(on).then(setAlone, (e) => setWhy(said(e)))} /><span>Suggest one when it fits</span><small className="dim">When a project starts, a card is added or work is finished. At most one at a time, and it uses a little of your Claude plan.</small></div>}
      {why && <p className="notice">{why}</p>}
      <h3>In {project.name}</h3>
      {lacks.map(({ f, n }) => <p key={f.name + n.name} className="notice">{f.title} can’t work yet: {n.name} isn’t on this computer. <GetNeed project={project.path} tool={f.name} need={n.name} web={n.web} onHere={again} /></p>)}
      {here.length > 0 ? <ul className="lines">{here.map(row)}</ul> : <p className="soft">Nothing yet.</p>}
      {game && offered.length > 0 && <><h3>Free tools for games</h3>{tools}</>}
      <h3>Make one</h3>
      <Composer placeholder="Say what it should do, like “check my recipes for missing amounts”" onSend={(t) => void make(t)} />
      <p className="soft">Your agent makes it and shows you what it does. Have one already? <button className="link" disabled={busy} onClick={() => void add()}>Add its folder</button></p>
      {(rest.length > 0 || (!game && offered.length > 0)) && <div className="apart">
        {rest.length > 0 && <details><summary><span className="grow">Your other plugins</span><span className="dim">{rest.length}</span><Icon name="down" size={14} /></summary><ul className="lines">{rest.map(row)}</ul></details>}
        {!game && offered.length > 0 && <details><summary><span className="grow">Free tools for games</span><span className="dim">{offered.length}</span><Icon name="down" size={14} /></summary>{tools}</details>}
      </div>}
    </div>
  );
}

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;

/** A free tool that isn't added yet: what it is for, whose it is, and what it needs on this computer. */
function Free({ f, project, busy, onAdd, onHere }: { f: FreeTool; project: string; busy: boolean; onAdd: () => void; onHere: () => void }) {
  const [open, setOpen] = useState(false);
  const missing = f.needs.filter((n) => !n.here);
  return (
    <li className="plugin">
      <div className="line-of">
        <button className="grow opens" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span>{f.title}{f.untried && <span className="own">not tried yet</span>}{f.added === 'older' && <span className="own">differs from Cairvio’s</span>}</span>
          <small>{f.use}{missing.length > 0 && `. Needs ${missing.map((n) => n.name).join(' and ')}`}</small>
        </button>
        {f.added === 'other' ? <span className="dim">You have one with this name</span> : <button className="button" disabled={busy} aria-label={`${f.added === 'older' ? 'Renew' : 'Add'} ${f.title}`} onClick={onAdd}>{f.added === 'older' ? 'Renew' : 'Add'}</button>}
      </div>
      {open && (
        <div className="sees">
          <p>{f.does}</p>
          <p className="soft">Made by: {f.web ? <Out to={f.web}>{f.by}</Out> : f.by}</p>
          {f.untried && <p className="amber">{f.untried}</p>}
          {f.needs.length > 0 && <ul>{f.needs.map((n) => <li key={n.name}>{n.here ? `${n.name} is on this computer.${n.least ? ` It has to be ${n.least} or newer.` : ''}` : <>{n.name}{n.least && ` ${n.least} or newer`} wasn’t found on this computer. {n.winget ? <GetNeed project={project} tool={f.name} need={n.name} web={n.web} onHere={onHere} /> : <><Out to={n.web}>Get it here</Out>.</>}</>}</li>)}</ul>}
          {f.first && <p className="soft">{f.first}</p>}
          {f.also && <p className="soft">{f.also}</p>}
        </div>
      )}
    </li>
  );
}

type Asks = 'away' | 'all' | 'off';

function One({ p, open, busy, onOpen, onOn, onOff, onRemove }: { p: Plugin; open: boolean; busy: boolean; onOpen: () => void; onOn: (where: PluginWhere) => void; onOff: () => void; onRemove: () => void }) {
  const [asks, setAsks] = useState<Asks>();
  const on = p.state === 'on', works = p.skills.length + p.tools.length > 0, name = plainly(p.name);
  // what a press would mean for the other projects is asked in the open row, never decided by the switch
  const turn = (to: boolean) => { if (busy) return; if (!to && !p.everywhere && !p.within) { onOff(); return; } setAsks(to ? undefined : 'off'); if (!open) onOpen(); };
  return (
    <li className="plugin">
      <div className="line-of">
        <button className="grow opens" aria-expanded={open} onClick={() => { setAsks(undefined); onOpen(); }}>
          <span>{name}{p.state === 'changed' && <span className="own">changed since your yes</span>}{p.everywhere && <span className="own">all projects</span>}{on && p.within && <span className="own">all of “{p.within}”</span>}{!on && p.elsewhere > 0 && <span className="own">on in {many(p.elsewhere, 'other project')}</span>}</span>
          <small>{p.why ? `It can’t be used: ${p.why}` : p.description || holds(p)}</small>
        </button>
        {!p.why && (works ? <Toggle label={name} on={on} onChange={turn} /> : <span className="dim">Parts only, nothing to switch on</span>)}
      </div>
      {open && (
        <div className="sees">
          {p.reach.length > 0 && <><p>{on ? 'What it can do' : 'What it can do once it is on'}</p><ul>{p.reach.map((r) => <li key={r}>{r}</li>)}</ul></>}
          {p.skills.length > 0 && <details><summary>{many(p.skills.length, 'skill')}<Icon name="down" size={14} /></summary><ul>{p.skills.map((s) => <li key={s.name}>{plainly(s.name)}<span className="dim"> {s.description}</span></li>)}</ul></details>}
          {p.parts.length > 0 && <details><summary>{many(p.parts.length, 'part')} for your app<Icon name="down" size={14} /></summary><ul>{p.parts.map((x) => <li key={x.id}>{x.title}<span className="dim"> {x.description}</span></li>)}</ul></details>}
          {p.unused.length > 0 && <p className="soft">Also in the folder, and never started by Cairvio: {p.unused.join(', ')}</p>}
          {p.problems.length > 0 && <><p className="amber">Not right yet</p><ul>{p.problems.map((x) => <li key={x}>{x}</li>)}</ul></>}
          <div className="choices">
            {asks === 'away' ? <><span className="grow soft">Take “{name}” away from Cairvio, for all projects? The folder it came from stays.</span><button className="button" onClick={() => setAsks(undefined)}>Keep it</button><button className="button" disabled={busy} onClick={onRemove}>Take it away</button></>
              : asks === 'all' ? <><span className="grow soft">Your agents get it in every project then, also in new ones.</span><button className="button" onClick={() => setAsks(undefined)}>Not now</button><button className="button" disabled={busy} onClick={() => onOn('all')}>All projects</button></>
              : asks === 'off' && on && !p.everywhere ? <><span className="grow soft">It is on for everything in “{p.within}”, the folder around this project. Switch it off there?</span><button className="button" onClick={() => setAsks(undefined)}>Keep it on</button><button className="button" disabled={busy} onClick={onOff}>Off in all of “{p.within}”</button></>
              : asks === 'off' && on ? <><span className="grow soft">It is on for all projects. Where should it stop?</span>{p.project && <button className="button" disabled={busy} onClick={() => onOn('only')}>Keep it only here</button>}<button className="button" disabled={busy} onClick={onOff}>Off everywhere</button></>
              : <><button className="button quiet" disabled={busy} onClick={() => setAsks('away')}>Take it away</button><span className="grow" />
                {works && !p.why && (on ? p.everywhere ? p.project && <button className="button" disabled={busy} onClick={() => onOn('only')}>Keep it only here</button> : <button className="button quiet" disabled={busy} onClick={() => setAsks('all')}>Use it in all projects</button>
                  // it was on for all projects before it changed, and a new yes for one of them alone would take it from the others
                  : p.everywhere ? <>{p.project && <button className="button" disabled={busy} onClick={() => onOn('only')}>Only in this project</button>}<button className="button main" disabled={busy} onClick={() => onOn('all')}>On again in all projects</button></>
                  : p.project ? <button className="button main" disabled={busy} onClick={() => onOn('here')}>Switch on in this project</button> : <button className="button" disabled={busy} onClick={() => setAsks('all')}>For all projects</button>)}</>}
          </div>
        </div>
      )}
    </li>
  );
}
