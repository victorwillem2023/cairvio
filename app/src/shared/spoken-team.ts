import { plainWords, type Named } from './sounds-like';
import type { Do } from './spoken';

/** What is asked of the team itself: somebody new, with everything that was said about them, or a rest for somebody in it. `read`: the plain words of `said`. */
export function teamOrder(read: string, said: string, staff: readonly Named[]): Do | null {
  if (/^(?:(?:can|could|shall) (?:we|you) )?(?:add|make|create|get|hire|(?:i|we) (?:want|need)) .*?(?:\b(?:agent|team member)\b|(?:to|in|into) (?:my|the|our) team$)/.test(read)) return { do: 'agent', text: said };
  const [, does, name] = /^(pause|wake up|wake|unpause|fire|take|remove) (?:(?:the|our|my) )?(.+?)(?: up| out)?(?: (?:of|from|out of) (?:my|the|our) team)?$/.exec(read) ?? [];
  const who = name && staff.find((r) => [r.name, ...(r.also ?? [])].some((n) => plainWords(n).join(' ') === name));
  // “remove the player” can be about a part, so that needs the team behind it
  if (!does || !who || (/^(?:take|remove)/.test(does) && !read.endsWith(' team'))) return null;
  return { do: 'staff', role: who.id, to: does === 'pause' ? 'pause' : /^(?:un|wake)/.test(does) ? 'wake' : 'out' };
}
