import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Project, SessionInfo } from '../shared/types';

interface Saved { projects: string[]; sessions: SessionInfo[] }

/**
 * The program's own memory: which projects and sessions it knows. The work itself stays in the repo, on GitHub and in Claude
 * Code, so losing this file loses only the list.
 */
export class Store {
  private data: Saved = { projects: [], sessions: [] };

  constructor(private readonly file: string) {
    if (!existsSync(file)) return;
    try {
      const read = JSON.parse(readFileSync(file, 'utf8')) as Partial<Saved>;
      this.data = { projects: read.projects ?? [], sessions: read.sessions ?? [] };
    } catch {
      renameSync(file, `${file}.unreadable`);
    }
  }

  get projects(): Project[] { return this.data.projects.filter((p) => existsSync(p)).map(projectAt); }
  get sessions(): SessionInfo[] { return this.data.sessions; }

  addProject(path: string): Project {
    this.data.projects = [path, ...this.data.projects.filter((p) => p !== path)];
    this.save();
    return projectAt(path);
  }

  addSession(s: SessionInfo) { this.data.sessions.unshift(s); this.save(); }

  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const next = `${this.file}.next`;
    writeFileSync(next, JSON.stringify(this.data, null, 2));
    renameSync(next, this.file);
  }
}

export function projectAt(path: string): Project {
  let cairvio = false;
  try { cairvio = readFileSync(join(path, '.claude', 'settings.json'), 'utf8').includes('stop-points'); } catch { /* no settings: no stop points */ }
  return { path, name: basename(path), cairvio };
}
