import type { App } from 'electron';
import { cleanSessionCaches, discardSessionWorktree, inspectSessionDiscard } from '../engine/discard';
import type { Served } from '../engine/served';
import { samePath } from '../engine/worktree-env';
import type { DiscardResult, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

interface DiscardDeps {
  sessions: () => SessionInfo[];
  topicOf: (info: SessionInfo) => string | undefined;
  stop: (id: string, info: SessionInfo, topic: string | null) => Promise<void>;
  remove: (id: string) => void;
  data: string;
  temp: string;
}

/** Registers the `discard` IPC handler: inspects changes, requires confirmation when dirty/unmerged, then cleans up cleanly. */
export function handleDiscard(handle: Handle, w: DiscardDeps): void {
  handle('discard', async (id: string, sure?: boolean): Promise<DiscardResult> => {
    const info = w.sessions().find((s) => s.id === id);
    if (!info) return { discarded: true };
    const topic = info.beside?.topic ?? w.topicOf(info) ?? info.changes?.at(-1)?.topic ?? null;
    const look = await inspectSessionDiscard(info.project, info.beside?.folder, topic);
    if (look.hasChanges && sure !== true) return { discarded: false, ...look };
    await w.stop(id, info, look.topic);
    const shared = w.sessions().some((s) => {
      if (s.id === id) return false;
      if (look.folder && s.beside?.folder && samePath(s.beside.folder, look.folder)) return true;
      if (!look.topic || !samePath(s.project, info.project)) return false;
      const otherTopic = s.beside?.topic ?? w.topicOf(s) ?? s.changes?.at(-1)?.topic;
      return otherTopic === look.topic;
    });
    if (!shared) await discardSessionWorktree(info.project, look.folder, look.topic);
    await cleanSessionCaches(id, { data: w.data, temp: w.temp });
    w.remove(id);
    return { discarded: true };
  });
}

/** Stops `Served` preview dev servers cleanly before Electron quits (unless marked `keepRunning`), bounded so quit never hangs. */
export function quitServed(electronApp: App, served: Served, demo: boolean): void {
  if (demo) return;
  let stopped = false;
  electronApp.on('before-quit', (e) => {
    if (stopped) return;
    stopped = true;
    e.preventDefault();
    void Promise.race([served.stopAll().catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]).finally(() => electronApp.quit());
  });
}
