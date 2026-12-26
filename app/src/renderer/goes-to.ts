import type { Project, SessionInfo } from '../shared/types';
import { PAGES, type Page } from './settings/pages';
import type { Where } from './Sidebar';
import type { GoesTo } from './useOrders';

interface Use { project: Project; projects: Project[]; sessions: SessionInfo[]; onSettings: (page: Page) => void; onSession: (id: string) => void; onProject: (path: string) => void }
/** Where somebody can ask to go, besides the pages of the project: a page of the settings, a session, another project. */
export const goesTo = ({ project, projects, sessions, onSettings, onSession, onProject }: Use): GoesTo[] => [
  ...PAGES.map(({ id, name }): GoesTo => ({ id: `settings ${id}`, ...(id === 'general' ? { name: 'Settings', also: ['general settings'] } : { name: `${name} settings`, also: [`settings of ${name}`, `settings for ${name}`] }), go: () => onSettings(id) })),
  ...sessions.filter((s) => !s.closed).map((s): GoesTo => ({ id: `session ${s.id}`, name: s.title, also: [`${s.title} session`], go: () => onSession(s.id) })),
  ...projects.filter((p) => p.path && p.path !== project.path).map((p): GoesTo => ({ id: `in ${p.path}`, name: p.name, also: [`${p.name} project`], go: () => onProject(p.path) })),
];

/** Where the person stands now, and how to come back to it. */
export const placeNow = ({ openId, place, settingsAt, onPlace, onSettings, onSession }: { openId: string | null; place: Where; settingsAt: Page; onPlace: (to: Where) => void; onSettings: (page: Page) => void; onSession: (id: string) => void }): GoesTo => (
  openId ? { id: `session ${openId}`, name: '', go: () => onSession(openId) }
    : place === 'settings' ? { id: `settings ${settingsAt}`, name: '', go: () => onSettings(settingsAt) }
      : { id: place, name: '', go: () => onPlace(place) }
);
