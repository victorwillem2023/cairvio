import type { Leg, Linked, SessionInfo } from '../shared/types';
import { git, mainOf } from './changes';
import { newer } from './linked';

/** Whether the online copy of a repo has this very version: only then does the app fetch what was looked at here. */
export const online = (folder: string, version: string) => Promise.all([git(folder, ['ls-remote', '--tags', 'origin', `refs/tags/${version}`]), git(folder, ['rev-parse', `refs/tags/${version}`])])
  .then(([there, here]) => there.split(/\s/)[0] === here.trim(), () => false);

/** What the first message to the engine's session says after the person's own words. */
export const forApp = (words: string, app: string, versioned: boolean) =>
  `/work ${words.trim()}\n\nThe project "${app}" waits for this.${versioned ? ' Once it is on main, make a new version of this package, because that is how the project takes it.' : ''}`;

/**
 * Sent by the program when an engine is ready, or when the person stops waiting. It holds no approval, so it never counts as the
 * person's yes. Codex can't see who said something, and the name of a package can hold any words: so it is called by its repo,
 * between quotes, which never count.
 */
export const cameIn = (leg: Leg) => (leg.byHand
  ? `This work doesn’t wait any longer for "${leg.repo}". Look there for what it needs, take that in if it is there, run the checks again, and go on with the rest. If it isn’t there yet, say what is missing.`
  : leg.version
    ? `"${leg.repo}" ${leg.version} is out now, with what this work waited for. Take that version in, run the checks again, and go on with the rest.`
    : `What this work waited for is on the main branch of "${leg.repo}" now. Take it in, run the checks again, and go on with the rest.`);

/** Whether everything in this commit is in the other one too, also when it went there as a copy with another mark. */
const holds = (folder: string, whole: string, commit: string) => git(folder, ['cherry', whole, commit]).then((s) => !/^\+/m.test(s), () => false);

/**
 * The version an engine's session brought, '' when it works without versions, or null while it isn't there yet. Another new version, or
 * a commit that isn't online on main, is not what the work waits for.
 */
export async function arrived(leg: Leg, child: Pick<SessionInfo, 'landed'> | undefined, linked: Linked[], isOnline = online): Promise<string | null> {
  const repo = linked.find((l) => l.repo === leg.repo);
  const landed = child?.landed;
  if (!repo?.path || !landed || landed === '?') return null;
  const main = await mainOf(repo.path);
  // Cairvio's own commit has no mark in what it printed. Main is looked at once, because later work there is not part of this.
  if (landed === 'main') leg.tip ??= (await git(repo.path, ['rev-parse', main]).catch(() => '')).trim() || undefined;
  else delete leg.tip;
  const commit = leg.tip ?? landed;
  if (!leg.before) return await holds(repo.path, main.replace(/^refs\/heads\//, 'refs/remotes/origin/'), commit) ? '' : null;
  if (!repo.latest || !newer(repo.latest, leg.before) || !await holds(repo.path, repo.latest, commit)) return null;
  return await isOnline(repo.path, repo.latest) ? repo.latest : null;
}
