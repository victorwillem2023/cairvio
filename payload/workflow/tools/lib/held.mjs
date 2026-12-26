// The files only one person or session can change at a time: scenes, models, pictures and sounds. Git can't join two versions of one,
// so one of the two is lost. Between the sessions on this computer the first one that has it keeps it, as long as it runs and still
// changes it. Between computers Git's own locks say it (`git lfs lock`), for the files the project marks "lockable" in .gitattributes.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAIN } from './branch.mjs';
import { stackOf } from './claims.mjs';
import { changedIn, mainOf, sessionClaims } from './sessionclaims.mjs';

// a scene is text in Unity and Godot, and still nobody can join two of them by hand
const SCENES = 'unity|prefab|tscn|scn|umap|uasset';
const MADE = 'blend|fbx|glb|gltf|obj|max|ma|mb|ztl|spp|sbsar|psd|psb|kra|xcf|aseprite|ase|clip|ai|png|jpe?g|webp|gif|tga|tiff?|exr|hdr|bmp|dds|wav|mp3|ogg|flac|aiff?|mp4|webm|mov|bank|rpp|flp|als|ttf|otf|bytes';
const ONE = new RegExp(`\\.(?:${SCENES}|${MADE})$`, 'i');

const run = (dir, args, input) => { try { return execFileSync('git', args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, maxBuffer: 64 << 20 }); } catch { return ''; } };

/** What .gitattributes says of each file: `lockable` and `merge`, as set, unset or a word. */
function attributes(dir, files) {
  const parts = files.length ? run(dir, ['check-attr', '-z', '--stdin', 'lockable', 'merge'], `${files.join('\0')}\0`).split('\0') : [], by = new Map();
  for (let i = 0; i + 2 < parts.length; i += 3) by.set(parts[i], { ...by.get(parts[i]), [parts[i + 1]]: parts[i + 2] });
  return by;
}

/** Those of `files` that one has at a time: `{ file, shared }`, `shared` when Git's locks count for it. The project's own word goes first. */
export function oneAtATime(dir, files) {
  const by = attributes(dir, files);
  return files.flatMap((file) => {
    const { lockable, merge } = by.get(file) ?? {};
    if (lockable === 'set') return [{ file, shared: true }];
    return lockable !== 'unset' && (merge === 'unset' || merge === 'binary' || ONE.test(file)) ? [{ file, shared: false }] : [];
  });
}

/**
 * Git's locks: `{ ours, theirs }` as [{ path, owner }], or null when nobody could be asked (no Git LFS, no address, no network).
 * Without an answer Git LFS says "no locks" and calls it a success (seen in 3.8.1), so its own trace has to show that the server answered.
 */
export function locksOf(dir, env = process.env) {
  const r = spawnSync('git', ['lfs', 'locks', '--verify', '--json'], { cwd: dir, env: { ...env, GIT_TERMINAL_PROMPT: '0', GIT_TRACE: '1' }, encoding: 'utf8', windowsHide: true, timeout: 20_000 });
  try {
    if (r.status !== 0 || !/HTTP: 200\b/.test(r.stderr)) return null;
    const { ours, theirs } = JSON.parse(r.stdout), plain = (list) => (list ?? []).map((l) => ({ path: l.path, owner: l.owner?.name ?? 'someone else' }));
    return { ours: plain(ours), theirs: plain(theirs) };
  } catch { return null; }
}

const noteOf = (dir) => join(run(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim(), 'cairvio-held.json');
const readNote = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };

/**
 * Who has each file among the sessions here: the one written down, for as long as it still runs and changes it, else the first that
 * asks. `sessions`: [{ topic, changed: Set }]. Returns the file -> topic list with what `me` got, and what others have of `mine`.
 */
export function settle(before, me, mine, sessions, skip = []) {
  const has = (topic, file) => sessions.find((s) => s.topic === topic)?.changed.has(file);
  const now = Object.fromEntries(Object.entries(before).filter(([file, topic]) => has(topic, file))), taken = [];
  for (const file of mine) {
    if (!now[file]) now[file] = me;
    else if (now[file] !== me && !skip.includes(now[file])) taken.push({ file, topic: now[file] });
  }
  return { now, taken };
}

/** The sessions here with the files they really changed. */
const running = (main) => sessionClaims(main).map((s) => ({ topic: s.topic, on: s.on, changed: new Set(changedIn(s.dir, s.on)) }));

/** Everything that somebody has now: `{ here: { file: topic }, locks }`. */
export function whoHas(dir) {
  const main = mainOf(dir), all = running(main);
  const here = settle(readNote(noteOf(dir)), '', [], all).now;
  const one = new Set(oneAtATime(main, [...new Set(all.flatMap((s) => [...s.changed]))]).map((m) => m.file));
  for (const s of all) for (const f of s.changed) if (one.has(f) && !here[f]) here[f] = s.topic;
  return { here, locks: locksOf(dir) };
}

/** The gate's step. Not there when this change has no such file. */
export function heldStep(dir, env = process.env) {
  const me = run(dir, ['branch', '--show-current']).trim();
  if (env.CI || !me) return false;
  const on = run(dir, ['config', '--get', `branch.${me}.kitOn`]).trim(), mine = oneAtATime(dir, changedIn(dir, on));
  if (!mine.length) return false;
  return ['held', () => {
    const out = [], shared = mine.filter((m) => m.shared).map((m) => m.file), files = mine.map((m) => m.file);
    const all = running(mainOf(dir)), file = noteOf(dir);
    if (me !== MAIN) {
      const { now, taken } = settle(readNote(file), me, files, all, stackOf(me, all));
      writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
      for (const t of taken) out.push(`${t.file}: session "${t.topic}" is changing it too, and had it first`);
    } else {
      const held = settle(readNote(file), '', [], all).now;
      for (const f of files) {
        const by = held[f] ?? all.find((s) => s.changed.has(f))?.topic;
        if (by) out.push(`${f}: session "${by}" is changing it too, and had it first`);
      }
    }
    const locks = shared.length ? locksOf(dir, env) : null;
    if (locks) for (const f of shared) {
      const other = locks.theirs.find((l) => l.path === f);
      if (other) out.push(`${f}: ${other.owner} has it locked`);
      else if (!locks.ours.some((l) => l.path === f)) out.push(`${f}: nobody has it locked, so someone else can start on it too. Take it first: cairvio held --take "${f}"`);
    }
    if (out.length) return { ok: false, out: `${out.join('\n')}\nGit can't join two versions of a scene, a model, a picture or a sound: one of them would be lost. Wait until the other is finished and make the change on top of theirs, or settle with them who does it.` };
    return { ok: true, note: shared.length && !locks ? "one at a time on this computer. Git's locks could not be read, so nobody knows about the others" : `${mine.length} file${mine.length === 1 ? '' : 's'} that only this work changes` };
  }];
}
