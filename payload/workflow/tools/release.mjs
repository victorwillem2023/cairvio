#!/usr/bin/env node
// A release of a package other apps use (project.surfaces: package), from the main folder on main with nothing uncommitted:
//   npm run release -- patch|minor|major|<x.y.z>   the version raised in package.json (and package-lock.json), then the commit
//                                                  and tag to run on the owner's yes, and in each app the line to change
//   npm run release -- --apps                      only each app's line, for the version package.json has now
// The apps: project.usedBy in the config (folders, "../trailsmith"), else every folder beside this one whose package.json takes
// this package (by its name or its repo). It never commits, tags or pushes itself: those are the owner's stop points.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { MAIN } from './lib/branch.mjs';
import { readConfig } from './lib/config.mjs';
import { cmd, standalone } from './lib/standalone.mjs';
import { appLines, nextVersion, withVersion } from './lib/release.mjs';
import { surfacesOf } from './lib/surfaces.mjs';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const stop = (why) => { console.log(`release: ${why}`); process.exit(1); };
process.chdir(standalone?.projectRoot ?? git('rev-parse', '--show-toplevel'));
const config = readConfig();
const args = process.argv.slice(2);
if (!existsSync('package.json')) stop('no package.json here: raise the version in the manifest by hand (Cargo.toml, pyproject.toml), then tag it');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
// owner/name: the board's (its repo may be the bare name beside its owner), else the remote's
const b = config.board ?? {};
// the own board's cards can go by another name than the repo (lib/boarduse.mjs)
let repo = b.github ? b.github : b.use === 'cairvio' && String(b.repo).startsWith('local/') ? null : String(b.repo ?? '').includes('/') ? b.repo : b.owner && b.repo && !/[{}]/.test(`${b.owner}${b.repo}`) ? `${b.owner}/${b.repo}` : null;
try { repo ??= /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(git('remote', 'get-url', 'origin'))?.[1] ?? null; } catch { /* no remote */ }

let version = pkg.version;
if (!args.includes('--apps')) {
  const { names, problems } = surfacesOf(config);
  if (problems.length) stop(problems.join('; '));
  if (!version) stop('package.json has no "version" yet: write the first one there by hand ("version": "0.1.0"), commit it, then tag it');
  if (!names.includes('package')) stop('this project is not a package other apps use (project.surfaces); an app ships with /ship and its deploy');
  const kind = args.find((a) => !a.startsWith('--'));
  const to = nextVersion(version, kind);
  if (!to) stop(`say how big: ${cmd('release patch')} (a fix), minor (something new, nothing breaks) or major (an app must change its code), or a version above ${version ?? 'none yet'}`);
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== MAIN) stop(`a release is made on ${MAIN}, after the change is shipped there`);
  if (git('status', '--porcelain')) stop('there are uncommitted files: ship or put them away first, so the release holds only what is on main');
  if (git('tag', '--list', `v${to}`)) stop(`v${to} is a tag already`);
  // both checked before either is written, so a stop leaves the tree as it was
  const files = ['package.json', 'package-lock.json'].filter(existsSync).map((f) => [f, withVersion(readFileSync(f, 'utf8'), version, to)]);
  for (const [f, text] of files) {
    const j = JSON.parse(text);
    if (j.version !== to || (j.packages?.[''] && j.packages[''].version !== to)) stop(`${f}: its version is not ${version} where expected (npm install brings the lock file in step), so nothing was changed`);
  }
  for (const [f, text] of files) writeFileSync(f, text);
  console.log(`release: ${pkg.name} ${version} -> ${to} in package.json${existsSync('package-lock.json') ? ' and package-lock.json' : ''}`);
  console.log(`next, on the owner's yes, one at a time:\n  git commit -am "Release v${to}"\n  git tag -a v${to} -m "Release v${to}"\nthen on "push": git push, then git push origin v${to}`);
  version = to;
}

// the apps that take it: the config's list, else the folders beside this one whose package.json names it
const here = resolve('.');
const folders = config.project?.usedBy?.length ? config.project.usedBy.map((f) => resolve(f))
  : readdirSync(dirname(here), { withFileTypes: true }).filter((d) => d.isDirectory() && join(dirname(here), d.name) !== here).map((d) => join(dirname(here), d.name));
let told = 0;
for (const dir of folders) {
  const file = join(dir, 'package.json');
  if (!existsSync(file)) { if (config.project?.usedBy?.length) console.log(`  ${basename(dir)}: no package.json at ${dir}`); continue; }
  let app; try { app = JSON.parse(readFileSync(file, 'utf8')); } catch { continue; }
  for (const l of appLines(app, { name: pkg.name, repo, to: version })) {
    told++;
    if (l.to === l.from) { console.log(`  ${basename(dir)}: takes ${version} already`); continue; }
    console.log(l.to ? `  ${basename(dir)}: in package.json, "${l.dep}": "${l.from}" becomes "${l.to}", then npm install there`
      : `  ${basename(dir)}: takes it as "${l.dep}": "${l.from}": check that this gets ${version}`);
  }
}
if (!told) console.log(`release: no app found that takes ${pkg.name}${config.project?.usedBy?.length ? '' : ' beside this folder (project.usedBy in the config names their folders)'}`);
