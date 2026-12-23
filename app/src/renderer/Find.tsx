import { useEffect, useMemo, useRef, useState } from 'react';
import type { Project, SessionInfo } from '../shared/types';
import { Icon, type IconName } from './Icon';
import { MENUS, type Where } from './Sidebar';

const { cairvio } = window;
interface Found { key: string; icon: IconName; title: string; more: string; go: () => void }

/** Everything of the project by name: sessions, cards, pages and places. Opens with Ctrl K. */
export function Find({ project, projects, sessions, onClose, onSession, onPlace, onPage, onProject }: {
  project: Project; projects: Project[]; sessions: SessionInfo[]; onClose: () => void; onSession: (id: string) => void; onPlace: (p: Where) => void; onPage: (path: string) => void; onProject: (path: string) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [words, setWords] = useState('');
  const [at, setAt] = useState(0);
  const [more, setMore] = useState<Found[]>([]);
  useEffect(() => { box.current?.showModal(); void cairvio.app.cover(true); return () => { void cairvio.app.cover(false); }; }, []);
  useEffect(() => {
    let here = true;
    const add = (l: Found[]) => { if (here) setMore((m) => [...m, ...l]); };
    if (project.path) {
      void cairvio.cards(project.path).then((l) => { if (l.ok) add(l.cards.map((card) => ({ key: `c${card.number}`, icon: 'board', title: card.title, more: `Card #${card.number}`, go: () => { const s = sessions.find((x) => x.project === project.path && x.card === card.number); if (s) onSession(s.id); else onPlace('board'); } }))); }, () => undefined);
      void cairvio.docs.list(project.path).then((l) => add(l.map((d) => ({ key: `d${d.path}`, icon: 'docs', title: d.title, more: 'Page', go: () => onPage(d.path) }))), () => undefined);
    }
    return () => { here = false; };
  }, []);
  const all = useMemo((): Found[] => [
    ...sessions.map((s): Found => ({ key: `s${s.id}`, icon: 'talk', title: s.title, more: s.project === project.path ? 'Session' : `Session in ${projects.find((p) => p.path === s.project)?.name ?? 'another project'}`, go: () => onSession(s.id) })),
    ...(project.path ? MENUS.map(([to, icon, label]): Found => ({ key: `p${to}`, icon, title: label, more: 'Go to', go: () => onPlace(to) })) : []),
    ...projects.filter((p) => p.path !== project.path).map((p): Found => ({ key: `r${p.path}`, icon: 'app', title: p.name, more: 'Project', go: () => onProject(p.path) })),
    ...more,
  ], [sessions, project, projects, more]);
  const asked = words.trim().toLowerCase().replace(/^#(?=\d)/, 'card #').split(/\s+/).filter(Boolean);
  const found = all.filter((f) => { const t = `${f.title} ${f.more}`.toLowerCase(); return asked.every((w) => t.includes(w)); })
    .sort((a, b) => Number(b.title.toLowerCase().startsWith(asked[0] ?? '\n')) - Number(a.title.toLowerCase().startsWith(asked[0] ?? '\n'))).slice(0, 9);
  const go = (f: Found | undefined) => { if (f) { onClose(); f.go(); } };
  return (
    <dialog className="finder" ref={box} aria-label="Search" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <label><Icon name="search" /><input autoFocus value={words} placeholder="Find a session, card or page" aria-label="Find a session, card or page" role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={found[at] ? `f${at}` : undefined}
        onChange={(e) => { setWords(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % Math.max(found.length, 1)); }
          else if (e.key === 'Enter') { e.preventDefault(); go(found[at]); }
        }} /></label>
      <ul id="found" role="listbox">{found.map((f, i) => <li key={f.key} id={`f${i}`} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => go(f)}><Icon name={f.icon} /><span className="name">{f.title}</span><small>{f.more}</small></li>)}</ul>
      {!found.length && <p className="soft">Nothing here is called that.</p>}
    </dialog>
  );
}
