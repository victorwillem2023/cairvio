// cairvio code: where a project's code goes, and with it where its cards can live. A new project is on this computer only until the
// owner names an address. Naming one sends nothing: the first push does, on the owner's yes.
//   cairvio code                        what it is now
//   cairvio code --to <address> [--cards cairvio|github]   from now on this is where a push goes
//   cairvio code --here                 on this computer only again
//   cairvio code --work main|pull-request [--approval yes|no] [--commit]   how finished work gets on main, and whether someone else approves it first
//   cairvio code --services --json      the services a person can pick from: templates/services/<id>.json, one file each
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardFor, chooseBoard, keepChoice } from './runtime.mjs';
import { readRemote, SERVICES, serviceAt } from './services.mjs';
import { guardAgain, readWork, settingsCommit, setWork, straight, workOf } from './work.mjs';

const USAGE = 'Usage: cairvio code [--json] | --to <address> [--cards cairvio|github] [--commit] | --here [--commit] | --work main|pull-request [--approval yes|no] [--commit] | --services';
const REPO = /^[\w-]+\/[\w.-]+$/;

export const sayServices = () => console.log(JSON.stringify([...SERVICES].sort(([, a], [, b]) => (a.order ?? 99) - (b.order ?? 99)).flatMap(([value, s]) => (s.newPage ? [{ value, name: s.name, newPage: s.newPage, address: s.address, ...(s.cards ? { cards: true } : {}) }] : []))));

/** The address as git keeps it. A name or password in a web address is left out: git asks for it itself, and settings are no place for one. */
export function cleanAddress(typed, ownGitlab = '') {
  const web = /^(https?:\/\/)(?:[^/\s]*@)?([^\s?#]+)/i.exec(String(typed ?? '').trim());
  const url = web ? `${web[1]}${web[2].replace(/\/+$/, '')}` : String(typed ?? '').trim();
  const at = readRemote(url);
  // "ext::" and its like start a program instead of naming a place
  if (!at || url.includes('::') || /[\s\p{Cc}]/u.test(url) || url.startsWith('-')) throw Error('This is not an address git can send to. It looks like https://github.com/you/project or git@gitlab.com:you/project.git.');
  if (serviceAt(at.host) === 'github' && !REPO.test(at.repo)) throw Error('An address on GitHub is https://github.com/, a name, and the project: https://github.com/you/project.');
  return { url, ...at, service: serviceAt(at.host, ownGitlab) };
}

export function runCodeCli(args, context) {
  const root = context.projectRoot, file = join(root, 'cairvio.json');
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const origin = () => { try { return git('remote', 'get-url', 'origin'); } catch { return null; } };
  const ownGitlab = (() => { try { return git('config', '--get', 'cairvio.gitlab'); } catch { return ''; } })();
  const text = readFileSync(file, 'utf8'), doc = JSON.parse(text);
  const board = boardFor(doc, root);
  const onGithub = url => { const at = readRemote(url); return at && serviceAt(at.host) === 'github' && REPO.test(at.repo) ? at.repo : null; };

  const takesPulls = url => { const at = readRemote(url); return Boolean(onGithub(url) || (at && serviceAt(at.host, ownGitlab) === 'gitlab')); };

  const what = args.filter(a => a !== '--json');
  if (!what.length) {
    const url = origin(), at = readRemote(url), service = at && serviceAt(at.host, ownGitlab);
    const now = { code: url ? { value: service ?? 'other', name: SERVICES.get(service)?.name ?? at?.host ?? 'another folder', address: url.replace(/^(https?:\/\/)[^/\s]*@/i, '$1') } : { value: 'here', name: 'this computer' }, cards: board.unsure ? null : board.use, work: workOf(doc) };
    if (args.length) return console.log(JSON.stringify(now));
    console.log(`Code: ${url ? `${now.code.name} (${now.code.address})` : 'on this computer only'}`);
    console.log(`Finished work: ${now.work.by === 'pr' ? `through a pull request${now.work.approval ? ', after someone else approves it' : ''}` : 'straight to main'}`);
    return console.log(`Cards: ${board.unsure ? 'nobody chose yet (cairvio board --use cairvio, or --use github)' : board.use === 'cairvio' ? 'Cairvio’s own board, on this computer' : `GitHub (${board.repo})`}`);
  }

  const { mayCommit, commitFile } = settingsCommit(root);
  if (what.includes('--work')) {
    const { commit, ...said } = readWork(what, USAGE);
    if (said.by === 'pr' && !takesPulls(origin())) throw Error('Cairvio can work with pull requests when the code goes to GitHub or GitLab. Choose that first.');
    if (commit) mayCommit();
    return setWork({ file, text, doc, root, runtimeRoot: context.runtimeRoot, commit: commit && commitFile }, said);
  }

  const options = { '--to': true, '--cards': true, '--here': false, '--commit': false }, said = {};
  for (let i = 0; i < what.length; i++) {
    if (!(what[i] in options) || what[i] in said || (options[what[i]] && what[i + 1] === undefined)) throw Error(USAGE);
    said[what[i]] = options[what[i]] ? what[++i] : true;
  }
  if (('--to' in said) === ('--here' in said)) throw Error(USAGE);
  const to = said['--here'] ? null : cleanAddress(said['--to'], ownGitlab);
  const repo = to && onGithub(to.url), was = origin();
  const cards = said['--cards'] ?? (board.unsure ? 'cairvio' : board.use);
  if (!['cairvio', 'github'].includes(cards)) throw Error(USAGE);
  const stays = cards === 'github' && board.use === 'github' && !board.unsure;
  if (cards === 'github' && board.use !== 'github' && !repo) throw Error('Cards can live on GitHub when the code goes there. Leave --cards out for Cairvio’s own board.');
  if (cards === 'cairvio' && board.use === 'github' && !board.unsure) throw Error('This project’s cards are on GitHub. Copy them to this computer first: cairvio board --copy-from github, then cairvio board --use cairvio.');

  const setOrigin = url => {
    const old = readRemote(origin()), at = readRemote(url);
    if (url === origin()) return;
    // the same project by another way in (ssh, https): what was fetched from it still counts
    if (old && at && old.host.replace(/^(?:ssh|www)\./, '') === at.host.replace(/^(?:ssh|www)\./, '') && old.repo.toLowerCase() === at.repo.toLowerCase()) { git('remote', 'set-url', 'origin', url); return; }
    // removed and added, not changed: what was fetched from the old address says nothing about the new one
    if (origin()) git('remote', 'remove', 'origin');
    if (url) git('remote', 'add', 'origin', url);
  };
  const next = structuredClone(doc);
  // the repo is named when the code is on GitHub, wherever the cards are: releases, updates and access read it
  if (repo) next.repo = repo;
  else if (cards === 'cairvio' && next.repo && next.repo === onGithub(was)) delete next.repo;
  // pull requests are only there on GitHub and GitLab
  if (!takesPulls(to?.url) && next.session?.flow === 'pr') straight(next);
  // cards that are on GitHub stay in the repo they are in, wherever the code goes
  if (stays && board.repo && repo !== board.repo) next.board = { ...next.board, repo: board.repo };
  const put = JSON.stringify(next) === JSON.stringify(doc) ? text : `${JSON.stringify(next, null, 2)}\n`;
  // the choice of the board comes first: a project on GitHub without one asks where its cards are
  if (said['--commit']) mayCommit();
  const kept = keepChoice(root);
  chooseBoard(root, cards, cards === 'cairvio' ? board.repo : null);
  try {
    if (put !== text) writeFileSync(file, put);
    if (cards === 'github' && !stays) {
      const made = spawnSync(process.execPath, [join(context.runtimeRoot, 'bin/cairvio.mjs'), '--project', root, 'board', '--init'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 100_000 });
      if (made.status !== 0) throw Error(`The board on GitHub could not be made: ${`${made.stderr || made.stdout || made.error?.message || 'no answer'}`.trim().split('\n').at(-1).replace(/^(?:Cairvio|board): /, '')}`);
    }
    if (said['--commit']) commitFile(to ? 'Say where the code goes' : 'Keep the code on this computer');
    // last, because what git fetched from an address is gone with it
    setOrigin(to?.url ?? null);
    if (doc.session?.flow === 'pr' && next.session?.flow !== 'pr') guardAgain(root, context.runtimeRoot);
  } catch (e) {
    writeFileSync(file, text);
    kept.back();
    throw e;
  }
  console.log(to ? `Code: a push goes to ${SERVICES.get(to.service)?.name ?? to.host} (${to.repo}) from now on. Nothing was sent yet.` : 'Code: on this computer only from now on. What was sent before stays where it is.');
  console.log(`Cards: ${cards === 'cairvio' ? 'on Cairvio’s own board, on this computer' : `on GitHub (${stays ? board.repo : repo ?? board.repo})`}.`);
}
