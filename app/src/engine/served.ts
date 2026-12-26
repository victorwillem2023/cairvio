import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { foldersOf } from './changes';
import { Unwatched } from './rest';

/** An app that was handed over can be open in the person's own browser. A page that only stands there, with a half-filled form in it, says nothing, so this is long. */
export const HANDED = 3 * 60 * 60_000;

/** A session of the window that isn't a talk beside an app; `topic`: its folder in Cairvio. */
export interface Work { id: string; project: string; topic: string; /** Explicitly marked to stay running when Cairvio quits. */ keepRunning?: boolean }
interface With {
  works: () => Work[];
  /** The agent works, or this app stands in the window. */
  needed: (id: string, port: number) => boolean;
  /** A program has a line open to it, such as a browser with the page in it. */
  connected: (port: number) => Promise<boolean>;
  listens: (port: number) => Promise<boolean>;
  /** `cairvio session --rest`: ends only what `--serve` started, and says so. */
  rest: (project: string, topic: string, force?: boolean) => Promise<string>;
  /** It ended. */
  gone: (id: string) => void;
}

/** The port that Cairvio gave a folder. */
export const portIn = (folder: string) => { try { return existsSync(join(folder, '.cairvio')) ? Number(/^PORT=(\d+)\s*$/m.exec(readFileSync(join(folder, '.env'), 'utf8'))?.[1] ?? 0) : 0; } catch { return 0; } };

/** Where the ui module shows the app of a port with its prompt window (uiLoopPortOf in session-live.mjs): the page is open there then. */
const shownOn = (port: number) => (port + 1000 <= 65535 ? port + 1000 : port - 1000);
/** Whether someone has the app of this port open, there or on its own port. */
export const inUse = async (port: number, connected: With['connected']) => await connected(port) || await connected(shownOn(port));

/** The apps that `cairvio session --serve` started for work cards. They run apart from this program, and also go on after it closes. */
export class Served {
  private readonly idle = new Unwatched(HANDED);
  private readonly going = new Map<string, Promise<unknown>>();
  private busy = false;
  constructor(private readonly w: With, private readonly pause = 1500) {}

  /** Until the app of this session that is being ended is gone. One that is still going would be opened, and die on the person. */
  ending(id: string): Promise<unknown> | undefined { return this.going.get(id); }

  /** Ends what nobody uses. */
  async look(now: () => number): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      // more than one session can work in a folder, and each of them can need its app
      const all = new Map<string, { project: string; topic: string; port: number; ids: string[] }>(), works = this.w.works();
      for (const project of new Set(works.map((x) => x.project))) {
        const folders = await foldersOf(project).catch(() => new Map<string, string>());
        for (const { id, topic } of works.filter((x) => x.project === project)) {
          const folder = folders.get(topic), known = folder && all.get(folder);
          if (known) { known.ids.push(id); continue; }
          const port = folder && folder !== project ? portIn(folder) : 0;
          if (folder && port && await this.w.listens(port)) all.set(folder, { project, topic, port, ids: [id] });
        }
      }
      // the look at who listens is a line of its own for a moment, and would count as someone using it
      if (all.size) await new Promise((r) => setTimeout(r, this.pause));
      const needed = (x: { ids: string[]; port: number }) => x.ids.some((id) => this.w.needed(id, x.port));
      const runs = await Promise.all([...all].map(async ([id, x]) => ({ id, needed: needed(x) || await inUse(x.port, this.w.connected) })));
      // one that isn't ours to end is asked about again after the same time
      for (const folder of this.idle.look(runs, now())) {
        const x = all.get(folder)!;
        // asking took a moment, and the person may have opened it by now
        if (needed(x)) continue;
        await this.finish(x);
      }
    } finally { this.busy = false; }
  }

  private async finish({ project, topic, ids }: { project: string; topic: string; ids: string[] }, force = false) {
    const end = this.w.rest(project, topic, force).catch(() => '').then((said) => { if (/^The dev server of .+ rests\.$/m.test(said)) ids.forEach(this.w.gone); });
    for (const id of ids) this.going.set(id, end);
    await end;
    for (const id of ids) this.going.delete(id);
  }

  /** Stops all listening dev servers cleanly when Cairvio quits, skipping any explicitly marked to stay running. */
  async stopAll(keep?: (id: string) => boolean): Promise<void> {
    const all = new Map<string, { project: string; topic: string; port: number; ids: string[]; keep: boolean }>(), works = this.w.works();
    for (const project of new Set(works.map((x) => x.project))) {
      const folders = await foldersOf(project).catch(() => new Map<string, string>());
      for (const { id, topic, keepRunning } of works.filter((x) => x.project === project)) {
        const folder = folders.get(topic), stays = Boolean(keepRunning || keep?.(id));
        const known = folder && all.get(folder);
        if (known) { known.ids.push(id); if (stays) known.keep = true; continue; }
        const port = folder && folder !== project ? portIn(folder) : 0;
        if (folder && port && await this.w.listens(port)) all.set(folder, { project, topic, port, ids: [id], keep: stays });
      }
    }
    await Promise.all([...all.values()].filter((x) => !x.keep).map((x) => this.finish(x, true)));
  }

  /** The person closed this session: its app doesn't wait for the hours to pass. One that is open in a browser, or that other work needs, stays. */
  async end(id: string, still: (id: string) => boolean): Promise<void> {
    const works = this.w.works(), x = works.find((w) => w.id === id);
    if (!x || this.going.has(id)) return;
    const ids = works.filter((w) => w.project === x.project && w.topic === x.topic).map((w) => w.id);
    const folder = (await foldersOf(x.project).catch(() => new Map<string, string>())).get(x.topic), port = folder && folder !== x.project ? portIn(folder) : 0;
    if (!port || await inUse(port, this.w.connected) || !await this.w.listens(port) || ids.some((i) => still(i) || this.w.needed(i, port) || this.going.has(i))) return;
    await this.finish({ ...x, ids });
  }
}
