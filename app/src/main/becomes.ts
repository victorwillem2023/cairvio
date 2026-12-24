import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { BECOMES_FILE, becomesHint, isBecomes, takeBecomes } from '../engine/becomes';
import { saveFile } from '../engine/save';
import type { Session } from '../engine/session';
import { becomesOf, chosenFirst, INSTEAD, type Becomes, type BecomesNow } from '../shared/becomes';
import type { SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const MOST = 300, SOON = 700;

/** What the person chose at the start of their words. A command of their own with that name stays what it is. */
export function saidFirst(project: string, text: string, home = homedir()): ReturnType<typeof chosenFirst> {
  const first = chosenFirst(text), name = first && becomesOf(first.kind)!.word.slice(1);
  const own = name && name !== 'plugin' && [project, home].some((at) => [`commands/${name}.md`, `skills/${name}/SKILL.md`].some((f) => existsSync(join(at, '.claude', f))));
  return own ? null : first;
}

interface Needs { file: string; notes: string; /** The session, once it can take words again. */ awake: (id: string) => Promise<Session>; infoOf: (id: string) => SessionInfo | undefined; /** Whether this project has the skills of Cairvio. */ ours: (project: string) => boolean; tell: (session: string) => void; now?: () => number }

/** What each session makes of the words it began with. It is only a label: without it everything works the same. */
export function handleBecomes(handle: Handle, { file, notes, awake, infoOf, ours, tell, now = Date.now }: Needs) {
  const all = new Map<string, BecomesNow>();
  try { for (const [id, b] of Object.entries(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>)) if (isBecomes(b)) all.set(id, b); } catch { /* none yet, or damaged: then there are no labels */ }
  const set = (id: string, b: BecomesNow) => {
    all.delete(id); all.set(id, b);
    for (const old of [...all.keys()].slice(0, Math.max(0, all.size - MOST))) all.delete(old);
    try { saveFile(file, JSON.stringify(Object.fromEntries(all), null, 2)); } catch { /* it stands there until the program closes */ }
    tell(id);
  };
  const looked = new Map<string, number>();
  /** Only what the person typed as the first words of new work. What a button sent says already what it is. */
  const asks = (s: SessionInfo | undefined): s is SessionInfo => Boolean(s && !all.has(s.id) && s.typed?.length && !s.pressed?.length && !s.card && !s.spike && !s.beside && !s.stages.includes('commit') && ours(s.project));
  handle('becomes', (id: string) => all.get(id) ?? null);
  handle('becomes-pick', async (id: string, kind: unknown) => {
    const s = await awake(id), to = becomesOf(kind);
    if (!to || all.get(id)?.kind === to.kind) return;
    if (s.info.stages.includes('commit')) throw Error('This work is committed already. Say what you want to change about it.');
    s.sayFromCard(INSTEAD[to.kind]);
    set(id, { kind: to.kind, by: 'you' });
  });
  return {
    /** For the agent of a session that begins. `beside`: another file in the folder of that session. */
    hint: (beside: string): string => { const folder = dirname(beside), s = infoOf(basename(folder)); return asks(s) && !s.agentId ? becomesHint(join(folder, BECOMES_FILE)) : ''; },
    /** The person said it themselves, before or in their words. */
    chose: (id: string, kind: Becomes) => set(id, { kind, by: 'you' }),
    /** A session changed: maybe its agent wrote what it makes. */
    after: (s: SessionInfo) => {
      if (!asks(s) || (s.state === 'working' && now() - (looked.get(s.id) ?? 0) < SOON)) return;
      looked.set(s.id, now());
      const b = takeBecomes(join(notes, s.id, BECOMES_FILE));
      if (b) { looked.delete(s.id); set(s.id, b); }
    },
  };
}
