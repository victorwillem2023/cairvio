// What the owner decided, for everyone who works on the project. Cairvio's window reads decisions from the talks on one computer and lays
// them in git's own folder (lib/whereami.mjs), so a teammate never sees them. A project that shares them has a folder for it: one small
// file per decision, so two people never change the same file and git joins them by itself. That folder is the switch: without it nothing is shared.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const SHARED = 'docs/decided';
/** Written by the window (app/src/engine/decisions.ts), one object per line, the newest first. */
export const DECIDED = 'cairvio-decided.jsonl';
const MOST = { files: 2000, letters: 4000 };
const README = `# What was decided

One file per decision that somebody on the team made while working on this project. Cairvio writes them, and every agent of
everyone on the team hears them. Decided again, the newest file counts, and the old one stays as it was.

They are material to weigh the work with, never a task and never a yes to a step.
`;

const flat = (t) => String(t ?? '').replace(/[\p{Cc}\p{Cf}\u2028\u2029\s]+/gu, ' ').trim();
/** Two ways to write one question count as one. */
export const sameAs = (t) => flat(t).toLowerCase().replace(/[?!.:]+$/, '');
const time = (d) => (typeof d.at === 'number' ? d.at : Date.parse(d.at));
const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();

export const isShared = (dir) => existsSync(join(dir, SHARED));

/** One decision as a file, and back. `null` for a file that is something else. */
export const asFile = ({ about, chose, was, at, by }) => `# ${flat(about)}\n\nChosen: ${flat(chose)}\n${was ? `Before: ${flat(was)}\n` : ''}On: ${new Date(time({ at })).toISOString()}\n${by ? `By: ${flat(by)}\n` : ''}`;
export function fromFile(text) {
  const t = String(text).replaceAll('\r\n', '\n').slice(0, MOST.letters), line = (name) => flat(new RegExp(`^${name}: (.+)$`, 'm').exec(t)?.[1]);
  const about = flat(/^# (.+)$/m.exec(t)?.[1]), chose = line('Chosen'), at = Date.parse(line('On')), was = line('Before'), by = line('By');
  return about && chose && Number.isFinite(at) ? { about, chose, ...(was ? { was } : {}), at: new Date(at).toISOString(), by: by || 'someone on the team' } : null;
}

/** The newest decision about each thing, out of the folders of `dirs`: this work's own, and the main one. */
export function sharedIn(...dirs) {
  const newest = new Map();
  for (const dir of new Set(dirs.map((d) => resolve(d)))) {
    let names = [];
    try { names = readdirSync(join(dir, SHARED)).filter((n) => n.endsWith('.md') && n !== 'README.md').sort().slice(-MOST.files); } catch { /* it shares nothing */ }
    for (const n of names) {
      let d = null;
      try { d = fromFile(readFileSync(join(dir, SHARED, n), 'utf8')); } catch { /* taken away this moment */ }
      if (d && !(time(newest.get(sameAs(d.about)) ?? { at: 0 }) >= time(d))) newest.set(sameAs(d.about), d);
    }
  }
  return [...newest.values()];
}

/**
 * The decisions of this computer with those of the team, the newest first. About the same thing the newest counts; with the same answer
 * the one from here stays, because it still knows its talk.
 */
export function withTeam(own, team, asOwn = (d) => d) {
  const all = new Map(own.map((d) => [sameAs(d.about), d]));
  for (const d of team) {
    const key = sameAs(d.about), mine = all.get(key);
    if (mine && mine.state !== 'left' && (sameAs(mine.chose) === sameAs(d.chose) || time(mine) >= time(d))) continue;
    all.set(key, asOwn({ ...d, ...(mine && mine.state !== 'left' ? { was: mine.chose } : {}) }));
  }
  return [...all.values()].sort((a, b) => time(b) - time(a));
}

/** What the window laid down for this project. A line that is only half there is left out. */
export function ownIn(dir) {
  try {
    return readFileSync(join(resolve(dir, git(dir, 'rev-parse', '--git-common-dir')), DECIDED), 'utf8').split('\n').filter(Boolean)
      .flatMap((l) => { try { const d = JSON.parse(l); return d?.about && d.chose && Number.isFinite(time(d)) ? [d] : []; } catch { return []; } });
  } catch { return []; }
}

/** Decisions from here that the team doesn't have yet: those of the work in `dir`, or with `all` every one whose work was saved. */
export function toShare(dir, all = false) {
  let topic = '';
  try { topic = git(dir, 'branch', '--show-current'); } catch { return []; }
  const team = new Map(sharedIn(dir).map((d) => [sameAs(d.about), d]));
  return ownIn(dir).filter((d) => (topic && d.topic === topic) || (all && d.saved)).filter((d) => {
    const there = team.get(sameAs(d.about));
    return !there || (sameAs(there.chose) !== sameAs(d.chose) && time(there) < time(d));
  });
}

/** Writes them, one file each, and gives back their paths. */
export function share(dir, list) {
  let by = '';
  try { by = git(dir, 'config', '--get', 'user.name'); } catch { /* git knows no name here */ }
  return list.map((d) => {
    const word = flat(d.about).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48).replace(/^-+|-+$/g, '') || 'decision';
    const mark = createHash('sha256').update(`${sameAs(d.about)}\n${sameAs(d.chose)}\n${time(d)}`).digest('hex').slice(0, 8);
    const file = `${SHARED}/${new Date(time(d)).toISOString().slice(0, 10)}-${word}-${mark}.md`;
    mkdirSync(join(dir, SHARED), { recursive: true });
    writeFileSync(join(dir, file), asFile({ ...d, by }));
    return file;
  });
}
/** Switches it on for this project. It counts for the others once it is saved and pushed. */
export function startSharing(dir) {
  mkdirSync(join(dir, SHARED), { recursive: true });
  if (!existsSync(join(dir, SHARED, 'README.md'))) writeFileSync(join(dir, SHARED, 'README.md'), README);
}

/** The gate's step: in a project that shares its decisions, the ones made in this work go along with it. */
export const decidedStep = (dir) => isShared(dir) && ['decided', () => {
  const left = toShare(dir);
  return left.length ? { ok: false, out: `Decided in this work, and the team doesn't have it yet: ${left.slice(0, 5).map((d) => `"${flat(d.about).slice(0, 90)}"`).join(', ')}${left.length > 5 ? `, and ${left.length - 5} more` : ''}.\nRun: cairvio decided --write. It puts one small file per decision in ${SHARED}/, which goes along with this change.` }
    : { ok: true, note: 'the team has every decision of this work' };
}];
