/** Notes in the computer's temporary folder or in the agent's own: nobody commits those. */
const ASIDE = /^(?:\/private)?\/(?:tmp|var\/folders)\/|[\\/]AppData[\\/]Local[\\/]Temp[\\/]|^(?:~|\/(?:home|Users)\/[^/]+|\/root|[A-Za-z]:[\\/]Users[\\/][^\\/]+)[\\/]\.claude[\\/](?:projects|plans)[\\/]/;
/** A page of text changes nothing in how an app works. */
export const isText = (path: string) => /\.(?:mdx?|txt)$/i.test(path);

/** One way to write a folder: Windows has two slashes, two ways to name a drive, and reads capitals as small letters. */
const plain = (path: string) => {
  const p = path.replaceAll('\\', '/').replace(/^\/([A-Za-z])(?=\/)/, '$1:').replace(/\/+$/, '');
  return /^[A-Za-z]:/.test(p) ? p.toLowerCase() : p;
};

/**
 * Whether what an agent writes there is no part of this work: a note for itself, or a page of text outside the project and the folders of
 * its sessions, which stand beside it. Code elsewhere still counts, because it can be of a repo this work builds on.
 */
export function isAside(path: string, project: string | undefined, topics: string[]): boolean {
  if (ASIDE.test(path)) return true;
  const at = plain(path), home = project && plain(project);
  if (!home || !isText(path) || !/^(?:~|\/|[a-z]:)/.test(at) || /(?:^|\/)\.\.(?:\/|$)/.test(at)) return false;
  const session = (name: string) => topics.some((t) => name.toLowerCase().endsWith(`-${t.toLowerCase()}`));
  // where ~ is isn't known here, so a folder with a name that is also on the way to the project can be that one
  if (at.startsWith('~/')) return at.split('/').length < 3 || !(`${home}/`.toLowerCase().includes(`/${at.split('/')[1]!.toLowerCase()}/`) || at.split('/').some(session));
  if (at.startsWith(`${home}/`)) return false;
  const beside = home.slice(0, home.lastIndexOf('/') + 1), first = at.startsWith(beside) ? at.slice(beside.length).split('/')[0]! : '';
  return !session(first);
}
