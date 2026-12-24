import type { Session } from '../engine/session';
import { goesOn } from '../engine/pulls';
import type { SessionInfo } from '../shared/types';

type Handle = (name: string, does: (...args: never[]) => unknown) => void;
interface Needs { demo: boolean; sessions: () => SessionInfo[]; session: (id: string) => Session; /** The person looks at the window. */ here: () => boolean; /** They look at this session. */ seen: (id: string) => boolean }

/** Asks GitHub about the pull requests that are open: each minute while the person is here, and less often while they are not. */
export function handlePulls(handle: Handle, { demo, sessions, session, here, seen }: Needs) {
  handle('pull-fix', async (id: string) => { const s = session(id); await s.load(); s.fixPull(); });
  handle('pull-look', async (id: string) => { await session(id).lookPull(); });
  let asking = false;
  async function look() {
    if (asking) return;
    asking = true;
    try {
      for (const { id, pull } of sessions().filter(goesOn)) {
        if (Date.now() - (pull!.read ?? 0) < (demo ? 3000 : here() ? 55_000 : 5 * 60_000)) continue;
        try {
          const s = session(id);
          if (await s.lookPull() && !seen(id)) { s.info.unread = true; s.show(); }
        } catch { /* taken off the list meanwhile, and the others go on */ }
      }
    } finally { asking = false; }
  }
  return { start: () => { setInterval(() => void look(), demo ? 1000 : 20_000).unref(); } };
}
