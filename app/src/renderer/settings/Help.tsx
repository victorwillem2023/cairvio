import { useEffect, useState } from 'react';
import type { Command, Project } from '../../shared/types';
import { ask } from '../../shared/skills';
import { Icon } from '../Icon';

const { cairvio } = window;

export function Help({ project, onSession }: { project: Project; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Command[]>([]);
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState('');
  useEffect(() => { void cairvio.settings.commands().then(setAll); }, []);
  const word = find.trim().toLowerCase();
  const shown = all.filter((c) => !word || `${c.name} ${c.about}`.toLowerCase().includes(word));
  const start = (c: Command) => void cairvio.begin({ project: project.path, ...ask(c.name.slice(1), more) }).then(onSession);
  const rows = (list: Command[]) => (
    <ul className="commands">{list.map((c) => (
      <li key={c.name} className={open === c.name ? 'open' : ''}>
        <button className="row" aria-expanded={open === c.name} onClick={() => { setOpen(open === c.name ? null : c.name); setMore(''); }}><span className="name">{c.about}</span><code className="dim">{c.name}</code></button>
        {open === c.name && (c.skill ? (
          <form onSubmit={(e) => { e.preventDefault(); if (!c.needs || more.trim()) start(c); }}>
            {c.needs && <input autoFocus value={more} onChange={(e) => setMore(e.target.value)} placeholder={c.needs} aria-label={c.needs} />}
            <button className="button main" disabled={Boolean(c.needs) && !more.trim()}>Start</button>
          </form>
        ) : <p><span className="dim">In a terminal, in your project</span><code className="typed">{c.usage}</code></p>)}
      </li>
    ))}</ul>
  );
  const skills = shown.filter((c) => c.skill), commands = shown.filter((c) => !c.skill);
  return (
    <>
      <label className="find"><Icon name="search" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="What do you want to do?" aria-label="What do you want to do?" /></label>
      {skills.length > 0 && <section><h2>Ask your agent</h2>{rows(skills)}</section>}
      {commands.length > 0 && (
        <div className="folds"><details key={word ? 'found' : 'all'} open={Boolean(word)}><summary><span className="grow">Commands</span><span className="dim">The agents run these for you</span><Icon name="down" size={14} /></summary>{rows(commands)}</details></div>
      )}
      {all.length > 0 && !shown.length && <p className="soft">Nothing with that name.</p>}
    </>
  );
}
