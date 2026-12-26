import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { AGENTS } from '../shared/agents';
import { buttonSaid } from '../shared/plain';
import type { Agent, Backup, Effort, Model, PageCheck, Plans, Project, SessionInfo } from '../shared/types';
import { stopsHere } from './antigravity';
import { stopsOpenCode } from './opencode';
import { keepCopy, readOrCopy, type Damaged } from './last-good';
import { held, saveFile, saveFileAsync } from './save';

interface Saved { /** Since a session says itself that its model was picked by hand. */ hands?: true; projects: string[]; sessions: SessionInfo[]; pages: Record<string, PageCheck & { text: string }>; aside: Record<string, Aside>; agent: Agent; /** Agents ask before each step. */ asks?: true; /** Cairvio doesn't look for things to use again by itself. */ still?: true; /** Don't float the Working together list on external programs. */ noOverlay?: true; models?: Partial<Record<Agent, Model[]>>; wants?: Partial<Record<Agent, string>>; efforts?: Partial<Record<Agent, Effort>>; /** Where the person puts new projects. */ newIn?: string; /** What the person pays for, as they said. */ plans?: Plans; /** Programs of others the person said no to. */ without?: string[]; backup?: Backup; bin?: InBin[] }
/** A project the person threw away. `files`: its folder goes too, once its time is up. `beside`: the folders of its sessions, kept once the project itself went. `off`: its time is up and Cairvio's files are out of it; it is only known still, so opening the folder brings its sessions back. `born`: when its git was made, to know it from another project in the same place. `why`: what kept it from going. */
export interface InBin { path: string; at: number; files: boolean; off?: true; beside?: string[]; /** When it was thrown away, if its time began again later. */ since?: number; born: number; why?: string }
/** A file that is held this long isn't free in a moment, and closing Cairvio would lose what wasn't written. */
const SAID = 15_000;
/** Its own model: in the middle of building something the one it had before. */
const own = (s: SessionInfo) => (s.moved ? s.moved.from : s.wants);
/** Earlier a session didn't say who picked its model. One that differs from the model for new work counts as picked by hand, so that nobody's own choice is changed. */
const picked = (s: SessionInfo, wants: Saved['wants']): SessionInfo => ((s.agent ?? 'claude') === 'claude' && own(s) && !s.byHand && own(s) !== wants?.claude ? { ...s, byHand: true } : s);
/** Fails on a text that is no list. */
function readList(text: string): Saved {
  const read = JSON.parse(text) as Partial<Saved>;
  return { hands: true, projects: read.projects ?? [], sessions: (read.sessions ?? []).map((s) => (read.hands ? named(s) : picked(named(s), read.wants))), pages: read.pages ?? {}, aside: read.aside ?? {}, agent: AGENTS.find((a) => a === read.agent) ?? 'claude', ...(read.asks ? { asks: true } : {}), ...(read.still ? { still: true } : {}), ...(read.noOverlay ? { noOverlay: true } : {}), ...(read.models ? { models: read.models } : {}), ...(read.wants ? { wants: read.wants } : {}), ...(read.efforts ? { efforts: read.efforts } : {}), ...(read.plans && typeof read.plans === 'object' ? { plans: read.plans } : {}), ...(typeof read.newIn === 'string' ? { newIn: read.newIn } : {}), ...(Array.isArray(read.without) ? { without: read.without } : {}), ...(read.backup ? { backup: read.backup } : {}), ...(Array.isArray(read.bin) ? { bin: read.bin } : {}) };
}
/** An older list knows less than what happened since. So nothing in the bin goes before its full time is over again, and no session goes on by itself. */
const fromCopy = (old: Saved): Saved => ({
  ...old,
  ...(old.bin ? { bin: old.bin.map((b) => (b.off ? b : { ...b, since: b.since ?? b.at, at: Date.now() })) } : {}),
  sessions: old.sessions.map((s) => (s.wakeAt && s.state === 'waiting' ? { ...s, state: 'needs-you' } : s)),
});
/** How long projectAt() metadata is cached per path to avoid repeated sync file reads across all projects. */
const PROJECT_TTL = 5_000;
type Aside = { kind: string; weight: number; at?: number };

/**
 * The program's own memory: which projects and sessions it knows. The work itself stays in the repo, on GitHub and in Claude
 * Code, so losing this file loses only the list.
 */
export class Store {
  private data: Saved = { hands: true, projects: [], sessions: [], pages: {}, aside: {}, agent: 'claude' };
  private projectCache = new Map<string, { at: number; project: Project }>();

  /** `unsaved`: hears the file that stays shut, and nothing once it is written. */
  constructor(private readonly file: string, private readonly unsaved: (file: string) => void = () => undefined) {
    const { data, damaged } = readOrCopy(file, readList);
    if (data) this.data = damaged ? fromCopy(data) : data;
    // the damaged one lies elsewhere now, so what counts is written at once
    if (damaged) { this.damaged = damaged; this.save(); }
  }
  /** The list couldn't be read when Cairvio started. */
  readonly damaged: Damaged | undefined;

  get projects(): Project[] {
    const now = Date.now();
    const out: Project[] = [];
    for (const p of this.data.projects) {
      if (this.thrown(p)) continue;
      if (!existsSync(p)) { this.projectCache.delete(p); continue; }
      const hit = this.projectCache.get(p);
      if (hit && now - hit.at < PROJECT_TTL) { out.push(hit.project); continue; }
      const project = projectAt(p);
      this.projectCache.set(p, { at: now, project });
      out.push(project);
    }
    return out;
  }
  /** Non-thrown project paths without probing each folder's config files on disk. */
  get projectPaths(): string[] { return this.bin.length ? this.data.projects.filter((p) => !this.thrown(p)) : this.data.projects; }
  invalidateProject(path?: string) { if (path) this.projectCache.delete(path); else this.projectCache.clear(); }
  get sessions(): SessionInfo[] { return this.bin.length ? this.data.sessions.filter((s) => !this.thrown(s.project)) : this.data.sessions; }
  /** Also those of the projects in the bin. */
  get everySession(): SessionInfo[] { return this.data.sessions; }

  /** What is in the bin keeps its place in both lists, so taking it out again brings everything back as it was. */
  get bin(): InBin[] { return this.data.bin ?? []; }
  thrown(path: string): InBin | undefined { return this.bin.find((b) => b.path === path); }
  throwAway(one: InBin) { this.data.bin = [one, ...this.bin.filter((b) => b.path !== one.path)]; this.projectCache.delete(one.path); this.save(); }
  putBack(path: string) { this.data.bin = this.bin.filter((b) => b.path !== path); this.projectCache.delete(path); this.save(); }
  /** For good: another project can stand in that folder one day, and what was here isn't about that one. Gives its sessions. */
  forget(path: string): string[] {
    const gone = this.data.sessions.filter((s) => s.project === path).map((s) => s.id);
    this.data.sessions = this.data.sessions.filter((s) => s.project !== path);
    this.data.projects = this.data.projects.filter((p) => p !== path);
    this.projectCache.delete(path);
    for (const kind of [this.data.pages, this.data.aside]) for (const k of Object.keys(kind)) if (k.startsWith(`${path}\n`)) delete kind[k];
    this.putBack(path);
    return gone;
  }

  get agent(): Agent { return this.data.agent; }
  set agent(agent: Agent) { this.data.agent = agent; this.save(); }

  get looksAlone(): boolean { return !this.data.still; }
  set looksAlone(on: boolean) { if (on) delete this.data.still; else this.data.still = true; this.save(); }

  get overlay(): boolean { return !this.data.noOverlay; }
  set overlay(on: boolean) { if (on) delete this.data.noOverlay; else this.data.noOverlay = true; this.save(); }

  get asks(): boolean { return this.data.asks === true; }
  set asks(on: boolean) { if (on) this.data.asks = true; else delete this.data.asks; this.save(); }

  models(agent: Agent): Model[] { return this.data.models?.[agent] ?? []; }
  keepModels(agent: Agent, all: Model[]) { this.data.models = { ...this.data.models, [agent]: all }; this.save(); }
  /** The model the person picked last, for the next session. */
  get plans(): Plans | undefined { return this.data.plans; }
  set plans(plans: Plans | undefined) { if (plans) this.data.plans = plans; else delete this.data.plans; this.save(); }
  wants(agent: Agent): string | undefined { return this.data.wants?.[agent]; }
  want(agent: Agent, model: string | undefined) { const { [agent]: _was, ...rest } = this.data.wants ?? {}; this.data.wants = model ? { ...rest, [agent]: model } : rest; this.save(); }
  effort(agent: Agent): Effort | undefined { return this.data.efforts?.[agent]; }
  wantEffort(agent: Agent, level: Effort | undefined) { const { [agent]: _was, ...rest } = this.data.efforts ?? {}; this.data.efforts = level ? { ...rest, [agent]: level } : rest; this.save(); }

  get newIn(): string | undefined { return this.data.newIn && existsSync(this.data.newIn) ? this.data.newIn : undefined; }
  set newIn(folder: string) { this.data.newIn = folder; this.save(); }

  get without(): string[] { return this.data.without ?? []; }
  goWithout(names: string[]) { this.data.without = [...new Set([...this.without, ...names])]; this.save(); }

  get backup(): Backup { return this.data.backup ?? {}; }
  set backup(b: Backup) { this.data.backup = b; this.save(); }
  /** Also the projects whose folder is away right now. */
  get everyProject(): string[] { return this.data.projects; }
  /** From a backup: only what isn't in the list yet. */
  takeBack({ projects, sessions, hands, wants }: { projects: string[]; sessions: SessionInfo[]; hands?: true; wants?: Saved['wants'] }): { sessions: number } {
    const known = new Set(this.data.sessions.map((s) => s.id));
    const back = sessions.filter((s) => !known.has(s.id)).map((s) => (hands ? s : picked(s, wants))).map((s) => (s.state === 'working' ? { ...s, state: 'quiet' as const } : s));
    this.data.sessions = [...this.data.sessions, ...back].sort((a, b) => b.updated - a.updated);
    this.data.projects = [...new Set([...this.data.projects, ...projects])];
    this.data.bin = this.bin.filter((b) => !projects.includes(b.path));
    this.save();
    return { sessions: back.length };
  }

  /** The first one opens when the program starts. A linked repo goes last, so the project it belongs to stays first. */
  addProject(path: string, last = false): Project {
    const others = this.data.projects.filter((p) => p !== path);
    this.data.projects = last ? [...others, path] : [path, ...others];
    // opening one that is in the bin takes it out
    this.data.bin = this.bin.filter((b) => b.path !== path);
    this.save();
    const project = projectAt(path);
    this.projectCache.set(path, { at: Date.now(), project });
    return project;
  }

  addSession(s: SessionInfo) { this.data.sessions.unshift(s); this.save(); }
  /** Removes a discarded session from the list. */
  removeSession(id: string) { this.data.sessions = this.data.sessions.filter((s) => s.id !== id); this.save(); }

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

  private later: ReturnType<typeof setTimeout> | undefined;
  private soon: ReturnType<typeof setTimeout> | undefined;
  private gen = 0;
  private writing: Promise<void> | null = null;
  private dirtyAsync = false;
  /** Since when the file is held, how long until the next try, and whether the person heard it. */
  private shut: { since: number; wait: number; told: boolean } | undefined;
  private onHeld(e: unknown) {
    if (!held(e)) throw e;
    this.shut ??= { since: Date.now(), wait: 1000, told: false };
    if (!this.shut.told && Date.now() - this.shut.since >= SAID) { this.shut.told = true; this.unsaved(this.file); }
    this.later ??= setTimeout(() => {
      this.later = undefined;
      if (this.shut) this.shut.wait = Math.min(this.shut.wait * 2, 30_000);
      try { this.save(); } catch { /* the next change says it */ }
    }, this.shut.wait);
  }
  private onSaved() {
    clearTimeout(this.later);
    this.later = undefined;
    const told = this.shut?.told;
    this.shut = undefined;
    if (told) this.unsaved('');
    this.copying ??= setTimeout(() => this.copy(), 60_000).unref();
  }
  /** Written after a minute of changes and not at each one: a talk under way saves many times a second. */
  private copying: NodeJS.Timeout | undefined;
  private copy() { clearTimeout(this.copying); this.copying = undefined; keepCopy(this.file, JSON.stringify(this.data, null, 2)); }
  /** Coalesces frequent burst updates into a non-blocking async disk write; flushed synchronously by save() or saveNow(). */
  saveSoon(delayMs = 1000) {
    this.dirtyAsync = true;
    if (this.soon || this.later) return;
    this.soon = setTimeout(() => {
      this.soon = undefined;
      void this.flushAsync();
    }, delayMs);
    this.soon.unref?.();
  }
  private flushAsync(): Promise<void> {
    if (this.writing || !this.dirtyAsync) return this.writing ?? Promise.resolve();
    this.dirtyAsync = false;
    const stamp = ++this.gen;
    const payload = JSON.stringify(this.data, null, 2);
    this.writing = saveFileAsync(this.file, payload, () => this.gen !== stamp, this.shut ? 1 : undefined).then(
      (wrote) => { if (wrote && this.gen === stamp) this.onSaved(); },
      (e) => {
        if (this.gen !== stamp) return;
        if (held(e)) { this.dirtyAsync = true; this.onHeld(e); return; }
        // such as a full disk: the person hears it at once, and it is tried again now and then
        this.dirtyAsync = true;
        const told = this.shut?.told;
        this.shut = { since: Date.now(), wait: Math.min((this.shut?.wait ?? 1000) * 2, 30_000), told: true };
        if (!told) this.unsaved(this.file);
        this.later ??= setTimeout(() => { this.later = undefined; void this.flushAsync(); }, this.shut.wait).unref();
      },
    ).finally(() => {
      this.writing = null;
      if (this.dirtyAsync && !this.soon && !this.later && !this.shut) this.saveSoon(250);
    });
    return this.writing;
  }
  /** What the person did stands here already. So a file that another program holds is written once it is free, and what they pressed goes on. */
  save() {
    this.gen++;
    this.dirtyAsync = false;
    if (this.soon) { clearTimeout(this.soon); this.soon = undefined; }
    // the window stands still while it waits for the file, so that is done once and not at each try
    try { saveFile(this.file, JSON.stringify(this.data, null, 2), this.shut ? 1 : undefined); } catch (e) {
      // it still waits, also when what went wrong is something else, such as a full disk
      this.dirtyAsync = true;
      if (!held(e)) this.saveSoon();
      this.onHeld(e);
      return;
    }
    this.onSaved();
  }
  /** Before the program ends: what still waited to be written. */
  saveNow() {
    if (this.soon || this.later || this.dirtyAsync || this.writing) try { this.save(); } catch { this.dirtyAsync = true; /* it closes all the same, and tries once more */ } finally { clearTimeout(this.soon); clearTimeout(this.later); this.soon = undefined; this.later = undefined; }
    // still held: closing calls this once more at its very end, and by then the file can be free
    if (this.shut) this.dirtyAsync = true;
    if (this.copying) this.copy();
  }
}

/** A session from before this was kept, that was called by the command it began with. Only the box for a lesson did that for the person: every other one they typed. */
const named = (s: SessionInfo): SessionInfo => (s.title?.startsWith('/') ? { ...s, title: buttonSaid(s.title).slice(0, 80), ...(s.pressed || s.title.startsWith('/lesson ') ? {} : { pressed: [] }) } : s);

/** Where each agent reads which stop points it has to follow. */
const STOPS = { claude: ['.claude', 'settings.json'], codex: ['.codex', 'hooks.json'] } satisfies Partial<Record<Agent, string[]>>;
/** The same files for the whole computer, in the agent's own folder. */
const everywhere = (agent: 'claude' | 'codex') => join((agent === 'claude' ? process.env.CLAUDE_CONFIG_DIR : process.env.CODEX_HOME) || join(homedir(), STOPS[agent][0]!), STOPS[agent][1]!);
const stopsIn = (file: string) => {
  try {
    const { hooks } = JSON.parse(readFileSync(file, 'utf8')) as { hooks?: Record<string, { hooks?: { command?: unknown }[] }[]> };
    return (hooks?.PreToolUse ?? []).some((g) => g.hooks?.some((h) => typeof h.command === 'string' && h.command.includes('stop-points')));
  } catch { return false; }
};

/** The agents whose stop points this project expects on the computer, not in its own files. */
export const onComputer = (path: string): string[] => {
  try {
    const { agents, agentFiles } = JSON.parse(readFileSync(join(path, 'cairvio.json'), 'utf8')) as { agents?: string[]; agentFiles?: string };
    return agentFiles === 'computer' && Array.isArray(agents) ? agents : [];
  } catch { return []; }
};

/** Whether this agent is held here. Pi loads Cairvio's own part in every session of the window, so there it always is. */
export function heldIn(agent: Agent, path: string, there = onComputer(path)): boolean {
  switch (agent) {
    case 'opencode': return stopsOpenCode(path);
    case 'antigravity': return stopsHere(path);
    case 'pi': return true;
    default: return stopsIn(join(path, ...STOPS[agent])) || (there.includes(agent) && stopsIn(everywhere(agent)));
  }
}

/** Stop points for the whole computer say nothing about one project, so a project of only the newer agents is known by its own files. */
const ofCairvio = (path: string) => existsSync(join(path, 'cairvio.json')) && ['.opencode/plugins/stop-points.js', '.agents/hooks.json', '.pi/extensions/stop-points.js'].some((f) => { try { return readFileSync(join(path, f), 'utf8').includes('stop-points'); } catch { return false; } });

/** Reads the configured session orchestrator (such as "orca") from cairvio.json or legacy workflow/config/sessions.json. */
export function orchestratorOf(path: string): string | undefined {
  for (const rel of ['cairvio.json', join('workflow', 'config', 'sessions.json')]) {
    try {
      const cfg = JSON.parse(readFileSync(join(path, rel), 'utf8')) as { orchestrator?: unknown; session?: { orchestrator?: unknown } };
      const raw = cfg.session?.orchestrator ?? cfg.orchestrator;
      if (typeof raw === 'string' && raw.trim()) return raw.trim().toLowerCase();
    } catch { /* missing or unreadable config */ }
  }
  return undefined;
}

export function projectAt(path: string): Project {
  const there = onComputer(path);
  const without = AGENTS.filter((a) => !heldIn(a, path, there));
  const cairvio = !without.includes('claude') || !without.includes('codex') || (['opencode', 'antigravity'] as const).some((a) => there.includes(a) && !without.includes(a)) || ofCairvio(path);
  const orchestrator = orchestratorOf(path);
  return { path, name: basename(path), cairvio, ...(cairvio && without.length ? { without } : {}), ...(orchestrator ? { orchestrator } : {}) };
}
