import type { Unfinished } from '../shared/everywhere';
import type { SessionInfo } from '../shared/types';
import { foldersOf, git, mainOf, topicAt, treeOf } from './changes';
import { secretIn, secretsSent } from './keys-sent';

/** Where unfinished work stands online: apart from main, so nothing that is live changes. */
export const APART = 'unfinished/';
const online = 'refs/remotes/origin/';

/** Main as it is online, by whatever name. */
async function mainThere(path: string): Promise<string> {
  const main = await mainOf(path), there = main.replace('refs/heads/', online);
  return await git(path, ['rev-parse', '-q', '--verify', there]).then(() => there, () => main);
}
/** A title can be the first thing the person typed, and it goes along. */
const safe = (title: string) => (secretIn('title', title) ? 'Work without a name' : title);

/** The sessions of a project with work that isn't on main online yet. Read from git here, so what is online is what git last heard. */
export async function unfinishedIn(path: string, key: string, sessions: SessionInfo[], names: (s: SessionInfo) => string[]): Promise<(Unfinished & { session: string })[]> {
  const main = await mainThere(path), folders = await foldersOf(path), out: (Unfinished & { session: string })[] = [];
  for (const s of sessions) {
    if (s.project !== path) continue;
    const topic = await topicAt(path, names(s)), folder = topic && folders.get(topic);
    if (!topic || !folder) continue;
    try {
      const steps = Number((await git(folder, ['rev-list', '--count', 'HEAD', `^${main}`])).trim()), files = (await git(folder, ['status', '--porcelain'])).split('\n').filter(Boolean).length;
      if (!steps && !files) continue;
      const there = (await git(folder, ['rev-parse', '-q', '--verify', `${online}${APART}${topic}^{tree}`]).catch(() => '')).trim();
      out.push({ key, topic, title: safe(s.title), steps, files, session: s.id, ...(there && there === await treeOf(folder) ? { sent: true as const } : {}) });
    } catch { /* its folder is being made or cleared away */ }
  }
  return out;
}

/** Sends the work as it is now, with what isn't committed. The session's own folder and branch stay as they are. */
export async function sendAlong(path: string, topic: string, title: string): Promise<void> {
  const folder = (await foldersOf(path)).get(topic);
  if (!folder) throw Error('This work has no folder anymore.');
  const to = `refs/heads/${APART}${topic}`, own = `refs/cairvio/sent/${topic}`, away = () => { throw Error('It couldn’t be sent now. Is this computer online?'); };
  if (secretIn('name', topic)) throw Error('Nothing was sent: the name of this work holds what looks like a key.');
  // asked there, not read here: what git remembers can be of another place, or never have been sent
  const heads = new Map((await git(folder, ['ls-remote', '--heads', 'origin'], { GIT_TERMINAL_PROMPT: '0' }, 60_000).catch(away)).split('\n').filter(Boolean).map((l) => l.split('\t').reverse() as [string, string]));
  const here = (h: string) => git(folder, ['cat-file', '-e', `${h}^{commit}`]).then(() => true, () => false);
  // what is online and not here yet is fetched, or all of this project would count as new
  if (!(await Promise.all([...heads.values()].map(here))).every(Boolean)) await git(folder, ['fetch', '-q', 'origin'], { GIT_TERMINAL_PROMPT: '0' }, 10 * 60_000).catch(away);
  const known = (await Promise.all([...new Set(heads.values())].map((h) => here(h).then((is) => (is ? [`^${h}`] : []))))).flat();
  const made = (await git(folder, ['-c', 'user.name=Cairvio', '-c', 'user.email=cairvio@localhost', '-c', 'commit.gpgsign=false', 'commit-tree', await treeOf(folder), '-p', 'HEAD', '-m', `Unfinished: ${safe(title)}`])).trim();
  const bad = await secretsSent(folder, [made, ...known]);
  if (bad) throw Error(`Nothing was sent: ${bad.file} holds what looks like ${bad.kind}.`);
  const was = heads.get(to) ?? '', sent = (await git(folder, ['rev-parse', '-q', '--verify', own]).catch(() => '')).trim(), taken = () => Error('Other work stands there under this name, so nothing was sent.');
  // only what this computer sent there itself is written over, or what is in the work here already
  if (was && was !== sent && !await git(folder, ['merge-base', '--is-ancestor', was, made]).then(() => true, () => false)) throw taken();
  await git(folder, ['push', `--force-with-lease=${to}:${was}`, 'origin', `${made}:${to}`], { GIT_TERMINAL_PROMPT: '0' }, 10 * 60_000).catch((e) => { if (/stale info|rejected/.test(String(e))) throw taken(); away(); });
  await git(folder, ['update-ref', own, made]);
  await git(folder, ['update-ref', `${online}${APART}${topic}`, made]);
}

/** What the session here is asked, to go on with it. The branch is fetched first. */
export async function takeOver(path: string, topic: string, title: string): Promise<string> {
  if (!/^[\w][\w./-]*$/.test(topic) || topic.includes('..')) throw Error('This work can’t be found by its name.');
  await git(path, ['fetch', 'origin', `+refs/heads/${APART}${topic}:${online}${APART}${topic}`], { GIT_TERMINAL_PROMPT: '0' }, 10 * 60_000).catch(() => { throw Error('That work isn’t online, or GitHub can’t be reached now.'); });
  return `/work Go on with “${title.replace(/[“”\s]+/g, ' ').trim()}”, which I began on another computer. It stands on the branch origin/${APART}${topic}. Make your own folder first, then merge that branch into it, look at what is done and what is left, and tell me before you go on.`;
}
