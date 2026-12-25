import { keyOfAddress } from './online';
import type { Gh } from './pulls';

export interface There { private?: boolean; full_name?: string; clone_url?: string }
/** Asked before anything goes there: it can have been made public, shared or given another name on GitHub's own page, and GitHub sends the old name on to the new one. */
export async function onlyMine(ask: Gh, folder: string, { repo, address }: { repo: string; address: string }, known?: There): Promise<void> {
  const there = known ?? JSON.parse(await ask(folder, ['api', `repos/${repo}`])) as There;
  if (there.private !== true) throw Error(`${repo} is public on GitHub, so Cairvio puts nothing there. Make it private first.`);
  if (there.full_name?.toLowerCase() !== repo.toLowerCase() || keyOfAddress(there.clone_url ?? '') !== keyOfAddress(address)) throw Error(`${repo} has another name or owner on GitHub now, so Cairvio puts nothing there. Turn this off and on again to make a new one.`);
  const who = JSON.parse(await ask(folder, ['api', `repos/${repo}/collaborators`])) as unknown[];
  if (who.length > 1) throw Error(`${repo} is shared with someone else on GitHub, so Cairvio puts nothing there. Take them off it first.`);
}
