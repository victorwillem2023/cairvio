import type { Linked, Project, SessionInfo, SessionState, Start } from '../shared/types';
import { toChoose } from '../shared/again';
import { comingUp, waitsNote } from '../shared/followup';
import { nextBig } from '../shared/choices';
import { atQuestion, nextQuestion } from '../shared/starting';
import { isSettled, whereQuick } from '../shared/quick';
import logo from './brand/logo-small.svg';
import { Glanced } from './Glance';
import { Icon, type IconName } from './Icon';
import { Menu, type Item } from './Menu';
import { BEHIND } from './ProjectPage';
import { Turns } from './Turns';
import { inSight, note, waitElsewhere, waitWords } from './sight';
import { Waiting } from './Waiting';

const GROUPS: [title: string, states: SessionState[]][] = [
  ['Needs you', ['needs-you']],
  ['Working', ['working', 'waiting']],
  ['Earlier', ['quiet']],
];

/** So many closed sessions stand in the list. Search finds the others. */
const SHOWN = 8;

export function Mark({ state }: { state: SessionState }) {
  if (state === 'working') return <span className="spin" role="img" aria-label="Working" />;
  if (state === 'needs-you') return <span className="amber"><Icon name="alert" size={15} /></span>;
  if (state === 'waiting') return <span className="dim"><Icon name="clock" size={15} /></span>;
  return <span className="dot" />;
}

/** What the window shows while no session is open. */
export type Where = 'start' | 'board' | 'docs' | 'ideas' | 'brand' | 'architecture' | 'collection' | 'goes' | 'studio' | 'story' | 'characters' | 'sounds' | 'balance' | 'storm' | 'scripts' | 'allow' | 'settings' | 'project' | 'paint';

/** Every page of a project, to find by name. In the sidebar stand only the first ones; the rest is behind Project and the gear.
 * `made`: there as soon as the project is made; `planned`: once its first cards are there; `later`: once work has started; `found`: only by its name, in Search; `plugin`: while a plugin that brings it is on. */
export const MENUS: [Exclude<Where, 'start'>, IconName, string, 'made' | 'planned' | 'later' | 'found' | 'plugin'][] = [
  ['project', 'collection', 'Project', 'made'], ['board', 'board', 'What’s next', 'planned'], ['studio', 'studio', 'Studio', 'planned'], ['story', 'tale', 'Story', 'plugin'], ['characters', 'cast', 'Characters', 'plugin'], ['sounds', 'sound', 'Sounds', 'plugin'], ['balance', 'scales', 'Balance', 'plugin'], ['ideas', 'light', 'How it works', 'later'], ['paint', 'pen', 'Paint', 'later'], ['brand', 'pen', 'Brand', 'made'], ['architecture', 'shape', 'Architecture', 'later'],
  ['docs', 'docs', 'Docs', 'made'], ['collection', 'collection', 'Collection', 'later'], ['goes', 'goes', 'How it goes', 'later'], ['allow', 'lock', 'What it may do', 'later'], ['scripts', 'run', 'Scripts', 'made'], ['storm', 'start', 'Ideas', 'found'], ['settings', 'settings', 'Settings', 'made'],
];
/** The pages of a project that have something in them by now. `start`: as long as it isn't finished. */
export const placesIn = (project: Project, start?: Start, pages: string[] = []): Where[] => MENUS.filter(([to, , , from]) => (from === 'plugin' ? pages.includes(to) : start ? start.path && (from === 'made' || (from === 'planned' && isSettled(start))) : project.path && from !== 'found')).map(([to]) => to);

const whereIn = (s: Start, busy: boolean) => {
  if (s.quick) return s.doing ?? whereQuick(s.quick, busy);
  const q = nextQuestion(s);
  return s.doing ?? (q ? atQuestion(s, q) : toChoose(s).length ? 'What it builds on' : nextBig(s) ? 'A big choice' : !s.path ? (s.feel ? 'How it fits together' : 'The design you want') : !s.taste ? 'The look' : 'The first cards');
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
  /** The parts of other projects, with the folder of the one they stand under. */
  under: Record<string, string>;
  /** The whole group is open, not only one part of it. */
  whole: boolean;
  onWhole: () => void;
  sessions: SessionInfo[];
  openId: string | null;
  onProject: (path: string) => void;
  onAdd: () => void;
  onThrow: () => void;
  /** How many projects are in the bin. */
  binned: number;
  onBin: () => void;
  onOpen: (id: string | null) => void;
  /** Opens a page of the docs of a project. */
  onPage: (project: string, path: string) => void;
  /** Takes a session out of the list. */
  onShut: (id: string) => void;
  /** Permanently discards a closed session and cleans up its worktree and caches. */
  onDiscard?: (id: string) => void;
  place: Where;
  /** The pages that plugins bring here. */
  pages?: string[];
  onPlace: (place: Where) => void;
  onFind: () => void;
}

/** The group and what is under it. A press on a part shows only that one, a press on top shows everything again. */
function Tree({ linked, project, sessions, whole, onWhole, onLinked }: Pick<Props, 'linked' | 'project' | 'sessions' | 'whole' | 'onWhole' | 'onLinked'>) {
  return (
    <div className="tree" role="group" aria-label="The parts of this project">
      <button className="row" aria-current={whole} onClick={onWhole}><Icon name="shape" size={15} /><span className="name">Everything together</span></button>
      <ul>
        {linked.map((l) => {
          const mine = sessions.filter((s) => s.project === l.path && !s.closed);
          const n = mine.filter((s) => s.state === 'needs-you').length;
          const more = !l.path ? 'Not on this computer' : l.latest ? `${l.latest} is out` : l.root ? 'The app' : l.at;
          return (
            <li key={l.repo}>
              <button className="row" aria-current={!whole && l.path === project.path} disabled={!l.path} onClick={() => onLinked(l.repo)}>
                <span className="name">{l.name}{more && <small className={l.latest ? 'news' : ''}>{more}</small>}</span>
                {n > 0 ? <span className="amber count" role="img" aria-label={waitWords(n)} title={waitWords(n)}><Icon name="alert" size={14} />{n}</span> : mine.some((s) => s.state === 'working' || s.reviewing) && <Mark state="working" />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Sidebar({ projects, project, unmade, start, onStart, linked, onLinked, under, whole, onWhole, sessions, openId, onProject, onAdd, onThrow, binned, onBin, onOpen, onPage, onShut, onDiscard, place, pages, onPlace, onFind }: Props) {
  const letter = (name: string) => <span className="letter" aria-hidden="true">{name[0]?.toUpperCase()}</span>;
  const near = inSight(sessions, project.path, linked), seen = near.filter((s) => !s.closed), shut = near.filter((s) => s.closed).sort((a, b) => b.closed! - a.closed!);
  // what waits in another project is only said in this list, and a dot on its button says that there is something
  const waits = waitElsewhere(sessions, project.path, linked, under);
  /** The project on top of the open one: the list and its button name the group, and the tree under it the parts. */
  const top = linked.find((l) => l.root)?.path;
  const head = projects.find((p) => p.path === top) ?? project;
  const partsOf = (path: string) => projects.filter((p) => under[p.path] === path).length;
  const list: Item[] = [
    ...projects.filter((p) => p.path === head.path || (!linked.some((l) => l.path === p.path) && !projects.some((o) => o.path === under[p.path]))).map((p) => { const n = waits.get(p.path)?.length, parts = partsOf(p.path); return { value: p.path, label: p.name, hint: n ? waitWords(n) : parts ? `With ${parts} ${parts === 1 ? 'part' : 'parts'}` : p.path, waits: Boolean(n), mark: letter(p.name) }; }),
    // work in an engine can wait in a repo that was never opened here
    ...[...waits].filter(([path]) => !projects.some((p) => p.path === path)).map(([path, all]) => { const name = path.split(/[\\/]/).at(-1)!; return { value: `wait ${all[0]!.id}`, label: name, hint: waitWords(all.length), waits: true, mark: letter(name) }; }),
    ...unmade.map((u, i) => { const name = u.name || u.words.slice(0, 40); return { value: `new ${u.id}`, label: name, mark: letter(name), heading: i ? undefined : 'Not finished' }; }),
    { value: 'new ', label: 'Start a new project', mark: <Icon name="plus" />, apart: true, act: true },
    { value: 'open', label: 'Open another project', mark: <Icon name="folder" />, act: true },
    ...(project.path ? [{ value: 'throw', label: `Throw away ${project.name}`, mark: <Icon name="bin" />, apart: true, act: true }] : []),
    ...(binned ? [{ value: 'bin', label: 'Bin', hint: `${binned} ${binned === 1 ? 'project' : 'projects'}`, mark: <Icon name="undo" />, apart: !project.path, act: true }] : []),
  ];
  const row = (s: SessionInfo) => (
    <button className="row session" aria-current={s.id === openId} onClick={() => onOpen(s.id)}>
      <Mark state={s.closed ? 'quiet' : s.reviewing ? 'working' : s.state} />
      <span className="name" title={s.title}>{s.title}<small className={s.state === 'needs-you' && !s.closed ? 'amber' : ''}>{[s.project === project.path ? '' : (projects.find((p) => p.path === s.project) ?? linked.find((l) => l.path === s.project))?.name, note(s)].filter(Boolean).join(' · ')}</small></span>
    </button>
  );
  // menus appear once there is something in them
  const places = placesIn(project, start, pages);
  const at = openId !== null ? null : place === 'storm' ? 'board' : (BEHIND as readonly Where[]).includes(place) ? 'project' : place;
  return (
    <nav className="sidebar" aria-label="Sessions">
      <div className="brand"><img src={logo} alt="" width="22" height="24" /><span className="wordmark">CAIRVIO</span></div>
      <div className="project">
        <Menu label="Project" items={list} value={project.path ? head.path : `new ${start?.id ?? ''}`} find={projects.length >= 8 ? 'Find a project' : undefined}
          onPick={(value) => (value === 'open' ? onAdd() : value === 'throw' ? onThrow() : value === 'bin' ? onBin() : value.startsWith('new ') ? onStart(value.slice(4) || null) : value.startsWith('wait ') ? onOpen(value.slice(5)) : onProject(value))}>
          {letter(head.name)}<span className="name">{head.name}{linked.length > 1 && <small>{linked.length} parts{linked.some((l) => l.latest) && <i className="fresh" role="img" aria-label="A new version is out" title="A new version is out" />}</small>}</span>{waits.size > 0 && <i className="waits" role="img" aria-label="Something waits for you in another project" title="Something waits for you in another project" />}<Icon name="down" size={14} />
        </Menu>
        <button className="tool" aria-label="Search (Ctrl K)" title="Search (Ctrl K)" onClick={onFind}><Icon name="search" /></button>
        {places.includes('settings') && <button className="tool" aria-label="Settings" title="Settings" aria-pressed={at === 'settings'} onClick={() => onPlace('settings')}><Icon name="settings" /></button>}
      </div>
      {linked.length > 1 && <Tree {...{ linked, project, sessions, whole, onWhole, onLinked }} />}
      {start && <button className="row" aria-current={at === 'start'} onClick={() => onPlace('start')}><Icon name="start" /><span className="name">Start the project<small className={start.doing ? '' : 'amber'}>{whereIn(start, sessions.some((s) => s.first?.start === start.id && s.state === 'working'))}</small></span></button>}
      {MENUS.filter(([to]) => (to === 'board' || to === 'studio' || to === 'story' || to === 'characters' || to === 'sounds' || to === 'balance' || to === 'project') && places.includes(to)).map(([to, icon, label]) => <button key={to} className="row" aria-current={at === to} onClick={() => (to === 'board' ? onOpen(null) : onPlace(to))}><Icon name={icon} /><span className="name">{label}</span></button>)}
      {!places.length && <p className="dim menus">Menus appear once there is something in them.</p>}
      <Waiting sessions={sessions} near={near} onOpen={onOpen} />
      {GROUPS.map(([title, states]) => {
        const list = seen.filter((s) => states.includes(s.reviewing && s.state === 'quiet' ? 'working' : s.state)), coming = states.includes('working') ? comingUp(near) : [];
        return list.length + coming.length > 0 && (
          <section key={title}>
            <h2>{title}</h2>
            {list.map((s) => <div key={s.id} className="shuts">{row(s)}<button className="tool" aria-label={`Close “${s.title}”`} title="Close this session" onClick={() => onShut(s.id)}><Icon name="close" size={14} /></button></div>)}
            {coming.map(({ from, card }) => <button key={card.id} className="row session" title={`It starts by itself. Opens “${from.title}”, where you asked for it`} onClick={() => onOpen(from.id)}><Mark state="waiting" /><span className="name">{card.title}<small>{waitsNote(card.waits)}</small></span></button>)}
          </section>
        );
      })}
      {shut.length > 0 && (
        <details className="shut">
          <summary><Icon name="down" size={13} />Closed<span>{shut.length}</span></summary>
          {shut.slice(0, SHOWN).map((s) => <Glanced key={s.id} s={s} off={s.id === openId} onOpen={() => onOpen(s.id)} onPage={onPage} {...(onDiscard ? { onDiscard: () => onDiscard(s.id) } : {})}>{row(s)}</Glanced>)}
          {shut.length > SHOWN && <button className="row" onClick={onFind}><Icon name="search" size={15} /><span className="name">Find an older one</span></button>}
        </details>
      )}
      <Turns />
    </nav>
  );
}
