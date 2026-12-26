import { createHash } from 'node:crypto';
import { fits, seen } from '../../../src/plugin-when.mjs';
import type { Fit, FreeTool, Plugin, PluginWhen } from '../shared/types';
import { gameOf, isGameIdea, type IdeaNow } from '../shared/starting';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';

// Which plugin would help here. No agent has to remember to say so: Cairvio lays what is being made beside what each plugin says about
// itself, which costs nothing, and only when something matches one small reading decides. Nothing is added before the person's yes.

/** Something that could fit, with what the person sees before their yes. */
export type Candidate = Omit<Fit, 'id' | 'project' | 'why' | 'session'> & { says: string; /** Files of this project that point at it. */ saw: string[]; /** Only those files do, not the words. */ quiet?: true; /** An engine, and its own project file is here: the game is made with it. */ made?: true };
/** What is being made. `about`: what the whole project is for. */
export interface Work { text: string; about: string; files: string[]; game: boolean }
export type Moment = 'start' | 'card' | 'work';
/** Picks one and says why, or none. */
export type Judge = (folder: string, work: Work, moment: Moment, found: Candidate[]) => Promise<{ name: string; why: string } | null>;

const MOST = 3;
const GAME = /\b(?:rpg|metroidvania|dungeon crawler|visual novel|tower defen[cs]e|(?:platform|race|schiet|puzzel|avonturen|3d[ -]?|2d[ -]?)(?:spel(?:letje)?|game))\b/i;
/** A game, by what they say about it. Before there is code nothing else can tell. */
export const soundsLikeGame = (words: string) => isGameIdea(words) || GAME.test(words);
const knownKind = (s: IdeaNow) => s.answers?.kind === 'game' || s.answers?.kind === 'app' || (Boolean(s.heard) && s.heard!.kind !== 'unsure');
/** The same for a project that began here: what was read in its idea goes before a guess by the words. An app with parts of a game in it can use what helps a game too. */
export const startsAsGame = (s: IdeaNow | undefined) => !!s && (knownKind(s) ? gameOf(s) || Boolean(s.heard?.mixed) : soundsLikeGame(s.words));

const titled = (name: string) => { const s = name.replace(/[-.]+/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };

/**
 * The few that match, the best first. Of the person's own plugins only those they said yes to in another project: what nobody said
 * yes to yet doesn't get to speak for itself. `no`: names that don't come up here.
 */
export function candidatesOf(plugins: Plugin[], free: FreeTool[], work: Work, no: string[]): Candidate[] {
  const shown = (when: PluginWhen) => { const saw = seen(when, work.files); return { says: when.says, saw, ...(saw.length && !fits({ ...when, files: [] }, work) ? { quiet: true as const, ...(when.game ? { made: true as const } : {}) } : {}) }; };
  const there = new Map(plugins.map((p) => [p.name, p]));
  const own = plugins.flatMap((p): [Candidate, number][] => {
    const ours = free.find((f) => f.name === p.name && f.added !== 'other'), when = p.when ?? ours?.when;
    if (!when || p.why || p.state !== 'off' || !p.project || !(p.elsewhere > 0 || ours?.added === 'yes')) return [];
    return [[{ name: p.name, title: ours?.title ?? titled(p.name), does: p.description, reach: p.reach, print: p.print, ...more(ours), ...shown(when) }, fits(when, work)]];
  });
  const fresh = free.flatMap((f): [Candidate, number][] => (f.added !== 'no' || there.has(f.name) || !f.when || !f.print || !f.reach ? [] : [[{ name: f.name, title: f.title, does: f.does, reach: f.reach, print: f.print, ...more(f), ...shown(f.when) }, fits(f.when, work)]]));
  return [...own, ...fresh].filter(([c, n]) => n > 0 && !no.includes(c.name)).sort((a, b) => b[1] - a[1]).slice(0, MOST).map(([c]) => c);
}
const more = (f?: FreeTool) => ({ needs: (f?.needs ?? []).filter((n) => !n.here).map((n) => ({ name: n.name, web: n.web })), ...(f?.by ? { by: f.by } : {}), ...(f?.untried ? { untried: f.untried } : {}), ...(f?.first ? { first: f.first } : {}) });

/** The same suggestion as things stand now. Null when it is on already, gone, or something else than the person was shown. */
export function stillFits(f: Fit, plugins: Plugin[], free: FreeTool[]): Fit | null {
  const p = plugins.find((x) => x.name === f.name), ours = free.find((x) => x.name === f.name && x.added !== 'other');
  if (p ? p.state !== 'off' || p.why || p.print !== f.print : ours?.added !== 'no' || ours.print !== f.print) return null;
  return { ...f, needs: more(ours).needs };
}

const text = { type: 'string' } as const;
const PICKED = list({ name: text, why: text }, ['name', 'why']);
const NOW: Record<Moment, string> = { start: 'They start this project now.', card: 'They just put this on their list of things to make.', work: 'This piece of work was just finished. Think of what comes after it.' };
export const judgePrompt = (work: Work, moment: Moment, found: Candidate[]) => `Someone makes an app or a game and doesn't read code. Say whether one of the plugins below would clearly help them here.
${DATA}
${NOW[moment]} Pick one only when this work plainly needs what it does, and would be harder or worse without it. A word that happens to match is no reason. When the project holds files of a plugin's program, it is made with that program: then the plugin helps with any work on it. When the work rules it out, is about something else, or you doubt: give no points. That is a good answer, and the usual one.

At most one point. "name": exactly as it stands below. "why": one sentence of at most 25 plain words, to the person: first what of their work asks for it, then what it does for them. No praise, no file names.

${fence('the project', work.about || 'Not said.')}
${fence('the work', work.text)}
${fence('plugins', found.map((c) => `${c.name} | ${c.says} | ${c.does}${c.saw.length ? ` | this project holds ${c.saw.join(', ')}` : ''}`).join('\n'))}`;

/** Only one that was shown, with a reason in words. */
export function toPick(out: unknown, found: Candidate[]) {
  const [r] = rows(out), name = typeof r?.name === 'string' ? r.name : '', why = words(typeof r?.why === 'string' ? r.why.replace(/\s+/g, ' ') : '', 220);
  return why && found.some((c) => c.name === name) ? { name, why } : null;
}
/** A game that is made with an engine needs no reading to know that its plugin helps: a real Claude looked at one menu and saw no need for an engine. */
const madeWith = (found: Candidate[]) => { const c = found.find((x) => x.made); return c ? { name: c.name, why: `This game is made with ${c.title}. With this, your agent can work in it.` } : null; };
/** Something the work itself asks for goes first; when words name the engine, the reading has the last word. */
export const judge = (query: OneShot, env?: Record<string, string | undefined>): Judge => async (folder, work, moment, found) =>
  (found.every((c) => c.made) ? null : toPick(await readOnce(query, folder, judgePrompt(work, moment, found), PICKED, { model: 'haiku', maxTurns: 4, ...(env ? { env } : {}) }, 2), found)) ?? madeWith(found);

/** The mark of what was asked, so the same words are never read twice. When only the files of the project point at them, one reading is enough for all its work. */
export const markOf = (work: Work, found: Candidate[]) => createHash('sha256').update(JSON.stringify([found.every((c) => c.quiet) ? '' : work.text, found.map((c) => c.name)])).digest('hex').slice(0, 16);
/** For practice: takes the first that matches, without asking an AI. */
export const practiceJudge: Judge = (_folder, _work, _moment, [first]) => Promise.resolve(first ? { name: first.name, why: first.says } : null);
