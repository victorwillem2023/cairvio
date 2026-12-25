import type { Line, Now } from '../engine/atop';
import { godotIn } from '../engine/engine';
import type { AtopOpened } from '../shared/types';

interface Game { root: string; line: Line; bar: unknown; shut: boolean; name: string; stepped?: boolean; /** Minimized, because another version came in its place. */ behind?: boolean; instead?: Game }
interface With<O extends Game> {
  all: Map<string, O>;
  open: (session: string) => Promise<AtopOpened>;
  front: (o: O) => Promise<void>;
  say: (o: O, name: string, v: unknown) => void;
  keep: (o: O, how: { all: true }) => Promise<{ note?: string }>;
  folder: (session: string) => Promise<string>;
}

/** Going from one version of a game to the other in Godot, in one place on the screen. */
export function swapping<O extends Game>({ all, open, front, say, keep, folder }: With<O>) {
  /** Comes up, and says `where` when that isn't where it was. */
  async function comes(o: O, where?: Now) {
    o.behind = false;
    if (where && !where.min) await o.line.ask('place', { x: where.x, y: where.y, width: where.width, height: where.height, full: where.full === true });
    await front(o);
  }
  /** A Godot that just started puts its window in a place of its own a moment later. */
  async function settle(o: O, at: Now) {
    const off = (n: Now) => (at.full ? !n.full : Math.abs(n.x - at.x) + Math.abs(n.y - at.y) + Math.abs(n.width - at.width) + Math.abs(n.height - at.height) > 80);
    for (let i = 0, right = 0; i < 20 && right < 4 && !o.shut; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const { now } = o.line;
      if (!now || now.min) return;
      if (off(now)) { right = 0; await o.line.ask('place', { x: at.x, y: at.y, width: at.width, height: at.height, full: at.full === true }); } else right++;
    }
  }
  /** Two versions of one game feel like one window: the other comes up in the same place, and only then this one goes out of the way. */
  async function swap(o: O, session: string): Promise<AtopOpened> {
    const root = godotIn(await folder(session));
    if (!root || root === o.root) throw Error('It is made in this same game, so you have it open already.');
    // what couldn't be saved would stand in a window that is out of sight
    const { note } = await keep(o, { all: true });
    if (note) throw Error(note);
    let other = all.get(root);
    const starts = !other;
    if (!other) {
      say(o, 'said', { text: 'Opening it. The first time takes a moment.' });
      const did = await open(session);
      if (!did.ok) { say(o, 'said', { text: '' }); return did; }
      other = all.get(root);
      for (const late = Date.now() + 5 * 60_000; other && !other.shut && !(other.bar && other.line.now?.level) && Date.now() < late;) await new Promise((r) => setTimeout(r, 100));
      if (!other || other.shut || !other.bar) throw Error('It didn’t open. Try it from its own chat.');
      say(o, 'said', { text: '' });
    }
    if (o.shut) return { ok: true };
    other.stepped = true;
    const where = o.line.now ? { ...o.line.now } : undefined;
    await comes(other, where);
    other.instead = o;
    if (o.instead === other) delete o.instead;
    await o.line.ask('aside');
    o.behind = true;
    if (starts && where && !where.min) void settle(other, where).catch(() => undefined);
    return { ok: true };
  }
  /** One closed: what it came in the place of comes back, or another version that would stay out of sight. */
  const after = (o: O): O | undefined => {
    if (o.instead && !o.instead.shut) return o.instead as O;
    return o.behind ? undefined : [...all.values()].findLast((x) => x !== o && !x.shut && x.name === o.name && x.behind);
  };
  return { comes, swap, after };
}
