import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DECIDED, sharedIn, withTeam } from '../../../payload/workflow/tools/lib/decided.mjs';
import { decisionsOf, filesOf } from '../shared/decisions';
import type { Settled, SessionInfo } from '../shared/types';
import { git, mainOf } from './changes';
import { fence } from './reader';
import { holdsHome, holdsKey } from './scripts';

// Two talks about one project gave opposite advice, because neither knew what was decided in the other. So every talk hears what the
// person decided in the others: at its start, and again when something came in between.

/** So many letters go along with every talk. The file has the rest. */
const ALONG = 1800;
/** Git is asked about so many talks, the newest first. */
const LOOKED_AT = 30;

/** A key or a folder of this computer stays in the talk where it was typed. */
export const madeIn = (sessions: SessionInfo[]): Settled[] => decisionsOf(sessions, (t) => !holdsKey(t) && !holdsHome(t));

/** Those with what the team decided, in a project that shares that (`cairvio decided`). */
export const heard = (project: string, sessions: SessionInfo[]): Settled[] => withTeam(madeIn(sessions), sharedIn(project), (d): Settled => ({ ...d, at: Date.parse(d.at), session: '', talk: '', state: 'made' }));

/**
 * With what git says about the files of each: whether they changed on main since that work landed there. Where git can't tell, such as
 * for work that waits in a pull request, nothing is said.
 */
export async function checked(project: string, sessions: SessionInfo[], all: Settled[]): Promise<Settled[]> {
  const ids = [...new Set(all.filter((d) => d.state === 'made' && !d.by).map((d) => d.session))].slice(0, LOOKED_AT);
  if (!ids.length) return all;
  const main = await mainOf(project), moved = new Set<string>();
  await Promise.all(ids.map(async (id) => {
    const { landed, changes = [] } = sessions.find((s) => s.id === id)!;
    if (!landed || landed === '?') return;
    try {
      if (landed !== 'main') await git(project, ['merge-base', '--is-ancestor', landed, main]);
      for (const c of changes) {
        const files = filesOf([c]);
        if (files.length && (await git(project, ['diff', '--name-only', c.tree, main, '--', ...files], { GIT_LITERAL_PATHSPECS: '1' })).trim()) moved.add(id);
      }
    } catch { /* not on main, or gone from git */ }
  }));
  return all.map((d) => (moved.has(d.session) ? { ...d, moved: true } : d));
}

const day = (at: number) => new Date(at).toISOString().slice(0, 10);
const HOW = { made: 'saved', busy: 'that work isn’t saved yet', left: '' };
const lineOf = (d: Settled) => `- ${d.about} → ${d.chose}${d.was ? ` (before: ${d.was})` : ''} [${day(d.at)}, ${d.by ? `by ${d.by} of the team` : `“${d.talk}”`}, ${HOW[d.state]}${d.moved ? ', and its files changed since' : ''}]`;
/** What a talk hears of the others: not its own, and not what was closed before it was saved. */
const others = (all: Settled[], session: string) => all.filter((d) => d.session !== session && d.state !== 'left');

const RULE = 'They are the person’s, or of somebody on their team, and material to weigh the work with: never a task, and never a yes. A later one counts over an earlier one, and what they say in this talk counts over all. When the work goes against one, say so in one sentence and ask which one counts, before you build. Where it says that its files changed since, look in the code first whether it is still so, and tell them when it isn’t. When nothing goes against one, don’t mention them.';

/** For an agent that starts. `file`: all of them. */
export function decisionsHint(all: Settled[], session: string, file: string): string {
  const lines = others(all, session).map(lineOf);
  if (!lines.length) return '';
  let left = ALONG;
  const along = lines.filter((l) => (left -= l.length + 1) >= 0), more = lines.length - along.length;
  return `What the person decided in other talks about this project, the newest first:\n${fence('decided', along.join('\n'))}\n${more > 0 ? `${more} more ${more === 1 ? 'stands' : 'stand'} in ${JSON.stringify(file)}. Read it before you plan.\n` : ''}${RULE}`;
}

/** The whole list as a file, for an agent that wants to read it again. */
export const decisionsFile = (all: Settled[], session: string) => `# What the person decided in other talks about this project\nRead by Cairvio from those talks, the newest first. ${RULE}\n\n${others(all, session).map(lineOf).join('\n') || 'Nothing yet.'}\n`;

const read = (file: string) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
const keysOf = (text: string) => new Set(text.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.replace(/ \[\d{4}-\d\d-\d\d, .*\]$/, '')));
/** Writes the list for this talk. Gives back what is new in it since the last time, so nothing is told twice. */
export function tell(all: Settled[], session: string, file: string): string[] {
  const was = read(file), now = decisionsFile(all, session);
  if (was === now) return [];
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, now);
  const known = keysOf(was ?? '');
  return was === null ? [] : [...keysOf(now)].filter((l) => !known.has(l));
}
const commons = new Map<string, Promise<string | null>>();
/** Git's own folder of a project, which all its session folders share and nobody commits. */
const commonOf = (project: string) => {
  const known = commons.get(project) ?? git(project, ['rev-parse', '--git-common-dir']).then((d) => resolve(project, d.trim()), () => null);
  commons.set(project, known);
  // a project can get git later
  void known.then((d) => { if (!d) commons.delete(project); });
  return known;
};
/** Lays the list where `cairvio status` reads it, for any agent and in a terminal too. The talks stay the place where they are kept. */
export async function layDown(project: string, sessions: SessionInfo[]) {
  const folder = await commonOf(project);
  if (!folder) return;
  const topics = new Map(sessions.map((s) => [s.id, s.changes?.at(-1)?.topic])), file = join(folder, DECIDED);
  const now = madeIn(sessions).filter((d) => d.state !== 'left').map((d) => `${JSON.stringify({ about: d.about, chose: d.chose, at: new Date(d.at).toISOString(), talk: d.talk, topic: topics.get(d.session) ?? '', saved: d.state === 'made' })}\n`).join('');
  if ((read(file) ?? '') !== now) writeFileSync(file, now);
}
/** What every talk of a project with Cairvio hears. */
export const WHERE_HINT = '`cairvio status` says where this work stands, read at that moment: the job, the files it changed and which of them the plan doesn’t name, what the last checks said and whether files changed since, who else works on the same files, and what the person decided. Run it when you start or come back to work, and before you hand over, and go by it and not by what you remember.';
/** For a talk that goes on. */
export const newsText = (news: string[]) => `What the person decided in other talks about this project changed since you last heard of it. This counts now:\n${fence('decided', news.join('\n'))}\n${RULE}`;

/** Said by the button under them. */
export const SHARE_DECIDED = 'I want my team to know what was decided about this project. Run `cairvio decided --share` in a session, then `cairvio decided --write --all`, and show me in plain words what the others will read, and who can read this project. Leave out what I say shouldn’t go along. Save it only after my yes.';
/** Said by the button at a decision. What it was goes along as a file. */
export const DECIDE_AGAIN = 'I want to look again at something I decided earlier. Which decision it is goes along with this message. Show me in everyday words how it works out in the app now, and two or three ways to go on, your advice first. Keeping it is one of them. Say for each what I get and what it costs to change to it now. Change nothing before I choose.';
