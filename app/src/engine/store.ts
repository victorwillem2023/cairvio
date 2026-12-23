import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Agent, PageCheck, Project, SessionInfo } from '../shared/types';

interface Saved { projects: string[]; sessions: SessionInfo[]; pages: Record<string, PageCheck & { text: string }>; aside: Record<string, Aside>; agent: Agent; /** Where the person puts new projects. */ newIn?: string }
type Aside = { kind: string; weight: number; at?: number };

/**
 * The program's own memory: which projects and sessions it knows. The work itself stays in the repo, on GitHub and in Claude
 * Code, so losing this file loses only the list.
 */
export class Store {
  private data: Saved = { projects: [], sessions: [], pages: {}, aside: {}, agent: 'claude' };

  constructor(private readonly file: string) {
    if (!existsSync(file)) return;
    try {
      const read = JSON.parse(readFileSync(file, 'utf8')) as Partial<Saved>;
      this.data = { projects: read.projects ?? [], sessions: read.sessions ?? [], pages: read.pages ?? {}, aside: read.aside ?? {}, agent: read.agent === 'codex' ? 'codex' : 'claude', ...(typeof read.newIn === 'string' ? { newIn: read.newIn } : {}) };
    } catch {
      renameSync(file, `${file}.unreadable`);
    }
  }

  get projects(): Project[] { return this.data.projects.filter((p) => existsSync(p)).map(projectAt); }
  get sessions(): SessionInfo[] { return this.data.sessions; }

  get agent(): Agent { return this.data.agent; }
  set agent(agent: Agent) { this.data.agent = agent; this.save(); }

  get newIn(): string | undefined { return this.data.newIn && existsSync(this.data.newIn) ? this.data.newIn : undefined; }
  set newIn(folder: string) { this.data.newIn = folder; this.save(); }

  /** The first one opens when the program starts. A linked repo goes last, so the project it belongs to stays first. */
  addProject(path: string, last = false): Project {
    const others = this.data.projects.filter((p) => p !== path);
    this.data.projects = last ? [...others, path] : [path, ...others];
    this.save();
    return projectAt(path);
  }

  addSession(s: SessionInfo) { this.data.sessions.unshift(s); this.save(); }

  /** What a page looked like beside the code, as long as the page still says the same. */
  page(project: string, path: string, mark: string): PageCheck | undefined {
    const known = this.data.pages[`${project}\n${path}`];
    return known?.text === mark ? { at: known.at, points: known.points } : undefined;
  }
  keepPage(project: string, path: string, mark: string, check: PageCheck) { this.data.pages[`${project}\n${path}`] = { ...check, text: mark }; this.save(); }

  /** What the person said "not now" to, with how bad it was then, so it stays quiet until it is clearly worse. */
  aside(project: string, part: string): Aside | undefined { return this.data.aside[`${project}\n${part}`]; }
  asides(project: string): { id: string; at: number }[] {
    return Object.entries(this.data.aside).flatMap(([key, a]) => (key.startsWith(`${project}\n`) && a.at ? [{ id: key.slice(project.length + 1), at: a.at }] : []));
  }
  lookNow(project: string, part: string) { delete this.data.aside[`${project}\n${part}`]; this.save(); }
  setAside(project: string, part: string, { kind, weight }: Aside) { this.data.aside[`${project}\n${part}`] = { kind, weight, at: Date.now() }; this.save(); }

  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const next = `${this.file}.next`;
    writeFileSync(next, JSON.stringify(this.data, null, 2));
    renameSync(next, this.file);
  }
}

/** Where each agent reads which stop points it has to follow. */
const STOPS: Record<Agent, string[]> = { claude: ['.claude', 'settings.json'], codex: ['.codex', 'hooks.json'] };
const stopsIn = (path: string, agent: Agent) => {
  try {
    const { hooks } = JSON.parse(readFileSync(join(path, ...STOPS[agent]), 'utf8')) as { hooks?: Record<string, { hooks?: { command?: unknown }[] }[]> };
    return (hooks?.PreToolUse ?? []).some((g) => g.hooks?.some((h) => typeof h.command === 'string' && h.command.includes('stop-points')));
  } catch { return false; }
};

export function projectAt(path: string): Project {
  const without = (['claude', 'codex'] as const).filter((a) => !stopsIn(path, a));
  return { path, name: basename(path), cairvio: without.length < 2, ...(without.length === 1 ? { without: without[0]! } : {}) };
}
