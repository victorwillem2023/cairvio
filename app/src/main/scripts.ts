import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { folderOf, git } from '../engine/changes';
import { keptIn, sortOut, type Keeper } from '../engine/reuse';
import { launch, type Running } from '../engine/running';
import { commandOf, scriptsHint, scriptsOf, usedIn, wordsOf } from '../engine/scripts';
import type { Session, Tools } from '../engine/session';
import type { Handy, Script, ScriptRun } from '../shared/types';
import { saveFile } from '../engine/save';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Known { used: Record<string, NonNullable<Script['last']>>; refused: { ids: string[]; names: string[] } }

/** When a script was used last, and what the person didn't want to keep. It is about this computer, so it stays out of the project. */
export class ScriptShelf {
  constructor(private readonly folder: string) {}
  private file(project: string) { return join(this.folder, `${createHash('sha256').update(project).digest('hex').slice(0, 16)}.json`); }
  get(project: string): Known {
    try { const k = JSON.parse(readFileSync(this.file(project), 'utf8')) as Partial<Known>; return { used: k.used ?? {}, refused: { ids: k.refused?.ids ?? [], names: k.refused?.names ?? [] } }; } catch { return { used: {}, refused: { ids: [], names: [] } }; }
  }
  private keep(project: string, known: Known) {
    mkdirSync(this.folder, { recursive: true });
    const file = this.file(project);
    saveFile(file, JSON.stringify(known));
  }
  used(project: string, ids: string[], by: 'you' | 'agent') { if (!ids.length) return; const k = this.get(project); this.keep(project, { ...k, used: { ...k.used, ...Object.fromEntries(ids.map((id) => [id, { at: Date.now(), by }])) } }); }
  refuse(project: string, list: { id: string; name: string }[]) { const k = this.get(project); this.keep(project, { ...k, refused: { ids: [...k.refused.ids, ...list.map((h) => h.id)].slice(-200), names: [...k.refused.names, ...list.map((h) => h.name)].slice(-100) } }); }
}

/** What a session needs for the project's scripts. `also`: what else an agent should know of that is there already. */
export const scriptTools = (shelf: ScriptShelf, notes: string, keeper: Keeper, also: (project: string) => string = () => '', found?: (project: string, h: Handy, file: string) => void): NonNullable<Tools['scripts']> => ({
  ...(found ? { found: (project, session, h) => found(project, h, join(notes, session, h.file)) } : {}),
  hint: (project) => [scriptsHint(project), also(project)].filter(Boolean).join('\n\n'),
  used: (project, commands) => shelf.used(project, usedIn(project, commands), 'agent'),
  sort: async (project, topic, session, found) => {
    const folder = await folderOf(project, topic);
    return folder ? sortOut({ project, folder, found, refused: shelf.get(project).refused, notes: join(notes, session) }, keeper) : { list: [], read: false };
  },
  refuse: (project, list) => shelf.refuse(project, list),
  kept: async (project, topic) => { const folder = await folderOf(project, topic); return folder ? keptIn(project, folder) : []; },
});

const MOST = 60_000;
interface Needs { shelf: ScriptShelf; known: (project: string) => string; mayChange: (project: string) => string; env: () => NodeJS.ProcessEnv; tell: (now: { project: string; id: string; run: ScriptRun }) => void; sessionOf: (id: string) => Session }

/** The project's scripts, run by the person's own press. The answer stops everything that still runs, or only that of one project. */
export function handleScripts(handle: Handle, { shelf, known, mayChange, env, tell, sessionOf }: Needs): (project?: string) => void {
  const runs = new Map<string, { run: ScriptRun; going?: Running; stopped?: true }>();
  const key = (project: string, id: string) => `${project}\n${id}`;
  const list = (project: string): Script[] => {
    const { used } = shelf.get(project);
    return scriptsOf(project).map((s) => { const last = used[s.id], run = runs.get(key(project, s.id))?.run; return { ...s, ...(last ? { last } : {}), ...(run ? { run } : {}) }; });
  };
  const changed = (project: string) => git(project, ['status', '--porcelain']).then((t) => new Set(t.split('\n').filter(Boolean)), () => new Set<string>());

  handle('scripts', (project: string) => list(known(project)));
  handle('script-run', async (project: string, id: string, typed: string, sure: unknown) => {
    mayChange(project);
    const s = scriptsOf(project).find((x) => x.id === id);
    if (!s) throw Error('This script isn’t in your project anymore. Open the page again.');
    const asked = Array.isArray(sure) ? sure : [];
    // an agent can have changed it since the page was drawn: a yes is only for what stood there
    if (s.risks.some((r) => !asked.includes(r))) throw Error(asked.length ? 'It changed meanwhile, and does something else now. Look at it again before you say yes.' : 'Say first that it may do that.');
    const at = key(project, id);
    if (runs.get(at)?.run.state === 'busy') throw Error('It is running already.');
    const command = commandOf(id, wordsOf(String(typed)));
    const now: { run: ScriptRun; going?: Running; stopped?: true } = { run: { state: 'busy', out: '' } };
    runs.set(at, now);
    let soon: ReturnType<typeof setTimeout> | undefined;
    const say = () => { clearTimeout(soon); soon = undefined; tell({ project, id, run: now.run }); };
    say();
    const before = await changed(project);
    try { shelf.used(project, [id], 'you'); } catch { /* only when it was used last is missing then */ }
    let going: Running;
    try { going = now.going = launch(command, project, env(), (t) => { now.run = { ...now.run, out: (now.run.out + t).slice(-MOST) }; soon ??= setTimeout(say, 80); }); } catch (e) {
      now.run = { state: 'failed', out: `${e instanceof Error ? e.message : String(e)}\n` };
      say();
      return;
    }
    if (now.stopped) going.stop();
    void going.done.then(async ({ code, why }) => {
      const after = await changed(project);
      const n = [...after].filter((l) => !before.has(l)).length + [...before].filter((l) => !after.has(l)).length;
      now.run = { state: now.stopped ? 'stopped' : code === 0 ? 'ok' : 'failed', out: why ? `${now.run.out}${why}\n` : now.run.out, ...(n ? { changed: n } : {}) };
      say();
    });
  });
  handle('script-stop', (project: string, id: string) => { const now = runs.get(key(project, id)); if (now?.run.state === 'busy') { now.stopped = true; now.going?.stop(); } });
  handle('script-choose', (session: string, ids: unknown, choice: unknown) => { if (Array.isArray(ids) && (choice === 'keep' || choice === 'no' || choice === 'clear')) sessionOf(session).keepScripts(ids.map(String), choice); });
  return (project) => { for (const [at, now] of runs) if (now.run.state === 'busy' && (project === undefined || at.startsWith(`${project}\n`))) { now.stopped = true; now.going?.stop(); } };
}
