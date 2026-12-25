import { join } from 'node:path';
import { lastWords } from '../engine/glance';
import { keptPart } from '../engine/onward';
import type { Session, Tools } from '../engine/session';
import type { Agent, LastWords, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  sessions: () => SessionInfo[];
  /** The session, when its talk is in the program already. */
  open: (id: string) => Session | undefined;
  toolsFor: (agent?: Agent) => Tools;
  /** Where the parts of talks that are over stand. */
  talks: string;
}
/** So many are remembered, so pointing at the same one again reads nothing. */
const KEPT = 40;

/** What was said last in a session, for the card beside it. It only reads: the session isn't opened by it. */
export function handleGlance(handle: Handle, { sessions, open, toolsFor, talks }: With): void {
  const known = new Map<string, Promise<LastWords>>();
  handle('last-words', (id: string): Promise<LastWords> | LastWords => {
    const info = sessions().find((s) => s.id === id);
    if (!info) return {};
    const key = `${id} ${info.updated} ${info.closed ?? ''}`, there = known.get(key);
    if (there) return there;
    const earlier = info.earlier ?? [];
    const words = lastWords(info, open(id)?.view().items ?? [], async (nth) => {
      const old = earlier[nth], agentId = old?.agentId ?? info.agentId;
      if (!agentId) return [];
      const { history } = toolsFor(old?.agent ?? info.agent);
      // the talk is kept by the folder it began in, or by the project once its work moved there
      for (const folder of new Set([info.beside?.folder ?? info.project, info.project])) {
        const lines = await history(agentId, folder).catch(() => []);
        if (lines.length) return lines;
      }
      return old ? keptPart(join(talks, id), nth) : [];
    });
    known.set(key, words);
    // what couldn't be read now is tried again the next time
    words.then((w) => { if (!w.it) known.delete(key); }, () => known.delete(key));
    if (known.size > KEPT) known.delete(known.keys().next().value!);
    return words;
  });
}
