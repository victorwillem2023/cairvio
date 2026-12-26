import { useEffect, useMemo, useRef, useState } from 'react';
import type { Linked, Project, SessionInfo } from '../shared/types';
import { ask, errandsFor, SKILLS, type Skill } from '../shared/skills';
import { Icon, type IconName } from './Icon';
import { MENUS, type Where } from './Sidebar';
import { inSight } from './sight';

const { cairvio } = window;
const FIRST = ['next', 'idea', 'debug', 'advise', 'docs'];
interface Found { key: string; icon: IconName; title: string; more: string; go: () => void; /** It asks something first. */ stays?: boolean }

/** Everything of the project by name: sessions, cards, pages and places. Of the other projects only their names. Opens with Ctrl K. */
export function Find({ project, projects, linked, sessions, pages, onClose, onSession, onPlace, onPage, onProject }: {
  project: Project; projects: Project[]; linked: Linked[]; sessions: SessionInfo[]; pages: string[]; onClose: () => void; onSession: (id: string) => void; onPlace: (p: Where) => void; onPage: (path: string) => void; onProject: (path: string) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [words, setWords] = useState('');
  const [at, setAt] = useState(0);
  const [more, setMore] = useState<Found[]>([]);
  /** The skill that waits for its words, typed in the same field. */
  const [waits, setWaits] = useState<Skill | null>(null);
  const start = (s: Skill, said?: string) => { onClose(); void cairvio.begin({ project: project.path, ...ask(s.name, said) }).then(onSession); };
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
    ...inSight(sessions, project.path, linked).sort((a, b) => Number(Boolean(a.closed)) - Number(Boolean(b.closed))).map((s): Found => ({ key: `s${s.id}`, icon: 'talk', title: s.title, more: s.project === project.path ? (s.closed ? 'Closed session' : 'Session') : `${s.closed ? 'Closed session' : 'Session'} in ${linked.find((l) => l.path === s.project)?.name}`, go: () => onSession(s.id) })),
    ...(project.path ? MENUS.filter(([to, , , from]) => from !== 'plugin' || pages.includes(to)).map(([to, icon, label]): Found => ({ key: `p${to}`, icon, title: label, more: 'Go to', go: () => onPlace(to) })) : []),
    ...projects.filter((p) => p.path !== project.path).map((p): Found => ({ key: `r${p.path}`, icon: 'app', title: p.name, more: 'Project', go: () => onProject(p.path) })),
    ...more,
    ...(project.path && project.cairvio ? SKILLS.map((s): Found => ({ key: `k${s.name}`, icon: 'start', title: s.about, more: 'Your agent does it', stays: Boolean(s.needs), go: () => { if (s.needs) { setWaits(s); setWords(''); setAt(0); field.current?.focus(); } else start(s); } })) : []),
    ...(project.path && project.cairvio ? errandsFor(project).map((e): Found => ({ key: `e${e.about}`, icon: 'start', title: e.about, more: 'Your agent does it', go: () => void cairvio.begin({ project: project.path, text: e.text, title: e.about }).then(onSession) })) : []),
  ], [sessions, project, projects, linked, more, pages]);
  const asked = words.trim().toLowerCase().replace(/^#(?=\d)/, 'card #').split(/\s+/).filter(Boolean);
  // before the first letter: where you were, and what can be done from here
  const first = [...all.filter((f) => f.key.startsWith('s')).slice(0, 4), ...FIRST.flatMap((n) => all.filter((f) => f.key === `k${n}`))];
  const found = waits ? [] : !asked.length && first.length > 4 ? first : all.filter((f) => { const t = `${f.title} ${f.more}`.toLowerCase(); return asked.every((w) => t.includes(w)); })
    .sort((a, b) => Number(b.title.toLowerCase().startsWith(asked[0] ?? '\n')) - Number(a.title.toLowerCase().startsWith(asked[0] ?? '\n'))).slice(0, 9);
  const go = (f: Found | undefined) => { if (f) { if (!f.stays) onClose(); f.go(); } };
  return (
    <dialog className="finder" ref={box} aria-label="Search" onCancel={(e) => { e.preventDefault(); if (waits) { setWaits(null); setWords(''); } else onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <label><Icon name="search" /><input ref={field} autoFocus value={words} placeholder={waits?.needs ?? 'Find a session, card or page, or something to do'} aria-label={waits ? `${waits.about}: ${waits.needs}` : 'Find a session, card or page, or something to do'} role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={found[at] ? `f${at}` : undefined}
        onChange={(e) => { setWords(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % Math.max(found.length, 1)); }
          else if (e.key === 'Enter') { e.preventDefault(); if (!waits) go(found[at]); else if (words.trim()) start(waits, words); }
        }} /></label>
      <ul id="found" role="listbox">{found.map((f, i) => <li key={f.key} id={`f${i}`} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => go(f)}><Icon name={f.icon} /><span className="name">{f.title}</span><small>{f.more}</small></li>)}</ul>
      {waits ? <p className="soft">{waits.about}. Enter starts it, Esc goes back.</p> : !found.length && <p className="soft">Nothing here is called that.</p>}
    </dialog>
  );
}
