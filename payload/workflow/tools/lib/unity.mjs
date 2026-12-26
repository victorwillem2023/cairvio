// Whether a Unity game's code compiles and its own tests pass: only Unity can say, so Unity is asked, through its command line
// (https://docs.unity.com/en-us/unity-cli). It takes minutes, so what passed is remembered by the content of the game's files, for
// every session of the project. Where Unity can't be asked (it isn't here, has no licence, or has the game open) the answer is
// "not checked", never "ok".
import { execFileSync, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bringLibrary } from './unity-library.mjs';
import { programOf, windowsCommand } from './wincmd.mjs';

/** The folders of a game that Unity reads. What it makes itself (Library, Temp) is not among them. */
const READS = ['Assets', 'Packages', 'ProjectSettings'];
const KEPT = 'cairvio-unity-passed.json', KEEP = 40, LONGEST_MS = 60 * 60_000;

const at = (folder, name) => (folder === '.' || !folder ? name : `${folder}/${name}`);
/** Whether Unity reads this file of the project. `folder`: where the game stands in it. */
export const readByUnity = (file, folder = '.') => READS.some((r) => file.startsWith(`${at(folder, r)}/`));

/** Whether Unity has the game in `dir` open. Unity keeps its lock file in use as long as it runs, and one left by a crash is free. */
export function openInUnity(dir, platform = process.platform) {
  const lock = join(dir, 'Temp', 'UnityLockfile');
  if (!existsSync(lock)) return false;
  if (platform === 'win32') {
    try { closeSync(openSync(lock, 'r+')); return false; } catch (e) { return e.code !== 'ENOENT'; }
  }
  const all = spawnSync('ps', ['-axo', 'args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout ?? '';
  return all.split('\n').some((l) => /unity/i.test(l) && l.includes(dir));
}

/** What the compiler says, each line once: "Assets/Ball.cs:12: ; expected (CS1002)". */
export function compileErrors(text) {
  const found = [...text.matchAll(/((?:[A-Za-z]:)?[^\s"'(][^\n"'(]*\.cs)\((\d+),\d+\): error (\w+): ([^\r\n]+)/g)];
  return [...new Set(found.map(([, file, line, code, say]) => `${file.trim().replaceAll('\\\\', '/').replaceAll('\\', '/')}:${line}: ${say.trim()} (${code})`))];
}

const plain = (s) => s.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
/** Unity's report (NUnit 3): `{ total, passed, failed: ["name: message"] }`, or null when it is none. */
export function readReport(xml) {
  const head = /<test-run\b[^>]*>/.exec(xml)?.[0];
  if (!head) return null;
  const count = (name) => Number(new RegExp(`\\b${name}="(\\d+)"`).exec(head)?.[1] ?? 0);
  const failed = [...xml.matchAll(/<test-case\b([^>]*[^/>])>([\s\S]*?)<\/test-case>/g)].filter(([, has]) => /\bresult="Failed"/.test(has))
    .map(([, has, body]) => `${plain(/\bfullname="([^"]*)"/.exec(has)?.[1] ?? 'a test')}: ${plain(/<message>([\s\S]*?)<\/message>/.exec(body)?.[1] ?? 'failed')}`);
  return { total: count('total'), passed: count('passed'), failedCount: count('failed'), failed };
}

/** Unity's command line on Windows: as anyone would call it, or where Unity Hub puts it. The Hub from the Microsoft Store has folders of its own, and the PATH it writes doesn't lead there. */
export function unityProgram(env = process.env, cwd = process.cwd()) {
  const found = programOf('unity', { env, cwd }), local = env.LOCALAPPDATA;
  if (found || !local) return found;
  const tail = ['Unity', 'bin', 'unity.exe'], packages = join(local, 'Packages');
  let stores = [];
  try { stores = readdirSync(packages).filter((f) => /^UnityTechnologies\.UnityHub_/i.test(f)); } catch { /* none */ }
  return [join(local, ...tail), ...stores.map((f) => join(packages, f, 'LocalCache', 'Local', ...tail))].find((f) => existsSync(f)) ?? null;
}

/** Whether there is a Unity to ask: nothing is copied for one that isn't. */
const unityHere = (cwd, env) => (process.platform === 'win32' ? unityProgram(env, cwd) !== null : (env.PATH ?? '').split(':').some((d) => d && existsSync(join(d, 'unity'))));

/** Unity's command line, run once: `{ missing }` when it isn't on this computer, else `{ code, out, late }`. */
function ask(args, { cwd, env = process.env }) {
  const win = process.platform === 'win32', program = win ? unityProgram(env, cwd) : 'unity';
  if (!program) return { missing: true };
  const [file, words, more] = win ? windowsCommand([program, ...args], { env, cwd }) : [program, args, {}];
  // Unity's own limit ends the editor too; the outer one is only there for a command line that hangs itself
  const r = spawnSync(file, words, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20, timeout: LONGEST_MS + 60_000,
    env: { ...env, UNITY_NON_INTERACTIVE: '1', UNITY_NO_UPDATE_CHECK: '1', DO_NOT_TRACK: '1' }, ...more });
  if (r.error?.code === 'ENOENT') return { missing: true };
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? ''), late: r.error?.code === 'ETIMEDOUT' || r.status === 14 };
}

const off = (why) => ({ off: `(not checked) - ${why}` });
// Unity's exit codes, from `unity --help` (1.0.1)
const WHY = {
  2: "this version of Unity's command line doesn't know how Cairvio asks: update it with `unity upgrade`",
  3: "Unity's command line isn't signed in: run `unity auth login`",
  4: "Unity's command line isn't set up yet: run `unity doctor`",
  7: "Unity's command line couldn't reach Unity",
  11: "the Unity version this game is made with isn't on this computer",
};

/** What one run of Unity means. Nothing is called good without a report that says so. */
export function verdict({ missing, late, code, out = '' }, report) {
  if (missing) return off("Unity's command line isn't on this computer, and only Unity can say whether the code compiles");
  if (late) return off('Unity was still busy after an hour. Open the game in Unity once, so it can prepare its files, and check again');
  const errors = compileErrors(out);
  if (errors.length) return { ok: false, out: `Unity can't compile the game:\n${errors.join('\n')}` };
  if (/another Unity instance is running|project is already open|already open in a running Editor/i.test(out)) return off('the game is open in Unity. Close it there, then check again with --fresh');
  if (/no valid Unity.{0,20}licen[cs]e|licen[cs]e (?:is )?(?:not (?:found|active)|expired|invalid)/i.test(out)) return off('Unity has no active licence on this computer');
  if (report && (report.failedCount || report.failed.length)) return { ok: false, out: `${report.failedCount || report.failed.length} of ${report.total} Unity tests failed:\n${report.failed.join('\n')}` };
  if (code === 0 && report) return { ok: true, note: report.total ? `Unity compiled the code, and ${report.passed} of its ${report.total} tests passed` : 'Unity compiled the code. The game has no Unity tests yet' };
  if (WHY[code]) return off(WHY[code]);
  if (code === 0) return off('Unity gave no report of its tests');
  return { ok: false, stopped: true, out: `Unity stopped before it was done (code ${code}):\n${out.trim().split('\n').slice(-20).join('\n')}` };
}

const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
/** The content of everything Unity reads, as one word. `tree`: git's tree of the whole folder as it is now. */
function contentOf(dir, tree, inside) {
  return READS.map((r) => { try { return git(dir, 'rev-parse', `${tree}:${inside}${r}`); } catch { return '-'; } }).join(' ');
}
/** Unity writes a .meta file beside each new file. Nothing else may differ for what passed to stand for the files after it too. */
const onlyMetas = (dir, before, after) => git(dir, 'diff-tree', '-r', '--name-status', before, after).split('\n').filter(Boolean).every((l) => /^A\t.*\.meta"?$/.test(l));

/**
 * The gate's step for a Unity game. `root`: the project, `folder`: the game in it, `treeOf`: git's tree of the files as they are now.
 * It passes only on a report of Unity's own, now or before on exactly the same files.
 */
export function checkUnity({ root, folder = '.', treeOf, env = process.env, fresh = false }) {
  const game = join(root, folder), kept = join(git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir'), KEPT);
  const inside = `${git(root, 'rev-parse', '--show-prefix')}${at(folder, '')}`;
  const top = git(root, 'rev-parse', '--show-toplevel'), before = treeOf(top), content = contentOf(top, before, inside);
  let passed = [];
  try { passed = JSON.parse(readFileSync(kept, 'utf8')); } catch { /* none yet */ }
  const was = fresh ? null : passed.find((p) => p.content === content);
  if (was) return { ok: true, note: `${was.note} (earlier, on the same files)` };
  if (openInUnity(game)) return off('the game is open in Unity. Close it there, then check again with --fresh');
  const tmp = mkdtempSync(join(tmpdir(), 'cairvio-unity-')), file = join(tmp, 'tests.xml'), log = join(tmp, 'editor.log');
  try {
    const once = () => {
      for (const f of [file, log]) rmSync(f, { force: true });
      const run = ask(['test', game, '--mode', 'EditMode', '--output', file, '--timeout', String(LONGEST_MS / 1000), '--', '-logFile', log], { cwd: root, env });
      if (existsSync(log)) run.out = `${run.out ?? ''}\n${readFileSync(log, 'utf8')}`; // where the compiler's own lines stand
      return verdict(run, existsSync(file) ? readReport(readFileSync(file, 'utf8')) : null);
    };
    const brought = unityHere(root, env) ? bringLibrary(top, inside) : '';
    let said = once();
    // Unity can stop on files it prepared itself and repair them on the way. An answer about the code or the tests is never asked twice.
    if (said.stopped) said = once();
    if (!said.ok) return said;
    const shown = { ...said, note: said.note + brought };
    const after = treeOf(top), all = [content, ...(after !== before && onlyMetas(top, before, after) ? [contentOf(top, after, inside)] : [])];
    try { writeFileSync(kept, JSON.stringify([...all.map((c) => ({ content: c, note: said.note })), ...passed.filter((p) => !all.includes(p.content))].slice(0, KEEP))); } catch { /* it only costs another run */ }
    return shown;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/** The type check of a Unity game. `files`: what this change touches, or null to ask Unity whatever changed. `heavy` waits for other heavy work. */
export function unityStep({ projectRoot, engineFolder }, files, { heavy, treeOf, fresh = false }) {
  if (files && !files.some((f) => readByUnity(f, engineFolder))) return { ok: true, note: 'nothing changed that Unity reads' };
  return heavy('Unity', () => checkUnity({ root: projectRoot, folder: engineFolder, treeOf, fresh }));
}
