import { gameOf, isGameIdea, isGodotIdea, type IdeaNow } from './starting';
import type { MadeWith, Quick, QuickVersion, Start, StartTool } from './types';

/** A program that the person named in their idea. For Unity and Unreal they make the empty project there themselves. */
export function namedIn(words: string): 'godot' | 'unity' | 'unreal' | null {
  if (isGodotIdea(words)) return 'godot';
  const named = /\b(?:in|with|using) (Unity|Unreal)\b/.exec(words) ?? (isGameIdea(words) ? /\b(?:in|with|using) (unity|unreal)\b|\b(unity|unreal)(?: engine)? (?:\w+ )?game\b/i.exec(words) : null);
  return ((named?.[1] ?? named?.[2])?.toLowerCase() as 'unity' | 'unreal' | undefined) ?? null;
}
type Program = 'godot' | 'unity' | 'unreal';
/** The programs Cairvio knows a way for, by the start of their name. */
const KNOWN: [RegExp, Program, string][] = [[/^godot\b/i, 'godot', 'Godot'], [/^unity\b/i, 'unity', 'Unity'], [/^(?:unreal\b|ue ?\d)/i, 'unreal', 'Unreal']];
/** The program they want to make it in, by name. `key`: left out when Cairvio has no way to start in it yet. */
export function engineOf(s: IdeaNow): { name: string; key?: Program } | null {
  const said = s.heard ? s.heard.engine : namedIn(s.words);
  if (!said) return null;
  const known = KNOWN.find(([is]) => is.test(said));
  return known ? { name: known[2], key: known[1] } : { name: said };
}
/** What happens with a program they named that a project can't start in here. Empty when there is nothing to say. */
export function notStarted(s: IdeaNow): string {
  const e = engineOf(s);
  return !e || e.key === 'godot' ? '' : e.key ? `You named ${e.name}. Make an empty project in ${e.name} first and open its folder here, or go on and it starts from code.` : `You named ${e.name}. Cairvio can’t start a project in it yet, so this starts from code. A plugin can add that.`;
}
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '');
/** The plugin that can start what they named: by its name, its title, or a word people use for it. */
export function startNamed(s: IdeaNow, starts: StartTool[]): StartTool | null {
  const e = engineOf(s), name = e && !e.key ? plain(e.name) : '';
  // read by nobody: then only what they wrote after "in", "with" or "using", letter for letter, so "in love" is no engine
  if (!name && !e && !s.heard?.engine) return starts.find((t) => [t.title, ...t.words].some((w) => new RegExp(`(?<!\\p{L})(?:in|with|using|met) ${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(s.words))) ?? null;
  return (name && starts.find((t) => [t.name, t.title, ...t.words].some((w) => plain(w) === name || plain(w) === `${name}engine` || `${plain(w)}engine` === name))) || null;
}
/** What the person's press on it gives along. */
export const madeFrom = (t: StartTool) => ({ with: 'plugin' as const, add: [{ name: t.name, print: t.print }], start: { plugin: t.name, print: t.print, title: t.title, kind: t.kind, folder: t.folder, shown: t.shown } });
/** It is made in an engine or language of its own, which has its own folders. */
export const ownPlace = (s: Made): string | null => (madeWith(s) === 'godot' ? 'game' : madeWith(s) === 'plugin' ? s.made?.start?.folder ?? '' : null);
type Made = IdeaNow & Pick<Start, 'made'>;
/** What this project is made with: what they picked, or else what their words name. */
export const madeWith = (s: Made): MadeWith => s.made?.with ?? (engineOf(s)?.key === 'godot' ? 'godot' : 'code');
/** How one version was made. One from before this was kept follows the words of its project. */
export const wayOf = (s: Made, v: Pick<QuickVersion, 'made'>): MadeWith => v.made ?? madeWith(s);
export const otherWay = (w: MadeWith): MadeWith => (w === 'godot' ? 'code' : 'godot');
export const WAY_NAME: Record<MadeWith, string> = { code: 'From code', godot: 'In Godot', plugin: 'With a plugin' };
/** The name of the talk of a version. */
export const titleOf = (s: Made, nth: number, made: MadeWith) => `Version ${nth}${canCompare(s) ? { code: ', from code', godot: ', in Godot', plugin: '' }[made] : ''}`;

/** A game can be felt in both ways. For an app a game engine adds nothing, and one that a plugin started stays in that. */
export const canCompare = (s: Made) => madeWith(s) !== 'plugin' && (madeWith(s) === 'godot' || gameOf(s));
/** The two that stand beside each other: this one, and the newest that was made in the other way, or else the one before it. */
export function pairOf(s: Made & { quick?: Quick }, session: string): [string, string] | null {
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
