#!/usr/bin/env node
// "The app starts": the app is started the two ways it runs, the dev server (`npm run dev`) and the built app (the build, then
// `npm start`), and its first page opened in a headless Chrome or Edge (the ui module's workflow/scripts/browser.mjs). It fails
// when a file the page loads comes back with an error or not at all, when the console shows an error, or when the main screen
// does not show. Both, because the two serve the page differently: a page can work on one and break on the other.
// The critical walks run on both as well, in every phase (tests/smoke/<name>.json with "critical": true, the few paths a person
// cannot do without; five at most in a prototype): one fails the check, one whose page reaches another computer too (the
// server's own calls are the project's to answer from recorded answers: the browser sees only the page's), one that fails and
// then passes with the same code goes on the flaky list, and over 60 s together the slowest is named (advice). First,
// without a browser: a server route that claims a whole folder of addresses (/map/*) where the page has a folder of its own
// files (src/web/map/) fails (lib/starts.mjs).
// A `checks` entry of the gate when the server, the screens or the build change, and at gate:ship ("ship": true) unless only docs, notes or tests changed.
// Settings, all optional: "starts": { "path": "/", "see": "<words, or css:<selector>, the main screen shows>",
//   "dev": "<command>", "built": "<command>", "pages": ["src/web/", "public/"],
//   "exact": { "<server file>": { "/map/": "<why its handler hands every other address back>" } },
//   "outside": ["<a host the page cannot do without in a critical walk: a map's tiles, a font>"] }
//   (built: "performance.speed.serve", else npm start; {port} in one is its port).
//   node workflow/tools/starts.mjs [--url <address>] [--no-build]   (--url: only the app running there)
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { abreast, atMost, FILE as BESIDE, roomy, withCard } from './lib/abreast.mjs';
import { buildBeside } from './lib/buildapp.mjs';
import { standalone, inMode } from './lib/standalone.mjs';
import { FILE, readLevels } from './lib/levels.mjs';
import { watchPage } from './lib/pagewatch.mjs';
import { startApp } from './lib/startapp.mjs';
import { criticalToWalk, mainScreenShown, overlapLines, prefixClaims, walkAdvice, walkKey } from './lib/starts.mjs';
import { afterRun, readRecord } from './lib/testcache.mjs';
import { keepFlaky, recordPaths } from './lib/testrun.mjs';
import { hasWeb, surfacesOf, widthsOf } from './lib/surfaces.mjs';
import { readConfig } from './lib/config.mjs';

const CODE = /\.(?:[mc]?[jt]sx?|py|go|rs)$/;
const TEST = /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[^/]+$/;
// the folders whose files the page asks for by their address ("starts.pages" names others): not src/components and the like,
// which the build bundles
const PAGE_ROOTS = ['src/web/', 'public/'];
const SKIP = new Set(['node_modules', 'dist', 'build', '.git']);
const SHOW_MS = 10000; // how long the main screen gets to show once the page has loaded
const SETTLE_MS = 1000; // what the first screen starts (a late script, a data request) gets a moment to fail

/** The folders under `dir` as paths from the project, `dir` itself not included. */
function foldersUnder(dir, depth = 4) {
  if (depth < 0 || !existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !SKIP.has(e.name))
    .flatMap((e) => { const p = `${dir.replace(/\/$/, '')}/${e.name}`; return [p, ...foldersUnder(p, depth - 1)]; });
}

/** The code files under `dir`, tests left out. */
function codeUnder(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((e) => !SKIP.has(e.name))
    .flatMap((e) => { const p = `${dir.replace(/\/$/, '')}/${e.name}`; return e.isDirectory() ? codeUnder(p) : CODE.test(p) && !TEST.test(p) ? [p] : []; });
}

/** The lines that say where a server route claims a folder of the page's own files. */
export function routeOverlaps(config) {
  const roots = (config.starts?.pages ?? PAGE_ROOTS).filter((r) => existsSync(r));
  const folders = roots.flatMap((r) => foldersUnder(r));
  const claims = codeUnder(config.security?.server ?? 'src/server/').flatMap((file) => prefixClaims(readFileSync(file, 'utf8')).map((c) => ({ ...c, file })));
  return overlapLines(claims, folders, roots, config.starts?.exact);
}

/** The ways to start the app: [{ name, command, build }], and a note for each that cannot be started. */
function serversOf(config, noBuild) {
  const scripts = (() => { try { return JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {}; } catch { return {}; } })();
  const s = config.starts ?? {};
  // a dev script that is Vite alone takes its port as an argument, not from PORT
  const dev = s.dev ?? (!scripts.dev ? null : /^\s*vite\b/.test(scripts.dev) && !/--port\b/.test(scripts.dev) ? 'npm run dev -- --port {port} --strictPort' : 'npm run dev');
  const serve = config.performance?.speed?.serve;
  const built = s.built ?? serve?.command ?? (scripts.start ? 'npm start' : null);
  const env = !s.built && serve?.command ? serve.env ?? {} : {};
  const servers = [];
  const notes = [];
  if (dev) servers.push({ name: 'the dev server', label: 'dev', command: dev, build: false });
  else notes.push(inMode`the dev server: not checked, there is no "dev" script ("starts.dev" in workflow/config/gate.json names another command)`);
  if (built) servers.push({ name: 'the built app', label: 'built', command: built, env, build: !noBuild && Boolean(scripts.build) });
  else notes.push(inMode`the built app: not checked, nothing starts it (a "start" script, or "starts.built" in workflow/config/gate.json)`);
  return { servers, notes };
}

/** The critical walks (tests/smoke/<name>.json with "critical": true): [[name, walk]]. */
function criticalWalks(wm) {
  if (!existsSync(wm.DIR)) return [];
  return readdirSync(wm.DIR).filter((f) => f.endsWith('.json')).sort().flatMap((f) => {
    const text = readFileSync(join(wm.DIR, f), 'utf8');
    let critical = false;
    try { critical = JSON.parse(text).critical === true; } catch { /* readWalk says what is wrong */ }
    return critical ? [[f.slice(0, -5), wm.readWalk(text, f.slice(0, -5))]] : [];
  });
}

/** Opens the first page in a fresh browser: the problems seen, a picture of the page when there are any. */
async function openFirst(openBrowser, base, { path, see, width, label }) {
  const b = await openBrowser({ width });
  let watch;
  const found = [];
  try {
    watch = await watchPage(b);
    try { await b.go(new URL(path, base).href); } catch (e) { found.push(`the page did not load: ${e.message}`); }
    if (!found.length) {
      try { await b.until(mainScreenShown(see), SHOW_MS); } catch { found.push(`the main screen did not show within ${SHOW_MS / 1000} seconds${see ? ` ("${see}")` : ' (the page stayed empty)'}`); }
    }
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    found.unshift(...watch.problems());
    if (found.length) { const shot = join(tmpdir(), `starts-${label}.png`); await b.shot(shot).catch(() => {}); found.push(`picture of the page: ${shot}`); }
    return found;
  } finally { watch?.stop(); await b.close(); }
}

/** One walk in a fresh browser, its page watched too (no request to another computer): '' or why it failed. */
async function walkWatched(openBrowser, wm, base, w, allow) {
  const b = await openBrowser({ width: w.width });
  let watch;
  try {
    watch = await watchPage(b, { local: base, allow });
    const why = await wm.walk(b, base, w).catch((e) => `stopped: ${e.message}`);
    return why || watch.problems()[0] || '';
  } finally { watch?.stop(); await b.close(); }
}

/** openServer, where a browser that didn't start or stopped is something that went wrong too, so it gets its second try (lib/abreast.mjs). */
const checkServer = (...a) => openServer(...a).catch((e) => ({ bad: [e.message], times: null, walked: [] }));

/** One server started, its first page opened and the critical walks done, `most` at a time: { bad: [why], times, walked: [[walk, why or '']] }. */
async function openServer(server, most, before, { openBrowser, wm, page, walks, outside }) {
  const bad = [];
  if (server.build) { const b = await buildBeside(); if (!b.ok && !b.none) return { bad: [`the build failed\n${b.tail}`], times: null, walked: [] }; }
  let app;
  try { app = server.url ? { base: server.url, stop: () => {} } : await startApp(server.command, { env: server.env ?? {}, named: server.name }); } catch (e) {
    return { bad: [inMode`${e.message}: it must listen on the port PORT names (or takes it as {port}: vite --port {port}), or "starts.${server.label}" in workflow/config/gate.json names a command that does`], times: null, walked: [] };
  }
  try {
    const found = [await withCard(openBrowser, most, before, `the first page of ${server.name}`, (open) => openFirst(open, app.base, { ...page, label: server.label }))].flat();
    if (found.length) bad.push(found.join('\n  '));
    // the same page went wrong in the same way beside the rest: then that is what is wrong, and the walks were done already
    if (found.length && before?.bad[0] === bad[0]) return before;
    const began = Date.now();
    const done = await atMost(most, walks, async ([name, w]) => {
      const t = Date.now();
      const why = await withCard(openBrowser, most, before, `the critical walk ${name}`, (open) => walkWatched(open, wm, app.base, w, outside));
      return { name, why, ms: Date.now() - t };
    });
    for (const { name, why } of done) if (why) bad.push(`the critical walk ${name}: ${why}`);
    return { bad, ms: Date.now() - began, times: done.map((d) => [d.name, d.ms]), walked: done.map((d) => [d.name, d.why]) };
  } finally { app.stop(); }
}

/** With a fixed second port in its .env, two copies of the app would answer for each other. */
const sidePort = () => /^\s*(?:export\s+)?\w+_PORT\s*=\s*\S/m.test(existsSync('.env') ? readFileSync('.env', 'utf8') : '');

/** Where a project that only passes one by one is remembered, and for which commands (lib/abreast.mjs). */
function besideFile(servers) {
  const common = gitOk('rev-parse', '--path-format=absolute', '--git-common-dir');
  return { file: join(common || tmpdir(), BESIDE), key: servers.map((s) => s.command ?? s.url).join('\n'), room: roomy() && !sidePort() };
}

const gitOk = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 << 20 }).trim(); } catch { return null; } };

// what the app leans on that git does not show: its settings and the installed packages
const UNSEEN = ['.env', 'node_modules/.package-lock.json'];

/**
 * The key of this code for each walk (lib/starts.mjs walkKey): the commit, the change, the new files' and the unseen ones'
 * sizes and times.
 */
function walkKeys(names) {
  const fresh = [...(gitOk('ls-files', '--others', '--exclude-standard') ?? '').split('\n').filter(Boolean), ...UNSEEN]
    .map((f) => { try { const st = statSync(f); return `${f} ${st.size} ${st.mtimeMs}`; } catch { return f; } }).join('\n');
  const code = `${gitOk('diff', 'HEAD') ?? ''}\0${fresh}`;
  const head = gitOk('rev-parse', 'HEAD') ?? '';
  return Object.fromEntries(names.map((n) => [n, walkKey(head, code, readFileSync(n, 'utf8'))]));
}

/** Keeps how each walk did (git's folder), so one that failed and then passes with the same code goes on the flaky list. */
function keepWalks(results) {
  const paths = recordPaths(gitOk);
  const file = join(dirname(paths.passed), 'workflow-walks.json');
  const names = Object.keys(results);
  if (!names.length) return;
  try {
    const keys = walkKeys(names);
    const failed = names.filter((n) => results[n]);
    // a block per walk as the test runner writes one, its reason on the next line (the flaky: line shows it)
    const out = failed.map((n) => `FAIL ${n}\n${results[n]}`).join('\n');
    const { record, flaky, passedNow, failedNow } = afterRun(readRecord(existsSync(file) ? readFileSync(file, 'utf8') : null), names, keys, failed, !failed.length, out);
    writeFileSync(file, JSON.stringify(record));
    if (flaky.length || passedNow.length || failed.length) keepFlaky(paths, flaky, passedNow, failedNow);
    for (const f of flaky) console.log(`starts: ${f.file} failed before with this same code and passed now: it is flaky (on the flaky list)`);
  } catch { /* not kept: the walks said it all the same */ }
}

async function main(args) {
  const flag = (f) => args.includes(f);
  try { process.chdir(execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch { /* not in git: here */ }
  const config = readConfig();
  const levelsPath = standalone?.levelsFile ?? FILE;
  const levels = readLevels(existsSync(levelsPath) ? readFileSync(levelsPath, 'utf8') : null, (config.checks ?? []).map((c) => c.name));
  const failed = routeOverlaps(config);
  for (const l of failed) console.log(`starts: ${l}`);
  const names = surfacesOf(config).names;
  if (!hasWeb(names)) { if (!failed.length) console.log(`starts: no web pages (project.surfaces: ${names.join(', ')})`); return failed.length ? 1 : 0; }
  const uiScript = (name) => (standalone
    ? (standalone.modules?.includes('ui') ? join(standalone.runtimeRoot, 'modules/ui/payload/workflow/scripts', name) : '')
    : resolve('workflow/scripts', name));
  const browserAt = uiScript('browser.mjs');
  if (!browserAt || !existsSync(browserAt)) { console.log(inMode`starts: the page is not opened: it needs the headless browser of the ui module (workflow/scripts/browser.mjs)`); return failed.length ? 1 : 0; }
  const { openBrowser } = await import(pathToFileURL(browserAt).href);
  const wm = await import(pathToFileURL(uiScript('walk.mjs')).href);
  const s = config.starts ?? {};
  const page = { path: s.path ?? '/', see: s.see, width: widthsOf(names)[0] ?? 1280 };
  const marked = criticalWalks(wm);
  const pick = criticalToWalk(marked.map(([n]) => n), levels.phase);
  const walks = marked.filter(([n]) => pick.run.includes(n));
  const took = []; // [[server, [[walk, ms]], ms of all together]]
  const results = {}; // tests/smoke/<walk>.json: '' or why it failed
  const at = args.indexOf('--url');
  const { servers, notes } = at >= 0 ? { servers: [{ name: args[at + 1], label: 'app', url: args[at + 1] }], notes: [] } : serversOf(config, flag('--no-build'));
  const started = Date.now();
  let bad = failed.length;
  if (walks.length && !servers.length) {
    bad++;
    console.log('starts FAILED: this project has critical walks but no command to start the app (set "starts.dev" or "starts.built" in cairvio.json, or a "dev"/"start" script in package.json)');
  }
  const outside = Array.isArray(s.outside) ? s.outside : [];
  const { results: seen, note, before } = await abreast(servers, (server, most, before) => checkServer(server, most, before, { openBrowser, wm, page, walks, outside }), besideFile(servers));
  const firstTry = Object.fromEntries(before.flatMap((r) => r.walked).filter(([, why]) => why).map(([name, why]) => [`${wm.DIR}/${name}.json`, why]));
  for (const [i, server] of servers.entries()) {
    const { bad: wrong, times, walked, ms } = seen[i];
    for (const why of wrong) { bad++; console.log(`starts FAILED on ${server.name}${server.command ? ` (${server.command})` : ''}: ${why}`); }
    for (const [name, why] of walked) { const file = `${wm.DIR}/${name}.json`; results[file] = results[file] || why; }
    if (times) took.push([server.name, times, ms]);
  }
  if (note) console.log(note);
  for (const n of notes) console.log(`starts: ${n}`);
  // a walk that failed at first and then passed is one that fails now and then
  if (at < 0) keepWalks(firstTry);
  if (at < 0) keepWalks(results); // (an app elsewhere is not this code: a fix there would read as flaky here)
  // advice lines: the gate prints them at its end (a passing check's "advice:" lines)
  for (const l of walkAdvice(pick.later, took)) console.log(l);
  if (!bad && servers.length) {
    const on = servers.map((x) => x.name).join(' and ');
    console.log(`starts: the app opens on ${on}${walks.length === 1 ? ', and its critical walk passes' : walks.length ? `, and its ${walks.length} critical walks pass` : ''} (${Math.round((Date.now() - started) / 1000)} s)`);
  }
  return bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.log(`starts: ${e.message}`); process.exit(1); });
}
