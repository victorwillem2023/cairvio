import { useEffect, useState } from 'react';
import type { Agents as All, Phase, Project, Rules, Settings as Read } from '../shared/types';
import { Agents } from './settings/Agents';
import { Backup } from './settings/Backup';
import { differences } from './settings/changed';
import { Checks } from './settings/Checks';
import { Computers } from './settings/Computers';
import { Extras } from './settings/Extras';
import { Plugins } from './settings/Plugins';
import { AsksFirst, General } from './settings/General';
import { later } from './settings/rows';
import { Steps } from './settings/Steps';
import { Places } from './Places';
import { SwitchOn } from './SwitchOn';

const { cairvio } = window;
/** `rules`: only there when the project uses Cairvio. `saves`: what is changed on it is saved with one button. */
const PAGES = [
  { id: 'general', name: 'General', saves: true }, { id: 'agents', name: 'Agents' }, { id: 'steps', name: 'Steps', rules: true, saves: true },
  { id: 'checks', name: 'Checks', rules: true, saves: true }, { id: 'places', name: 'Code and cards', rules: true }, { id: 'extras', name: 'Extras', rules: true }, { id: 'plugins', name: 'Plugins' }, { id: 'computers', name: 'Other computers' }, { id: 'backup', name: 'Backup' },
] as const satisfies { id: string; name: string; rules?: true; saves?: true }[];
/** What was changed and not saved yet, by project. It stays while the person looks at another page. */
const unsaved = new Map<string, { stamp: Read['stamp']; rules: Rules }>();
export type Page = (typeof PAGES)[number]['id'];

export function Settings({ project, first = 'general', onSession, onSwitched }: { project: Project; /** The page it opens on. */ first?: Page; onSession: (id: string) => void; onSwitched: () => void }) {
  const [page, setPage] = useState<Page>(first);
  const [read, setRead] = useState<Read | null>();
  const [rules, setRules] = useState<Rules>({});
  const [agents, setAgents] = useState<All | null>(null);
  const [grew, setGrew] = useState<Phase | null>(null);
  const [why, setWhy] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let here = true;
    void cairvio.agents().then((a) => { if (here) setAgents(a); });
    cairvio.settings.read(project.path).then((s) => { if (here) { const kept = unsaved.get(project.path); setRead(s); setRules(s && kept?.stamp === s.stamp ? kept.rules : s?.rules ?? {}); } }, (e: Error) => { if (here) { setRead(null); setWhy(e.message); } });
    return () => { here = false; };
  }, [project.path]);

  const changed = read ? differences(read, rules) : [];
  useEffect(() => { if (read) { if (changed.length) unsaved.set(project.path, { stamp: read.stamp, rules }); else unsaved.delete(project.path); } }, [read, rules]);
  const save = async () => {
    if (!read) return;
    setSaving(true);
    setWhy('');
    const [was, now] = [read.rules.phase ?? 'production', rules.phase ?? 'production'];
    // what the person changes while it saves is not saved yet, and stays on the page
    try { const s = await cairvio.settings.save(project.path, rules, read.stamp); setRead(s); setRules((r) => (r === rules ? s.rules : r)); if (was !== now) setGrew(later(now, was) ? now : null); } catch (e) { setWhy(said(e)); }
    setSaving(false);
  };
  const pages = PAGES.filter((p) => read || !('rules' in p));
  const at = PAGES.find((p) => p.id === page)!;
  const edit = read && { project, read, rules, onRules: setRules };
  return (
    <main className="main settings">
      <header className="top"><h1>Settings</h1></header>
      <div className="scroll"><div className="column wide asks">
        <nav aria-label="Settings">{pages.map((p) => <button key={p.id} className="row" aria-current={p.id === page} onClick={() => setPage(p.id)}><span className="name">{p.name}</span></button>)}</nav>
        <article>
          <h2 className="title">{at.name}</h2>
          {read?.why && 'saves' in at && <p className="notice">{read.why}</p>}
          {page === 'agents' ? agents && <Agents project={project} agents={agents} onAgents={setAgents} uses={Boolean(read)} />
            : page === 'backup' ? <Backup />
            : page === 'computers' ? <Computers />
            : page === 'plugins' ? <Plugins project={project} onSession={onSession} />
            : page === 'places' ? <Places project={project} />
            : page === 'extras' ? <Extras project={project} />
            : edit ? (page === 'general' ? <General {...edit} agents={agents} onAgents={setAgents} grew={grew} onSession={onSession} /> : page === 'steps' ? <Steps {...edit} /> : <Checks {...edit} />)
            : read === null && <>{why ? <p className="notice">{why}</p> : <SwitchOn project={project} onDone={onSwitched} />}{agents && <ul className="lines"><AsksFirst agents={agents} onAgents={setAgents} /></ul>}</>}
        </article>
      </div></div>
      {changed.length > 0 && 'saves' in at && (
        <footer className="dock"><div className="column save">
          <div className="grow"><strong>{changed.slice(0, 3).join(', ')}{changed.length > 3 && ` and ${changed.length - 3} more`}</strong><p className={why ? 'red' : 'soft'}>{why || `Saving makes one commit in ${project.name}, with only these rules. Nothing is pushed. Sessions you start after that follow them.`}</p></div>
          <button className="button" disabled={saving} onClick={() => { setRules(read!.rules); setWhy(''); }}>Put back</button>
          <button className="button main" disabled={saving || Boolean(read?.why)} onClick={() => void save()}>{saving && <span className="spin" />}Save and commit</button>
        </div></footer>
      )}
    </main>
  );
}

const said = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
