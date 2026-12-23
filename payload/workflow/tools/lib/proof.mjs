// The proof page of a change: what it promised, what shows each promise, and what nobody could check. The Cairvio window makes the page;
// it is kept in git's own folder on this computer, so it is never committed. When the change becomes a pull request on GitHub, the page
// goes there too (GitHub's pull request artifacts, a preview). Whatever goes wrong with that is one line, never a reason to stop.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** The name of the page on a pull request: the same name again replaces the page. */
export const ARTIFACT = 'cairvio-proof';

/** Tests, docs and the project's own lists follow from a change, so they don't make it another change. */
export const FOLLOWS = /^(?:tests?|docs?|\.cairvio|workflow)\/|(?:^|\/)(?:package-lock\.json|[^/]+\.(?:md|test\.\w+))$/;

const TESTS = /^tests?\/|(?:^|\/)(?:package-lock\.json|[^/]+\.test\.\w+)$/;

const markOf = (raw, counts) => {
  const all = raw.replace(/^:|\0$/g, '').split('\0:').filter((r) => counts(r.split('\0')[1] ?? '')).join('\n');
  return all && createHash('sha256').update(all).digest('hex').slice(0, 16);
};
/** One mark for the code of a change, from `git diff --raw --no-abbrev --no-renames -z`. Empty when no code changed. */
export const codeMark = (raw) => markOf(raw, (path) => !FOLLOWS.test(path));
/** The same for its tests and the versions they ran with: the page says that they passed. Docs are left out, because --finish writes some again. */
export const testMark = (raw) => markOf(raw, (path) => TESTS.test(path));

/** Where the proof of a session's branch is kept. `commonDir`: git's own folder, shared by every session folder. */
export function proofFiles(commonDir, topic) {
  const at = join(commonDir, 'cairvio-proof');
  return { folder: at, page: join(at, `${topic}.html`), about: join(at, `${topic}.json`) };
}

/** The pictures stand between these marks, so the page can also go without them. */
export const PICTURES = ['<!--pictures-->', '<!--/pictures-->'];
export const withoutPictures = (page) => page.split(PICTURES[0]).map((part, i) => (i ? `<p class="dim">The pictures are only on the computer that made them.</p>${part.slice(part.indexOf(PICTURES[1]) + PICTURES[1].length)}` : part)).join('');

const KEPT = 'The proof page stays on this computer';
const firstLine = (r) => (r.stderr || r.error?.message || r.stdout || 'no answer').trim().split('\n')[0].slice(0, 200);

/**
 * Puts the proof page on the pull request at `url`, for commit `head`, and returns the line to print. `git(...args)` runs in the
 * session's folder and may throw; `gh(args, input, options)` is ghRun.
 */
export function shareProof({ topic, url, base, head, git, gh }) {
  try {
    const { page, about } = proofFiles(resolve(git('rev-parse', '--path-format=absolute', '--git-common-dir')), topic);
    if (!existsSync(page) || !existsSync(about)) return 'No proof page for this change: the Cairvio window makes one when work is handed over there.';
    const raw = git('diff', '--raw', '--no-abbrev', '--no-renames', '-z', base, head), known = JSON.parse(readFileSync(about, 'utf8'));
    if (known.code !== codeMark(raw) || known.tests !== testMark(raw)) return `${KEPT}: it is about other code than this commit. Something changed after it was made, or main changed the same files.`;
    const [, repo, number] = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/.exec(url) ?? [];
    if (!repo) return `${KEPT}: only github.com can show it on a pull request.`;
    let open = false;
    try { open = git('config', '--type=bool', '--get', 'cairvio.publicProof') === 'true'; } catch { /* not set */ }
    if (!open) {
      const seen = gh(['repo', 'view', repo, '--json', 'visibility', '--jq', '.visibility'], undefined, { timeout: 15_000 });
      // everyone can read a public repo, and the pictures can show the person's own data
      if (seen.status !== 0 || !/^(?:PRIVATE|INTERNAL)$/.test(seen.stdout.trim())) {
        return seen.status === 0 ? `${KEPT}, because everyone can read this repository. To share it anyway: git config cairvio.publicProof true` : `${KEPT}: GitHub didn't say who can read this repository (${firstLine(seen)}).`;
      }
    }
    const whole = readFileSync(page, 'utf8');
    const put = (body) => gh(['api', '-X', 'PUT', `repos/${repo}/pulls/${number}/artifacts/${ARTIFACT}`, '--input', '-'], JSON.stringify({ type: 'embedded_html', body, commit_oid: head }), { timeout: 45_000 });
    let sent = put(whole);
    if (sent.status === 0) return `Proof page: on the pull request, under Artifacts (${ARTIFACT}).`;
    // GitHub doesn't say how large a page may be
    if (whole.includes(PICTURES[0]) && /HTTP (?:400|413|422)/.test(`${sent.stderr}${sent.stdout}`)) {
      sent = put(withoutPictures(whole));
      if (sent.status === 0) return `Proof page: on the pull request, under Artifacts (${ARTIFACT}), without the pictures: GitHub refused it with them.`;
    }
    const why = firstLine(sent);
    return `${KEPT}: GitHub didn't take it (${why}).${/HTTP 404/.test(why) ? ' It is a preview: switch on "Pull Request Artifacts" under Feature preview on GitHub.' : ''}`;
  } catch (e) {
    return `${KEPT}: ${(e.stderr?.toString() || e.message || String(e)).trim().split('\n')[0]}`;
  }
}
