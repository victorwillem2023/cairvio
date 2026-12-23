/** What a link leads to, in words a person reads at a glance. */
export interface LinkFace { kind: 'app' | 'work' | 'page' | 'web'; name: string; /** What stands small behind the name. */ at?: string }

const NAMED: Record<string, string> = { pull: 'Pull request', issues: 'Card', commit: 'Commit', releases: 'Release', actions: 'Checks' };

/** The face of a link. Its own words count, unless they are only the address again. */
export function faceOf(href: string, words: string): LinkFace {
  const said = words.trim();
  let url: URL;
  try { url = new URL(href); } catch { return { kind: 'page', name: said || href }; }
  const own = said && !/^(?:https?:\/\/|www\.)/i.test(said) ? said : '';
  let path = url.pathname;
  try { path = decodeURI(path); } catch { /* a stray % in it: then it is shown as it stands */ }
  path = path.replace(/\/$/, '');
  if (['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return { kind: 'app', name: own || 'Your app', ...(path && !own ? { at: path } : {}) };
  const host = url.hostname.replace(/^www\./, '');
  const [, repo, what, id] = /^\/[^/]+\/([^/]+)\/(pull|issues|commit|releases|actions)(?:\/([\w.-]+))?/.exec(url.pathname) ?? [];
  if (host === 'github.com' && repo && what) return { kind: 'work', name: own || `${NAMED[what]}${/^\d+$/.test(id ?? '') ? ` ${id}` : ''}`, at: repo };
  return { kind: 'web', name: own || host, ...(own ? { at: host } : {}) };
}
