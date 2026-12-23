import type { Linked, Project, SessionInfo, SessionState, Start } from '../shared/types';
import { nextQuestion, QUESTIONS } from '../shared/starting';
import { Icon, type IconName } from './Icon';

const GROUPS: [title: string, states: SessionState[]][] = [
  ['Needs you', ['needs-you']],
  ['Working', ['working', 'waiting']],
  ['Earlier', ['quiet']],
];

const STAGE = { plan: 'Plan approved', build: 'Building', check: 'Checked', commit: 'Committed', push: 'On GitHub' } as const;

function note(s: SessionInfo): string {
  if (s.state === 'waiting') return 'Waits for your plan';
  const at = s.stages.at(-1);
  return at ? STAGE[at] : s.state === 'working' ? 'Making a plan' : '';
}

export function Mark({ state }: { state: SessionState }) {
  if (state === 'working') return <span className="spin" role="img" aria-label="Working" />;
  if (state === 'needs-you') return <span className="amber"><Icon name="alert" size={15} /></span>;
  if (state === 'waiting') return <span className="dim"><Icon name="clock" size={15} /></span>;
  return <span className="dot" />;
}

/** What the window shows while no session is open. */
export type Where = 'start' | 'board' | 'docs' | 'architecture' | 'collection' | 'studio' | 'settings';

/** `made`: there as soon as the project is made; `planned`: once its first cards are there; `later`: once work has started. */
export const MENUS: [Exclude<Where, 'start'>, IconName, string, 'made' | 'planned' | 'later'][] = [
  ['board', 'board', 'What’s next', 'planned'], ['studio', 'studio', 'Studio', 'planned'], ['architecture', 'shape', 'Architecture', 'later'],
  ['docs', 'docs', 'Docs', 'made'], ['collection', 'collection', 'Collection', 'later'], ['settings', 'settings', 'Settings', 'made'],
];

const whereIn = (s: Start) => {
  const q = nextQuestion(s);
  return s.doing ?? (q ? `Question ${QUESTIONS.indexOf(q) + 1} of ${QUESTIONS.length}` : !s.path ? 'How it fits together' : !s.taste ? 'The look' : 'The first cards');
};

interface Props {
  projects: Project[];
  /** The one that is open; without a path it isn't made yet. */
  project: Project;
  /** New projects that aren't made yet. */
  unmade: Start[];
  /** The start of this project, as long as it isn't finished. */
  start?: Start | undefined;
  onStart: (id: string | null) => void;
  /** The project with the repos it is built on. */
  linked: Linked[];
  onLinked: (repo: string) => void;
  sessions: SessionInfo[];
  openId: string | null;
  onProject: (path: string) => void;
  onAdd: () => void;
  onOpen: (id: string | null) => void;
  place: Where;
  onPlace: (place: Where) => void;
  onFind: () => void;
}

export function Sidebar({ projects, project, unmade, start, onStart, linked, onLinked, sessions, openId, onProject, onAdd, onOpen, place, onPlace, onFind }: Props) {
  // menus appear once there is something in them
  const menus = MENUS.filter(([, , , from]) => (start ? start.path && (from === 'made' || (from === 'planned' && start.taste)) : project.path));
  return (
    <nav className="sidebar" aria-label="Sessions">
      <div className="project">
        <span className="letter" aria-hidden="true">{project.name[0]?.toUpperCase()}</span>
        <select aria-label="Project" value={project.path || `new ${start?.id ?? ''}`} onChange={({ target: { value } }) => (value === 'open' ? onAdd() : value.startsWith('new ') ? onStart(value.slice(4) || null) : onProject(value))}>
          {projects.map((p) => <option key={p.path} value={p.path}>{p.name}</option>)}
          {unmade.map((u) => <option key={u.id} value={`new ${u.id}`}>New: {u.name || u.words.slice(0, 40)}</option>)}
          <option value="new ">Start a new project…</option>
          <option value="open">Open another project…</option>
        </select>
      </div>
      {linked.length > 0 && (
        <ul className="family" aria-label="Repos that belong together">
          {linked.map((l) => (
            <li key={l.repo}>
              <button className="row" aria-current={l.path === project.path} disabled={!l.path} title={l.path ? undefined : 'Not on this computer'} onClick={() => { if (l.path !== project.path) onLinked(l.repo); }}>
                <span className="name">{l.name}</span>{l.latest ? <span className="tag fresh">{l.latest} is out</span> : l.at && <span className="dim">{l.at}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="row seek" onClick={onFind}><Icon name="search" /><span className="name">Search</span><kbd>Ctrl K</kbd></button>
      {start && <button className="row" aria-current={openId === null && place === 'start'} onClick={() => onPlace('start')}><Icon name="start" /><span className="name">Start the project<small className={start.doing ? '' : 'amber'}>{whereIn(start)}</small></span></button>}
      {menus.map(([to, icon, label]) => <button key={to} className="row" aria-current={openId === null && place === to} onClick={() => (to === 'board' ? onOpen(null) : onPlace(to))}><Icon name={icon} /><span className="name">{label}</span></button>)}
      {!menus.length && <p className="dim menus">Menus appear once there is something in them.</p>}
      {GROUPS.map(([title, states]) => {
        // a session that needs you is shown from every project, the rest from this one and the repos that belong with it
        const list = sessions.filter((s) => states.includes(s.state) && (s.project === project.path || s.state === 'needs-you' || linked.some((l) => l.path === s.project)));
        return list.length > 0 && (
          <section key={title}>
            <h2>{title}</h2>
            {list.map((s) => (
              <button key={s.id} className="row session" aria-current={s.id === openId} onClick={() => onOpen(s.id)}>
                <Mark state={s.state} />
                <span className="name">{s.title}<small className={s.state === 'needs-you' ? 'amber' : ''}>{[s.project === project.path ? '' : projects.find((p) => p.path === s.project)?.name, note(s)].filter(Boolean).join(' · ')}</small></span>
              </button>
            ))}
          </section>
        );
      })}
    </nav>
  );
}
