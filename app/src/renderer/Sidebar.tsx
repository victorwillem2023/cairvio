import type { Project, SessionInfo, SessionState } from '../shared/types';
import { Icon } from './Icon';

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

interface Props {
  projects: Project[];
  project: Project;
  sessions: SessionInfo[];
  openId: string | null;
  onProject: (path: string) => void;
  onAdd: () => void;
  onOpen: (id: string | null) => void;
}

export function Sidebar({ projects, project, sessions, openId, onProject, onAdd, onOpen }: Props) {
  return (
    <nav className="sidebar" aria-label="Sessions">
      <div className="project">
        <span className="letter" aria-hidden="true">{project.name[0]?.toUpperCase()}</span>
        <select aria-label="Project" value={project.path} onChange={(e) => (e.target.value ? onProject(e.target.value) : onAdd())}>
          {projects.map((p) => <option key={p.path} value={p.path}>{p.name}</option>)}
          <option value="">Open another project…</option>
        </select>
      </div>
      <button className="row" aria-current={openId === null} onClick={() => onOpen(null)}><Icon name="board" /><span className="name">What’s next</span></button>
      {GROUPS.map(([title, states]) => {
        const list = sessions.filter((s) => states.includes(s.state));
        return list.length > 0 && (
          <section key={title}>
            <h2>{title}</h2>
            {list.map((s) => (
              <button key={s.id} className="row session" aria-current={s.id === openId} onClick={() => onOpen(s.id)}>
                <Mark state={s.state} />
                <span className="name">{s.title}<small className={s.state === 'needs-you' ? 'amber' : ''}>{note(s)}</small></span>
              </button>
            ))}
          </section>
        );
      })}
    </nav>
  );
}
