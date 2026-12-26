// cairvio held: who has which scene, model, picture or sound now, and taking one so nobody else starts on it (lib/held.mjs).
//   cairvio held                    who has what
//   cairvio held --take FILE...     lock it for everyone (git lfs lock)
//   cairvio held --give-back FILE...  let go of it, once the change is on the shared main line
//   cairvio held --share            mark the scenes and models of this project as lockable (.gitattributes)
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { oneAtATime, whoHas } from './lib/held.mjs';

const [what, ...files] = process.argv.slice(2);
const usage = 'Usage: cairvio held [--take FILE... | --give-back FILE... | --share] [--json]';
const fail = (words) => { console.error(words); process.exit(1); };
const lfs = (...args) => spawnSync('git', ['lfs', ...args], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
const NONE = "Git LFS isn't on this computer. It is the usual add-on of Git for large files, and it keeps the locks: https://git-lfs.com";
// what is made by hand in a program, and never by a build
const SHARED = ['unity', 'prefab', 'umap', 'uasset', 'tscn', 'scn', 'blend', 'fbx', 'psd', 'kra', 'aseprite'];

if (!what || what === '--json') {
  const { here, locks } = whoHas('.');
  if (what) console.log(JSON.stringify({ here, locks }, null, 2));
  else {
    const lines = [...Object.entries(here).map(([f, t]) => `  ${f}: session "${t}"`), ...(locks?.ours ?? []).map((l) => `  ${l.path}: you`), ...(locks?.theirs ?? []).map((l) => `  ${l.path}: ${l.owner}`)];
    console.log(lines.length ? `Being changed now:\n${lines.join('\n')}` : 'Nobody has a scene, model, picture or sound now.');
    if (!locks) console.log("Only this computer: Git's locks could not be read, so what others have isn't known.");
  }
} else if (what === '--take' || what === '--give-back') {
  if (!files.length) fail(usage);
  if (lfs('version').status !== 0) fail(NONE);
  if (what === '--take') {
    const no = files.filter((f) => !oneAtATime('.', [f.replaceAll('\\', '/')])[0]?.shared);
    if (no.length) fail(`${no.join(', ')} can't be locked: the project doesn't mark ${no.length === 1 ? 'it' : 'them'} as lockable in .gitattributes. Run: cairvio held --share`);
  }
  for (const f of files) {
    // never by force: git itself refuses to let go of a file with changes, and of someone else's lock
    const r = lfs(what === '--take' ? 'lock' : 'unlock', f);
    if (r.status !== 0) fail(`${f}: ${`${r.stderr || r.stdout || 'no answer'}`.trim()}`);
    console.log(what === '--take' ? `${f} is yours until you give it back.` : `${f} is free again.`);
  }
} else if (what === '--share' && !files.length) {
  if (lfs('version').status !== 0) fail(NONE);
  const had = existsSync('.gitattributes') ? readFileSync('.gitattributes', 'utf8') : '';
  const add = SHARED.map((e) => `*.${e} lockable`).filter((l) => !had.split(/\r?\n/).includes(l));
  if (add.length) appendFileSync('.gitattributes', `${had && !had.endsWith('\n') ? '\n' : ''}${add.join('\n')}\n`);
  console.log(add.length ? '.gitattributes now marks the scenes and models as lockable. Commit it, and everyone gets it with their next pull. From then on Git keeps such a file read-only until somebody takes it.' : 'The scenes and models were lockable already.');
} else fail(usage);
