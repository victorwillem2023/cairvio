import { isGameIdea, isGodotIdea } from './starting';
import type { MadeWith, Quick, QuickVersion, Start } from './types';

/** A program that the person named in their idea. For Unity and Unreal they make the empty project there themselves. */
export function namedIn(words: string): 'godot' | 'unity' | 'unreal' | null {
  if (isGodotIdea(words)) return 'godot';
  const named = /\b(?:in|with|using) (Unity|Unreal)\b/.exec(words) ?? (isGameIdea(words) ? /\b(?:in|with|using) (unity|unreal)\b|\b(unity|unreal)(?: engine)? (?:\w+ )?game\b/i.exec(words) : null);
  return ((named?.[1] ?? named?.[2])?.toLowerCase() as 'unity' | 'unreal' | undefined) ?? null;
}
/** What this project is made with: what they picked, or else what their words name. */
export const madeWith = (s: Pick<Start, 'words' | 'made'>): MadeWith => s.made?.with ?? (isGodotIdea(s.words) ? 'godot' : 'code');
/** How one version was made. One from before this was kept follows the words of its project. */
export const wayOf = (s: Pick<Start, 'words' | 'made'>, v: Pick<QuickVersion, 'made'>): MadeWith => v.made ?? madeWith(s);
export const otherWay = (w: MadeWith): MadeWith => (w === 'godot' ? 'code' : 'godot');
export const WAY_NAME: Record<MadeWith, string> = { code: 'From code', godot: 'In Godot' };
/** The name of the talk of a version. */
export const titleOf = (s: Pick<Start, 'words' | 'made'>, nth: number, made: MadeWith) => `Version ${nth}${canCompare(s) ? { code: ', from code', godot: ', in Godot' }[made] : ''}`;

/** A game can be felt in both ways. For an app a game engine adds nothing. */
export const canCompare = (s: Pick<Start, 'words' | 'made'>) => madeWith(s) === 'godot' || isGameIdea(s.words);
/** The two that stand beside each other: this one, and the newest that was made in the other way, or else the one before it. */
export function pairOf(s: Pick<Start, 'words' | 'made'> & { quick?: Quick }, session: string): [string, string] | null {
  const q = s.quick;
  if (!q) return null;
  const at = q.versions.findIndex((v) => v.session === session), one = q.versions[at];
  if (!one || q.versions.length < 2) return null;
  const others = q.versions.filter((v) => v !== one), other = others.findLast((v) => wayOf(s, v) !== wayOf(s, one)) ?? q.versions[at - 1] ?? q.versions[at + 1]!;
  return q.versions.indexOf(other) < at ? [other.session, one.session] : [one.session, other.session];
}

/** What the person asks for with one press. It stands in the talk as their words. */
export const askOther = (to: MadeWith) => `Make the same once more, now ${to === 'godot' ? 'in Godot' : 'from code, so it plays in a browser'}. I want to compare the two, so let it play and look the same: the same rules, speeds, places and colours.`;

/** How far each way carries a game that grows. Said as advice, and nothing is measured here. */
export const GROWS: { size: string; code: [string, string]; godot: [string, string]; advice: string }[] = [
  { size: 'One small game', code: ['Enough', 'One place and one thing to do. It loads fast and opens on any phone.'], godot: ['Also fine', 'You gain little here, and it loads slower in a browser.'], advice: 'Stay with code, unless you want to move things by hand yourself.' },
  { size: 'A few areas', code: ['Still works', 'You ask the agent to move a tree, because you can’t drag it.'], godot: ['Starts to pay off', 'Each area is a scene you open and change by hand. A lamp or an enemy is made once and used everywhere.'], advice: 'A good moment to compare. Switching later means building more pieces again.' },
  { size: 'A big indie or AA game', code: ['You outgrow it', 'You would build your own tools for levels, animation and saving, and look after them.'], godot: ['Made for this', 'Animation, levels, menus and sound have their own editors in it, and it makes versions for Windows, Mac, Linux and phones.'], advice: 'Godot. For a large 3D game that has to look very real, look at Unreal or Unity before you build much.' },
];
