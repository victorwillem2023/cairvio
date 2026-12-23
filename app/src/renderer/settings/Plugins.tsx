import { useEffect, useState } from 'react';
import type { Plugin, Project } from '../../shared/types';
import { ask } from '../../shared/skills';
import { Composer } from '../Composer';
import { Icon } from '../Icon';
import { Toggle } from './rows';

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
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let here = true;
    cairvio.plugins.list(project.path).then((l) => { if (here) setAll(l); }, (e) => { if (here) { setAll([]); setWhy(said(e)); } });
    return () => { here = false; };
  }, [project.path]);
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
  if (!all) return <p className="thinking soft"><span className="spin" />Cairvio is looking</p>;
  return (
    <div className="plugins">
      <p className="soft">Your own skills and tools, for your agents to use. A plugin works only after you saw what it can do and switched it on.</p>
      {why && <p className="notice">{why}</p>}
      {all.length > 0 && <ul className="lines">{all.map((p) => <One key={p.name} p={p} open={open === p.name} busy={busy} onOpen={() => setOpen(open === p.name ? undefined : p.name)}
        onOn={(everywhere) => void act(() => cairvio.plugins.on(project.path, p.name, p.print, everywhere), () => setOpen(undefined))}
        onOff={() => void act(() => cairvio.plugins.off(project.path, p.name))} onRemove={() => void act(() => cairvio.plugins.remove(project.path, p.name), () => setOpen(undefined))} />)}</ul>}
      <h3>Make one</h3>
      <Composer placeholder="Say what it should do, like “check my recipes for missing amounts”" onSend={(t) => void make(t)} />
      <p className="soft">Your agent makes it and shows you what it does. Have one already? <button className="link" disabled={busy} onClick={() => void add()}>Add its folder</button></p>
    </div>
  );
}

function One({ p, open, busy, onOpen, onOn, onOff, onRemove }: { p: Plugin; open: boolean; busy: boolean; onOpen: () => void; onOn: (everywhere: boolean) => void; onOff: () => void; onRemove: () => void }) {
  const [sure, setSure] = useState(false);
  const on = p.state === 'on', works = p.skills.length + p.tools.length > 0;
  return (
    <li className="plugin">
      <div className="line-of">
        <button className="grow opens" aria-expanded={open} onClick={onOpen}>
          <span>{plainly(p.name)}{p.state === 'changed' && <span className="own">changed since your yes</span>}{on && p.everywhere && <span className="own">all projects</span>}</span>
          <small>{p.why ? `It can’t be used: ${p.why}` : p.description || holds(p)}</small>
        </button>
        {!p.why && (works ? <Toggle label={plainly(p.name)} on={on} onChange={(to) => { if (to) { if (!open) onOpen(); } else if (!busy) onOff(); }} /> : <span className="dim">Parts only, nothing to switch on</span>)}
      </div>
      {open && (
        <div className="sees">
          {p.reach.length > 0 && <><p>{on ? 'What it can do' : 'What it can do once it is on'}</p><ul>{p.reach.map((r) => <li key={r}>{r}</li>)}</ul></>}
          {p.skills.length > 0 && <details><summary>{many(p.skills.length, 'skill')}<Icon name="down" size={14} /></summary><ul>{p.skills.map((s) => <li key={s.name}>{plainly(s.name)}<span className="dim"> {s.description}</span></li>)}</ul></details>}
          {p.parts.length > 0 && <details><summary>{many(p.parts.length, 'part')} for your app<Icon name="down" size={14} /></summary><ul>{p.parts.map((x) => <li key={x.id}>{x.title}<span className="dim"> {x.description}</span></li>)}</ul></details>}
          {p.unused.length > 0 && <p className="soft">Also in the folder, and never started by Cairvio: {p.unused.join(', ')}</p>}
          {p.problems.length > 0 && <><p className="amber">Not right yet</p><ul>{p.problems.map((x) => <li key={x}>{x}</li>)}</ul></>}
          <div className="choices">
            {sure ? <><span className="grow soft">Take “{plainly(p.name)}” away from Cairvio? The folder it came from stays.</span><button className="button" onClick={() => setSure(false)}>Keep it</button><button className="button" disabled={busy} onClick={onRemove}>Take it away</button></>
              : <><button className="button quiet" disabled={busy} onClick={() => setSure(true)}>Take it away</button><span className="grow" />
                {!on && works && !p.why && <><button className="button" disabled={busy} onClick={() => onOn(true)}>For all projects</button>{p.project && <button className="button main" disabled={busy} onClick={() => onOn(false)}>Switch on here</button>}</>}</>}
          </div>
        </div>
      )}
    </li>
  );
}
