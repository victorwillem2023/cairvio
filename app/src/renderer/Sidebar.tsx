import type { Linked, Project, SessionInfo, SessionState, Start } from '../shared/types';
import { nextQuestion, QUESTIONS } from '../shared/starting';
import logo from './brand/logo-small.svg';
import { Icon, type IconName } from './Icon';
import { Menu, type Item } from './Menu';
import { BEHIND } from './ProjectPage';
import { inSight, waitElsewhere, waitWords } from './sight';

const GROUPS: [title: string, states: SessionState[]][] = [
  ['Needs you', ['needs-you']],
  ['Working', ['working', 'waiting']],
  ['Earlier', ['quiet']],
];

const STAGE = { plan: 'Plan approved', build: 'Building', check: 'Checked', commit: 'Committed', push: 'On GitHub' } as const;

function note(s: SessionInfo): string {
  if (s.spike && s.state !== 'waiting') return s.spike.end === 'built' ? 'Being built' : s.spike.end === 'dropped' ? 'Tried, not built' : s.spike.end ? 'Tried' : s.spike.note ? 'You decide' : 'Trying an idea';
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
export type Where = 'start' | 'board' | 'docs' | 'ideas' | 'architecture' | 'collection' | 'goes' | 'studio' | 'storm' | 'scripts' | 'allow' | 'settings' | 'project';

/** Every page of a project, to find by name. In the sidebar stand only the first ones; the rest is behind Project and the gear.
 * `made`: there as soon as the project is made; `planned`: once its first cards are there; `later`: once work has started; `found`: only by its name, in Search. */
export const MENUS: [Exclude<Where, 'start'>, IconName, string, 'made' | 'planned' | 'later' | 'found'][] = [
  ['board', 'board', 'What’s next', 'planned'], ['studio', 'studio', 'Studio', 'planned'], ['project', 'collection', 'Project', 'made'], ['ideas', 'light', 'How it works', 'later'], ['architecture', 'shape', 'Architecture', 'later'],
  ['docs', 'docs', 'Docs', 'made'], ['collection', 'collection', 'Collection', 'later'], ['goes', 'goes', 'How it goes', 'later'], ['allow', 'lock', 'What it may do', 'later'], ['scripts', 'run', 'Scripts', 'made'], ['storm', 'start', 'Ideas', 'found'], ['settings', 'settings', 'Settings', 'made'],
];
/** The pages of a project that have something in them by now. `start`: as long as it isn't finished. */
export const placesIn = (project: Project, start?: Start): Where[] => MENUS.filter(([, , , from]) => (start ? start.path && (from === 'made' || (from === 'planned' && start.taste)) : project.path && from !== 'found')).map(([to]) => to);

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
  /** Change Cairvio itself while it is open. */
  onOwn: () => void;
}

export function Sidebar({ projects, project, unmade, start, onStart, linked, onLinked, sessions, openId, onProject, onAdd, onOpen, place, onPlace, onFind, onOwn }: Props) {
  const letter = (name: string) => <span className="letter" aria-hidden="true">{name[0]?.toUpperCase()}</span>;
  const seen = inSight(sessions, project.path, linked);
  // what waits in another project is only said in this list, and a dot on its button says that there is something
  const waits = waitElsewhere(sessions, project.path, linked);
  const list: Item[] = [
    ...projects.filter((p) => p.path === project.path || !linked.some((l) => l.path === p.path)).map((p) => { const n = waits.get(p.path)?.length; return { value: p.path, label: p.name, hint: n ? waitWords(n) : p.path, waits: Boolean(n), mark: letter(p.name) }; }),
    // work in an engine can wait in a repo that was never opened here
    ...[...waits].filter(([path]) => !projects.some((p) => p.path === path)).map(([path, all]) => { const name = path.split(/[\\/]/).at(-1)!; return { value: `wait ${all[0]!.id}`, label: name, hint: waitWords(all.length), waits: true, mark: letter(name) }; }),
    ...linked.filter((l) => l.path !== project.path).map((l, i) => ({ value: `repo ${l.repo}`, label: l.name, mark: letter(l.name), off: !l.path, heading: i ? undefined : 'Belongs with this one', hint: l.latest ? `${l.latest} is out` : l.path ? l.at : 'Not on this computer', fresh: Boolean(l.latest) })),
    ...unmade.map((u, i) => { const name = u.name || u.words.slice(0, 40); return { value: `new ${u.id}`, label: name, mark: letter(name), heading: i ? undefined : 'Not finished' }; }),
    { value: 'new ', label: 'Start a new project', mark: <Icon name="plus" />, apart: true, act: true },
    { value: 'open', label: 'Open another project', mark: <Icon name="folder" />, act: true },
  ];
  // menus appear once there is something in them
  const places = placesIn(project, start);
  const at = openId !== null ? null : place === 'storm' ? 'board' : (BEHIND as readonly Where[]).includes(place) ? 'project' : place;
  return (
    <nav className="sidebar" aria-label="Sessions">
      <div className="brand"><img src={logo} alt="" width="22" height="24" /><span className="wordmark">CAIRVIO</span></div>
      <div className="project">
        <Menu label="Project" items={list} value={project.path || `new ${start?.id ?? ''}`} find={projects.length >= 8 ? 'Find a project' : undefined}
          onPick={(value) => (value === 'open' ? onAdd() : value.startsWith('new ') ? onStart(value.slice(4) || null) : value.startsWith('repo ') ? onLinked(value.slice(5)) : value.startsWith('wait ') ? onOpen(value.slice(5)) : onProject(value))}>
          {letter(project.name)}<span className="name">{project.name}{linked.length > 1 && <small>{linked.length} repos{linked.some((l) => l.latest) && <i className="fresh" role="img" aria-label="A new version is out" title="A new version is out" />}</small>}</span>{waits.size > 0 && <i className="waits" role="img" aria-label="Something waits for you in another project" title="Something waits for you in another project" />}<Icon name="down" size={14} />
        </Menu>
        <button className="tool" aria-label="Search (Ctrl K)" title="Search (Ctrl K)" onClick={onFind}><Icon name="search" /></button>
        {places.includes('settings') && <button className="tool" aria-label="Settings" title="Settings" aria-pressed={at === 'settings'} onClick={() => onPlace('settings')}><Icon name="settings" /></button>}
      </div>
      {start && <button className="row" aria-current={at === 'start'} onClick={() => onPlace('start')}><Icon name="start" /><span className="name">Start the project<small className={start.doing ? '' : 'amber'}>{whereIn(start)}</small></span></button>}
      {MENUS.filter(([to]) => (to === 'board' || to === 'studio' || to === 'project') && places.includes(to)).map(([to, icon, label]) => <button key={to} className="row" aria-current={at === to} onClick={() => (to === 'board' ? onOpen(null) : onPlace(to))}><Icon name={icon} /><span className="name">{label}</span></button>)}
      {!places.length && <p className="dim menus">Menus appear once there is something in them.</p>}
      {GROUPS.map(([title, states]) => {
        const list = seen.filter((s) => states.includes(s.state));
        return list.length > 0 && (
          <section key={title}>
            <h2>{title}</h2>
            {list.map((s) => (
              <button key={s.id} className="row session" aria-current={s.id === openId} onClick={() => onOpen(s.id)}>
                <Mark state={s.state} />
                <span className="name">{s.title}<small className={s.state === 'needs-you' ? 'amber' : ''}>{[s.project === project.path ? '' : (projects.find((p) => p.path === s.project) ?? linked.find((l) => l.path === s.project))?.name, note(s)].filter(Boolean).join(' · ')}</small></span>
              </button>
            ))}
          </section>
        );
      })}
      <button className="row own" title="Change this program while it is open" onClick={onOwn}><Icon name="change" /><span className="name">Change Cairvio</span></button>
    </nav>
  );
}
