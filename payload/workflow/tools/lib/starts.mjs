// The rules of "the app starts" check (starts.mjs), pure: which addresses the server claims as a whole folder and which of them
// are also a folder of the page's own files (the route then gets the page's files in the built app, while the dev server still
// serves them: "works on my machine"), how the check sees that the main screen is up, and which critical walks run.
import { createHash } from 'node:crypto';
import { inMode } from './standalone.mjs';
const COMMENT = /^\s*(?:\/\/|\*|\/\*|#)/;
const SEG = String.raw`[\w.~-]+`;
// '/map/*', '/map/:rest', '/map/{*any}', '/map/[...slug]': everything under /map/ (a root catch-all like '*' is the page fallback)
const WILD = new RegExp(String.raw`["'\`](\/${SEG}(?:\/${SEG})*)\/(?:\*|:\w|\{|\[\.\.\.)`, 'g');
// pathname.startsWith('/map/'), url.startsWith('/map')
const STARTS = new RegExp(String.raw`startsWith\(\s*["'\`](\/${SEG}(?:\/${SEG})*)\/?["'\`]`, 'g');
// app.use('/map', router): a router mounted on a folder
const MOUNT = new RegExp(String.raw`\.use\(\s*["'\`](\/${SEG}(?:\/${SEG})*)\/?["'\`]\s*,`, 'g');
// /^\/map\//: a pattern that opens with the folder
const FILES_OUT = /\bstatic\b|serveStatic|sendFile|createReadStream|servePage/i;
const PATTERN = /\/\^\\\/([\w.~-]+(?:\\\/[\w.~-]+)*)\\\//g;

// the server's own addresses: claiming all of /api/ is the rule, and a src/web/api/ folder holds fetch helpers the build bundles
const OWN = /^api(?:\/|$)/;

/** The folders the server's code claims every address under, its own /api/ left out: [{ prefix ('map' or 'map/tiles'), line }]. */
export function prefixClaims(text) {
  const out = [];
  text.split('\n').forEach((l, i) => {
    if (COMMENT.test(l)) return;
    const add = (p) => { const prefix = p.replace(/^\/+|\/+$/g, '').replace(/\\\//g, '/'); if (prefix && !OWN.test(prefix) && !out.some((c) => c.prefix === prefix && c.line === i + 1)) out.push({ prefix, line: i + 1 }); };
    // a line that serves files as they are (express.static, serveStatic, sendFile) is how the page's files get out, not a claim
    if (FILES_OUT.test(l)) return;
    for (const re of [WILD, STARTS, PATTERN, MOUNT]) for (const m of l.matchAll(re)) add(m[1]);
  });
  return out;
}

const MIN_WHY = 8; // a reason, not a word: "ok" says nothing
const plain = (file) => file.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');

/**
 * The reason "starts.exact" gives for a claim ({ "src/server/app.ts": { "/map/": "<why>" } }), or null. The text cannot tell
 * which addresses a handler hands back (a test kept in a variable, a sentinel it returns), so the project says it, with why.
 */
function exactWhy(exact, c) {
  const routes = Object.entries(exact ?? {}).find(([file]) => plain(file) === plain(c.file))?.[1];
  if (routes !== undefined && (routes === null || typeof routes !== 'object' || Array.isArray(routes))) return { shape: true };
  const entry = Object.entries(routes ?? {}).find(([prefix]) => prefix.replace(/^\/+|\/+$/g, '') === c.prefix);
  return entry ? entry[1] : null;
}

/**
 * The claims that land on a folder of page files: `claims` [{ file, prefix, line }], `folders` the page folders as paths from
 * the project ('src/web/map'), `roots` the folders the page is served from ('src/web/'). One plain line each. `exact`
 * ("starts.exact") names routes known to take exact addresses only: let through with a sentence of why, else a line of its own.
 */
export function overlapLines(claims, folders, roots, exact = {}) {
  const lines = [];
  for (const c of claims) {
    const hit = roots.map((r) => `${r.replace(/\/?$/, '/')}${c.prefix}`).find((d) => folders.includes(d));
    if (!hit) continue;
    const why = exactWhy(exact, c);
    if (typeof why === 'string' && why.trim().length >= MIN_WHY) continue;
    if (why?.shape) lines.push(`${c.file}:${c.line}: "starts.exact" names ${c.file} without its routes: write { "/${c.prefix}/": "<why>" } under it`);
    else if (why !== null) lines.push(`${c.file}:${c.line}: "starts.exact" lets the route under /${c.prefix}/ through without a reason: say in a sentence why it takes exact addresses only`);
    else lines.push(inMode`${c.file}:${c.line}: the server claims every address under /${c.prefix}/, and ${hit}/ holds the page's own files there, so a request for one of them reaches the route instead (how a page works on the dev server and breaks in the built app). Give the route exact addresses (the server's own under /api/), or move the folder; a route whose handler hands every other address back goes in workflow/config/gate.json as "starts": { "exact": { "${c.file}": { "/${c.prefix}/": "<why>" } } }`);
  }
  return lines;
}

/**
 * An expression for the page that is true once the main screen shows: the words or the element `see` names (css:<selector>),
 * else anything a person can see (text, a picture, a drawing).
 */
export function mainScreenShown(see) {
  if (see?.startsWith('css:')) return `(() => { const e = document.querySelector(${JSON.stringify(see.slice(4))}); return !!e && e.getClientRects().length > 0; })()`;
  if (see) return `!!document.body && document.body.innerText.toLowerCase().includes(${JSON.stringify(see.toLowerCase())})`;
  return `(() => { const b = document.body; if (!b) return false; if (b.innerText.trim()) return true;
    return [...b.querySelectorAll('canvas, svg, img, video')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }); })()`;
}

/** How many critical walks a prototype walks: the three to five paths a person cannot do without, not every screen. */
export const PROTOTYPE_WALKS = 5;
/** The seconds the critical walks get together, on each way the app runs: over it, the gate names the slowest (advice). */
export const WALK_SECONDS = 60;

/**
 * Which critical walks run, in every phase (names sorted): { run, later }. A prototype walks the first five; the rest wait for
 * pilot, said in an advice line, since screens there change every day and the walks must stay quick.
 */
export function criticalToWalk(names, phase) {
  const cap = phase === 'prototype' ? PROTOTYPE_WALKS : Infinity;
  return { run: names.slice(0, cap), later: names.slice(cap) };
}

/** The advice lines for the walks: those left for pilot, and a run over the time (`took`: [[server, [[walk, ms]]]]). */
export function walkAdvice(later, took) {
  const out = [];
  if (later.length) out.push(`advice: ${PROTOTYPE_WALKS + later.length} walks are marked "critical": true; a prototype walks five and leaves ${later.join(', ')} until pilot: keep the three to five paths a person cannot do without (tests/smoke/)`);
  for (const [server, times, all = Infinity] of took) {
    // side by side they take less than their times together
    const ms = Math.min(all, times.reduce((n, [, t]) => n + t, 0));
    if (ms <= WALK_SECONDS * 1000) continue;
    const [name, t] = [...times].sort((a, b) => b[1] - a[1])[0];
    out.push(`advice: the critical walks took ${Math.round(ms / 1000)} s on ${server}, over ${WALK_SECONDS} s: ${name} is the slowest (${Math.round(t / 1000)} s); give it fewer steps or a quicker answer`);
  }
  return out;
}

/**
 * The key of "the same code" for a walk: the commit, the uncommitted change and the walk's own text. A walk that failed and
 * then passes under the same key is flaky, like a test (lib/testcache.mjs).
 */
export function walkKey(head, diff, walkText) {
  return createHash('sha1').update(`${head}\0${diff}\0${walkText}`).digest('hex').slice(0, 16);
}
