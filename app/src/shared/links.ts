/** What kind of destination a link points to, for its icon and tint. */
export type LinkKind =
  | 'pr'
  | 'issue'
  | 'discussion'
  | 'commit'
  | 'release'
  | 'checks'
  | 'diff'
  | 'file'
  | 'repo'
  | 'app'
  | 'page'
  | 'web';

/** What a link leads to, in words a person reads at a glance. */
export interface LinkFace {
  kind: LinkKind;
  name: string;
  /** What stands small behind the name. */
  at?: string;
  /** Extra context shown in the hover card. */
  hint?: string;
}

/** The app that was just built, on this computer. A click on it opens the app beside the timeline. */
export const LOCAL = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?#]|$)/;

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const GITHUB_NON_REPO = new Set(['about', 'advisories', 'apps', 'collections', 'customer-stories', 'enterprise', 'events', 'explore', 'features', 'login', 'marketplace', 'notifications', 'orgs', 'pricing', 'resources', 'search', 'security', 'settings', 'signup', 'solutions', 'sponsors', 'topics', 'users']);
const GITLAB_NON_REPO = new Set(['-', 'admin', 'dashboard', 'explore', 'groups', 'help', 'profile', 'projects', 'search', 'users']);
const DOC_EXT = /\.(?:md|mdx|markdown|txt|rst|adoc)$/i;

/** Whether a link target is allowed in rendered markdown (https, local preview app, or optional relative doc link). */
export function isSafeHref(href: string, allowRelative = false): boolean {
  const s = href.trim();
  if (!s) return false;
  if (/^https?:\/\//i.test(s)) {
    try {
      const url = new URL(s);
      if (url.username || url.password || !url.hostname) return false;
      return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname));
    } catch { return false; }
  }
  return allowRelative && !s.includes(':') && !/^[/\\]{2}/.test(s);
}

const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
const safeDecodePath = (s: string) => { try { return decodeURI(s); } catch { return s; } };

function lineRange(hash: string): string {
  const m = /^#L(\d+)(?:-L?(\d+))?$/i.exec(hash);
  if (!m) return '';
  return m[2] && m[2] !== m[1] ? `:${m[1]}-${m[2]}` : `:${m[1]}`;
}

const shortRef = (ref: string) => (/^[0-9a-f]{12,40}$/i.test(ref) ? ref.slice(0, 7) : ref);

function formatCompare(raw: string): string {
  const m = /^(.+?)\.{2,3}(.+)$/.exec(raw);
  if (!m) return shortRef(safeDecode(raw));
  return `${shortRef(safeDecode(m[1]!))}…${shortRef(safeDecode(m[2]!))}`;
}

function ownWords(said: string, host: string): string {
  if (!said) return '';
  if (/^(?:https?:\/\/|www\.|(?:javascript|data|vbscript|file):)/i.test(said)) return '';
  const low = said.toLowerCase();
  if (host && (low === host || low.startsWith(`${host}/`))) return '';
  return said;
}

const matchesAny = (own: string, candidates: string[]) => !own || candidates.some((c) => c.toLowerCase() === own.toLowerCase());

function isNumberedGeneric(own: string, repo: string, full: string, sigil: '#' | '!', num: string, labels: string[]): boolean {
  if (!own) return true;
  const low = own.toLowerCase();
  const base = [`${sigil}${num}`, `#${num}`, `${repo}${sigil}${num}`, `${full}${sigil}${num}`];
  if (base.some((b) => b.toLowerCase() === low)) return true;
  return labels.some((w) => low === `${w} ${num}` || low === `${w} #${num}` || low === `${w} ${sigil}${num}`);
}

function numberedFace(kind: 'pr' | 'issue' | 'discussion', full: string, repo: string, rest: string[], own: string, gitlab: boolean): LinkFace {
  const num = /^\d+$/.test(rest[0] ?? '') ? rest[0]! : '';
  const title = kind === 'pr' ? (gitlab ? 'Merge request' : 'Pull request') : kind === 'issue' ? 'Issue' : 'Discussion';
  if (!num) {
    const plural = `${title}s`;
    return { kind, name: matchesAny(own, [plural]) ? plural : own, at: repo, hint: `${plural} · ${full}` };
  }
  const sigil = kind === 'pr' && gitlab ? '!' : '#';
  const tag = `${repo}${sigil}${num}`;
  const tab = kind === 'pr' && rest[1] && /^(?:files|commits|checks|changes|diffs)$/.test(rest[1]) ? rest[1] : '';
  const aliases = kind === 'pr' ? (gitlab ? ['mr', 'merge request'] : ['pr', 'pull', 'pull request']) : kind === 'issue' ? ['issue', 'card'] : ['discussion'];
  const custom = isNumberedGeneric(own, repo, full, sigil, num, aliases) ? '' : own;
  return { kind, name: custom || tag, ...(custom ? { at: tag } : {}), hint: `${title} ${sigil}${num}${tab ? ` (${tab})` : ''} · ${full}` };
}

function commitFace(full: string, repo: string, rest: string[], own: string): LinkFace | null {
  const sha = rest[0] ?? '';
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) return null;
  const short = sha.slice(0, 7);
  const custom = matchesAny(own, [sha, short, `commit ${sha}`, `commit ${short}`, `${repo}@${short}`]) ? '' : own;
  return { kind: 'commit', name: custom || short, at: custom ? `${repo}@${short}` : repo, hint: `Commit ${short} · ${full}` };
}

function releaseFace(full: string, repo: string, rest: string[], own: string, gitlab: boolean): LinkFace {
  const tag = !gitlab && rest[0] === 'tag' && rest[1] ? safeDecode(rest.slice(1).join('/')) : gitlab && rest[0] && rest[0] !== 'new' ? safeDecode(rest.join('/')) : '';
  const label = tag || (!gitlab && rest[0] === 'latest' ? 'Latest release' : 'Releases');
  const custom = matchesAny(own, [label, ...(tag ? [`release ${tag}`, `tag ${tag}`] : [])]) ? '' : own;
  return { kind: 'release', name: custom || label, at: repo, hint: `${tag ? `Release ${tag}` : label} · ${full}` };
}

function checksFace(full: string, repo: string, rest: string[], own: string, gitlab: boolean): LinkFace {
  if (gitlab) {
    const id = /^\d+$/.test(rest[0] ?? '') ? rest[0]! : '';
    const label = id ? `Pipeline #${id}` : 'Pipelines';
    const custom = matchesAny(own, [label, ...(id ? [`pipeline ${id}`, `#${id}`] : [])]) ? '' : own;
    return { kind: 'checks', name: custom || label, at: repo, hint: `${label} · ${full}` };
  }
  if (rest[0] === 'runs' && /^\d+$/.test(rest[1] ?? '')) {
    const id = rest[1]!, label = `Run #${id}`;
    const custom = matchesAny(own, [label, `run ${id}`, `#${id}`]) ? '' : own;
    return { kind: 'checks', name: custom || label, at: repo, hint: `Workflow run #${id} · ${full}` };
  }
  if (rest[0] === 'workflows' && rest[1]) {
    const file = safeDecode(rest[1]);
    const custom = matchesAny(own, [file]) ? '' : own;
    return { kind: 'checks', name: custom || file, at: repo, hint: `Workflow ${file} · ${full}` };
  }
  const custom = matchesAny(own, ['Checks', 'Actions']) ? '' : own;
  return { kind: 'checks', name: custom || 'Checks', at: repo, hint: `Actions · ${full}` };
}

function fileFace(full: string, repo: string, rest: string[], hash: string, own: string): LinkFace | null {
  if (!rest.length) return null;
  if (rest.length === 1) {
    const ref = safeDecode(rest[0]!);
    const custom = matchesAny(own, [full, ref]) ? '' : own;
    return { kind: 'repo', name: custom || full, at: ref, hint: `Branch ${ref} · ${full}` };
  }
  const parts = rest.slice(1).map(safeDecode);
  const filePath = parts.join('/'), base = parts.at(-1)!, lines = lineRange(hash), label = `${base}${lines}`;
  const custom = matchesAny(own, [label, base, filePath, `${filePath}${lines}`, `${filePath}${hash}`]) ? '' : own;
  return { kind: 'file', name: custom || label, at: repo, hint: `${filePath}${lines} · ${full}` };
}

function forgeItem(full: string, repo: string, section: string, rest: string[], hash: string, own: string, gitlab: boolean): LinkFace | null {
  if ((!gitlab && (section === 'pull' || section === 'pulls')) || (gitlab && section === 'merge_requests')) return numberedFace('pr', full, repo, rest, own, gitlab);
  if (section === 'issues') return numberedFace('issue', full, repo, rest, own, gitlab);
  if (!gitlab && section === 'discussions') return numberedFace('discussion', full, repo, rest, own, false);
  if (section === 'commit') return commitFace(full, repo, rest, own);
  if (section === 'releases') return releaseFace(full, repo, rest, own, gitlab);
  if ((!gitlab && section === 'actions') || (gitlab && section === 'pipelines')) return checksFace(full, repo, rest, own, gitlab);
  if (section === 'compare' && rest.length) {
    const raw = rest.join('/'), spec = formatCompare(raw);
    const custom = matchesAny(own, [spec, safeDecode(raw)]) ? '' : own;
    return { kind: 'diff', name: custom || spec, at: repo, hint: `Compare ${spec} · ${full}` };
  }
  if (section === 'blob' || section === 'tree') return fileFace(full, repo, rest, hash, own);
  return null;
}

function repoFace(full: string, own: string): LinkFace {
  const custom = matchesAny(own, [full]) ? '' : own;
  return { kind: 'repo', name: custom || full, ...(custom ? { at: full } : {}), hint: `Repository · ${full}` };
}

function githubFace(segments: string[], hash: string, own: string): LinkFace | null {
  if (segments.length < 2 || GITHUB_NON_REPO.has(segments[0]!.toLowerCase())) return null;
  const owner = safeDecode(segments[0]!), repo = safeDecode(segments[1]!).replace(/\.git$/, '');
  if (!owner || !repo) return null;
  const full = `${owner}/${repo}`;
  return segments.length === 2 ? repoFace(full, own) : forgeItem(full, repo, segments[2]!, segments.slice(3), hash, own, false);
}

function gitlabFace(host: string, segments: string[], hash: string, own: string): LinkFace | null {
  if (!segments.length || GITLAB_NON_REPO.has(segments[0]!.toLowerCase())) return null;
  const dash = segments.indexOf('-');
  if (dash >= 2 && segments[dash + 1]) {
    const project = segments.slice(0, dash).map(safeDecode);
    const repo = project.at(-1)!.replace(/\.git$/, '');
    const full = [...project.slice(0, -1), repo].join('/');
    return repo ? forgeItem(full, repo, segments[dash + 1]!, segments.slice(dash + 2), hash, own, true) : null;
  }
  if (host !== 'gitlab.com' && !host.startsWith('gitlab.')) return null;
  if (segments.length < 2) return null;
  const owner = safeDecode(segments[0]!), repo = safeDecode(segments[1]!).replace(/\.git$/, '');
  if (!owner || !repo) return null;
  const full = `${owner}/${repo}`;
  return segments.length === 2 ? repoFace(full, own) : forgeItem(full, repo, segments[2]!, segments.slice(3), hash, own, true);
}

function pageFace(href: string, said: string): LinkFace {
  if (href.includes(':')) return { kind: 'page', name: said || href };
  const [rawPath = '', rawHash = ''] = href.split('#', 2);
  const path = safeDecodePath(rawPath).replace(/\/$/, '');
  const lines = rawHash ? lineRange(`#${rawHash}`) : '';
  const base = path.split('/').filter(Boolean).at(-1) ?? '';
  const kind: LinkKind = base && /\.[a-z0-9]{1,8}$/i.test(base) && !DOC_EXT.test(base) ? 'file' : 'page';
  if (!lines) {
    if (said && !matchesAny(said, [href, rawPath, path, base])) return { kind, name: said };
    return base ? { kind, name: base, ...(path && path !== base ? { hint: path } : {}) } : { kind: 'page', name: said || href };
  }
  const label = base ? `${base}${lines}` : href;
  const custom = matchesAny(said, [href, rawPath, path, base, label]) ? '' : said;
  const hint = path && path !== base ? `${path}${lines}` : undefined;
  return { kind, name: custom || label, ...(custom ? { at: label } : {}), ...(hint ? { hint } : {}) };
}

/** The face of a link. Its own words count, unless they are only the address or a generic shorthand again. */
export function faceOf(href: string, words: string): LinkFace {
  const said = words.trim();
  let url: URL;
  try { url = new URL(href); } catch { return pageFace(href, said); }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const own = ownWords(said, host);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { kind: 'web', name: own };
  const path = safeDecodePath(url.pathname).replace(/\/$/, '');
  if (LOCAL_HOSTS.has(url.hostname)) return { kind: 'app', name: own || 'Your app', ...(path && !own ? { at: path } : {}) };
  const segments = url.pathname.split('/').filter(Boolean);
  const rich = host === 'github.com' ? githubFace(segments, url.hash, own) : gitlabFace(host, segments, url.hash, own);
  if (rich) return rich;
  return { kind: 'web', name: own || host, ...(own ? { at: host } : {}) };
}
