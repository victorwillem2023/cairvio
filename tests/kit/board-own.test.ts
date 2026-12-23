// Cairvio's own board (lib/board-own.mjs, lib/board-copy.mjs, lib/boarduse.mjs): cards on this computer, no network. The runner
// given to the board library throws, so a call to GitHub fails the test.
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { blockCard, BoardError, cardsSaying, closeCard, commentCard, createCard, dependCard, listCards, moveCard, rateCard, rawCards, readCard, readPlan, relabelCard, removeFromBoard, savePlan, searchCards, type Board, type GhResult } from '../../payload/workflow/tools/lib/board.mjs';
import { allRows, hasOwnBoard, keepElsewhere, knownElsewhere } from '../../payload/workflow/tools/lib/board-own.mjs';
import { copyFromGithub, differences, exportBoard, fromGithub, restoreBoard } from '../../payload/workflow/tools/lib/board-copy.mjs';
import { boardAt, boardFor, chooseBoard, chosenBoard } from '../../payload/workflow/tools/lib/boarduse.mjs';
import { linkedRepos } from '../../payload/workflow/tools/lib/workspace.mjs';

const made: string[] = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const folder = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'own board '))); made.push(d); return d; };
const COLUMNS = ['Backlog', 'Ready', 'In progress', 'Blocked', 'Done'];
function project(): Board {
  const at = join(folder(), 'app');
  mkdirSync(at);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: at });
  return { use: 'cairvio', at, home: folder(), owner: 'me', repo: 'me/app', project: 3, columns: COLUMNS, types: ['bug', 'feature'], labels: { effort: ['effort: small', 'effort: large'] } };
}
const noGithub = (args: string[]): GhResult => { throw new Error(`asked GitHub: ${args.join(' ')}`); };

/** Runs the code in a process of its own: what it said when it failed, else nothing. */
const ended = (code: string) => new Promise<string>((done) => {
  let said = '';
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'ignore', 'pipe'] });
  p.stderr.on('data', (d) => { said += d; });
  p.on('close', (end) => done(end ? said || `ended with ${end}` : ''));
});

describe("Cairvio's own board", () => {
  it('makes, reads, moves, labels, comments, blocks and closes cards without GitHub', () => {
    const b = project();
    assert.deepEqual(listCards(b, noGithub), [], 'an empty board is no error');
    assert.equal(hasOwnBoard(b.at!, { home: b.home }), false);
    assert.equal(existsSync(join(b.at!, '.git', 'cairvio-checkout-id')) || readdirSync(b.home!).length > 0, false, 'and reading makes no file');
    assert.equal(createCard(b, noGithub, { title: 'One', body: 'Text', labels: ['bug'], column: 'Backlog' }).number, 1);
    assert.equal(createCard(b, noGithub, { title: 'Two', labels: ['feature'], column: 'Ready' }).number, 2);
    assert.throws(() => createCard(b, noGithub, { title: 'Untyped', column: 'Ready' }), /exactly one type label/);
    assert.throws(() => moveCard(b, noGithub, 1, 'Nowhere'), /no column "Nowhere"/);
    assert.throws(() => readCard(b, noGithub, 9), BoardError);
    dependCard(b, noGithub, 2, [1]);
    assert.match(readCard(b, noGithub, 2).body, /Depends on: #1/);
    relabelCard(b, noGithub, 1, { add: ['feature'], remove: ['bug'] });
    rateCard(b, noGithub, 1, 'effort', 'small');
    rateCard(b, noGithub, 1, 'effort', 'large');
    assert.deepEqual(readCard(b, noGithub, 1).labels, ['feature', 'effort: large']);
    blockCard(b, noGithub, 1, 'waits for a key');
    assert.equal(readCard(b, noGithub, 1).column, 'Blocked');
    assert.equal(cardsSaying(b, noGithub, 'Blocked: waits')[0]!.number, 1);
    moveCard(b, noGithub, 1, 'Done');
    assert.equal(readCard(b, noGithub, 1).state, 'closed');
    moveCard(b, noGithub, 1, 'In progress');
    assert.equal(readCard(b, noGithub, 1).state, 'open', 'a card taken out of Done is open again');
    closeCard(b, noGithub, 2, 'duplicate of #1');
    assert.deepEqual(rawCards(b, noGithub, { state: 'open' }).map((c) => c.number), [1]);
    removeFromBoard(b, noGithub, 1);
    assert.equal(readCard(b, noGithub, 1).column, null);
  });

  it('keeps an approved plan with its files, and finds cards by title, text and comment', () => {
    const b = project();
    createCard(b, noGithub, { title: 'Send to Garmin', labels: ['feature'], column: 'Backlog' });
    createCard(b, noGithub, { title: 'Other', body: 'about garmin watches', labels: ['feature'], column: 'Backlog' });
    commentCard(b, noGithub, 2, 'needs a sign-in');
    const saved = savePlan(b, noGithub, 1, { text: 'Do it', touches: ['src/a.ts'], approvedOn: '2026-12-23' });
    assert.ok(saved.commentId);
    assert.equal(readPlan(b, noGithub, 1)!.approvedOn, '2026-12-23');
    assert.equal(readPlan(b, noGithub, 1)!.commentId, saved.commentId);
    assert.match(readCard(b, noGithub, 1).body, /src\/a\.ts/);
    assert.deepEqual(searchCards(b, noGithub, 'GARMIN').map((c) => c.number), [1, 2]);
    assert.deepEqual(searchCards(b, noGithub, 'garmin sign-in').map((c) => c.number), [2]);
  });

  it('gives every card its own number when several agents make one at the same time', async () => {
    const b = project();
    const lib = pathToFileURL(resolve(import.meta.dirname, '../../payload/workflow/tools/lib/board.mjs')).href;
    const code = `const { createCard } = await import(${JSON.stringify(lib)}); for (let i = 0; i < 5; i++) createCard(${JSON.stringify(b)}, null, { title: 'x', labels: ['bug'], column: 'Backlog' });`;
    const ends = await Promise.all(Array.from({ length: 6 }, () => ended(code)));
    assert.deepEqual(ends, Array(6).fill(''));
    assert.deepEqual(listCards(b, noGithub).map((c) => c.number), Array.from({ length: 30 }, (_, i) => 30 - i));
  });

  it('keeps the change of every agent when several change one card at the same time', async () => {
    const b = project();
    createCard(b, noGithub, { title: 'One', labels: ['bug'], column: 'Backlog' });
    const lib = pathToFileURL(resolve(import.meta.dirname, '../../payload/workflow/tools/lib/board.mjs')).href;
    const at = Date.now() + 1500;
    const code = (i: number) => `const { dependCard, rateCard, relabelCard } = await import(${JSON.stringify(lib)}); const b = ${JSON.stringify(b)}; while (Date.now() < ${at}); for (let k = 0; k < 5; k++) { dependCard(b, null, 1, [${i} * 10 + k]); rateCard(b, null, 1, 'effort', k % 2 ? 'small' : 'large'); relabelCard(b, null, 1, { add: [k % 2 ? 'bug' : 'feature'], oneOf: b.types }); }`;
    const ends = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => ended(code(i))));
    assert.deepEqual(ends, Array(6).fill(''));
    const c = readCard(b, noGithub, 1);
    assert.equal([...c.body.matchAll(/#\d+/g)].length, 30, 'every dependency is there');
    assert.equal(c.labels.length, 2, 'one type and one effort');
  });

  it('asks GitHub once for a card in another repo, and goes on with the last answer without a network', () => {
    const b = project();
    createCard(b, noGithub, { title: 'Waits', body: 'Depends on: you/engine#5, you/engine#6', labels: ['bug'], column: 'Backlog' });
    let asked = 0;
    const github = (args: string[]): GhResult => { asked++; return { status: 0, stdout: JSON.stringify(args[2] === '5' ? { state: 'CLOSED', closedAt: '2026-01-01T00:00:00Z' } : { state: 'OPEN', closedAt: null }), stderr: '' }; };
    const waits = (run: (args: string[]) => GhResult) => (listCards(b, run)[0] as unknown as { waitsElsewhere: string[] }).waitsElsewhere;
    assert.deepEqual(waits(github), ['you/engine#6']);
    assert.equal(asked, 2);
    assert.deepEqual(waits(github), ['you/engine#6']);
    assert.equal(asked, 2, 'and did not ask again');
    // an old answer that GitHub cannot be asked about now still counts: open stays "open", not "could not be read"
    keepElsewhere(b, [{ ref: 'you/engine#6', state: 'open', readAt: 1 }]);
    let tried = 0;
    waits(() => { tried++; return { status: 1, stdout: '', stderr: 'could not resolve host' }; });
    assert.equal(tried, 1, 'only the one that was still open');
    assert.equal(knownElsewhere(b, 'you/engine#6')!.state, 'open');
  });
});

/** A GitHub with more cards than one page, a pull request between them, and a board. */
function github(n = 130, change: (i: { title: string }) => void = () => {}) {
  const issues = Array.from({ length: n }, (_, k) => ({ number: k + 1, title: `Card ${k + 1}`, body: k % 2 ? `Text\r\nof ${k + 1}` : null, state: k % 3 ? 'open' : 'closed', labels: [{ name: 'bug' }], user: { login: 'me' }, html_url: `https://github.com/me/app/issues/${k + 1}`,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z', closed_at: k % 3 ? null : '2026-01-02T00:00:00Z', ...(k === n - 1 ? { pull_request: {} } : {}) }));
  change(issues[4]!);
  const comments = Array.from({ length: 205 }, (_, k) => ({ id: 1000 + k, issue_url: `https://api.github.com/repos/me/app/issues/${(k % n) + 1}`, body: `said ${k}`, user: { login: 'me' }, html_url: `https://github.com/me/app/issues/${(k % n) + 1}#issuecomment-${1000 + k}`, created_at: '2026-01-01T00:00:00Z' }));
  return (args: string[]): GhResult => {
    const answer = (v: unknown) => ({ status: 0, stdout: JSON.stringify(v), stderr: '' });
    if (args[0] === 'project') return answer({ items: issues.map((i) => ({ status: i.state === 'open' ? 'Ready' : 'Done', content: { type: 'Issue', number: i.number, repository: 'me/app' } })), totalCount: n });
    assert.equal(args.length, 2, 'only reads: no method, no fields');
    const url = new URL(`https://api.github.com/${args[1]}`), page = Number(url.searchParams.get('page')), per = Number(url.searchParams.get('per_page'));
    return answer((url.pathname.endsWith('/comments') ? comments : issues).slice((page - 1) * per, page * per));
  };
}

describe('cards copied from GitHub', () => {
  it('keeps every number, column, label, date and comment, past one page, and the next card follows the last number', () => {
    const b = project();
    const { there, different } = copyFromGithub({ ...b }, github());
    assert.equal(there.cards.length, 129, 'a pull request is no card');
    assert.deepEqual(different, []);
    assert.equal(readCard(b, noGithub, 2).column, 'Ready');
    assert.match(readCard(b, noGithub, 2).body, /Text\r\nof 2/);
    assert.equal(readCard(b, noGithub, 1).state, 'closed');
    assert.equal(createCard(b, noGithub, { title: 'New', labels: ['bug'], column: 'Backlog' }).number, 131, 'the pull request took #130');
  });
  it('says which cards differ, and never copies over a card made or changed here', () => {
    const b = project();
    copyFromGithub(b, github());
    assert.deepEqual(differences(fromGithub(b, github(130, (i) => { i.title = 'Changed there'; })), allRows(b)), [{ number: 5, what: ['title'] }]);
    copyFromGithub(b, github()); // nothing changed here: a second copy is fine
    commentCard(b, noGithub, 5, 'here');
    assert.throws(() => copyFromGithub(b, github()), /would be lost/);
    assert.deepEqual(differences(fromGithub(b, github()), allRows(b)), [{ number: 5, what: ['comments'] }]);
  });
  it('copies nothing when GitHub gives only part of the board', () => {
    const b = project();
    const part = (args: string[]) => (args[0] === 'project' ? { status: 0, stdout: '{"items":[],"totalCount":9}', stderr: '' } : github()(args));
    assert.throws(() => copyFromGithub(b, part), /nothing was copied/);
    assert.equal(allRows(b).cards.length, 0);
  });
});

describe('a backup of the own board', () => {
  it('goes to a file and comes back in another copy of the project, with the numbers going on', () => {
    const b = project(), other = project(), file = join(folder(), 'cards.json');
    createCard(b, noGithub, { title: 'One', labels: ['bug'], column: 'Backlog' });
    commentCard(b, noGithub, 1, 'said');
    exportBoard(b, file);
    assert.equal(restoreBoard(other, file).cards, 1);
    assert.deepEqual(differences(allRows(b), allRows(other)), []);
    assert.equal(createCard(other, noGithub, { title: 'Two', labels: ['bug'], column: 'Backlog' }).number, 2);
    assert.throws(() => restoreBoard(other, file), /would be lost/);
    const data = JSON.parse(readFileSync(file, 'utf8')) as { data: { cards: { title: string }[] } };
    data.data.cards[0]!.title = 'Changed';
    writeFileSync(file, JSON.stringify(data));
    assert.throws(() => restoreBoard(project(), file), /changed or is damaged/);
  });
});

describe('which board a project uses', () => {
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'protocol.file.allow=always', ...args], { cwd, stdio: 'ignore' });
  it('is its own without a repo, GitHub with one, and what was chosen on this computer before either', () => {
    const at = project().at!;
    assert.deepEqual(boardFor({}, at), { use: 'cairvio', repo: 'local/app', github: null });
    assert.deepEqual(boardFor({ repo: 'me/app' }, at), { use: 'github', repo: 'me/app', github: 'me/app' });
    assert.deepEqual(boardFor({ repo: 'me/app', board: { use: 'cairvio' } }, at), { use: 'cairvio', repo: 'me/app', github: 'me/app' });
    mkdirSync(join(at, 'packages', 'x'), { recursive: true });
    chooseBoard(at, 'cairvio', 'local/app');
    chooseBoard(join(at, 'packages', 'x'), 'github');
    assert.equal(chosenBoard(at)!.use, 'cairvio');
    assert.equal(chosenBoard(join(at, 'packages', 'x'))!.use, 'github', 'a project in the same repo has its own choice');
    assert.deepEqual(boardFor({ repo: 'me/app' }, at), { use: 'cairvio', repo: 'local/app', github: 'me/app' }, 'the cards keep their name, so their plans are found');
  });
  it('asks before the first card of a project on GitHub, also from another project, and only for its own remote', () => {
    const remote = (url: string) => { const b = project(); git(b.at!, 'remote', 'add', 'origin', url); return b.at!; };
    for (const url of ['https://GitHub.com/me/app.git', 'git@github.com:me/app', 'ssh://git@ssh.github.com:443/me/app']) {
      const at = remote(url);
      assert.equal(boardFor({}, at).unsure, true, url);
      assert.equal(boardFor({ repo: 'me/app' }, at).unsure, undefined);
      assert.equal(boardFor({ board: { use: 'cairvio' } }, at).unsure, undefined);
      writeFileSync(join(at, 'cairvio.json'), '{}');
      assert.equal(linkedRepos({ project: { repos: { b: at } } }, at)[0]!.unsure, true);
      assert.throws(() => createCard({ ...project(), at, unsure: true }, noGithub, { title: 'One', labels: ['bug'], column: 'Backlog' }), /nobody chose yet/);
      assert.equal(chosenBoard(at), null);
      chooseBoard(at, 'cairvio', 'local/app');
      assert.equal(boardFor({}, at).unsure, undefined);
    }
    for (const url of ['https://gitlab.com/me/app.git', 'git@my-github.com:me/app', '/srv/github.com/me/app.git']) {
      const at = remote(url);
      git(at, 'config', 'submodule.lib.url', 'https://github.com/x/lib.git');
      assert.equal(boardFor({}, at).unsure, undefined, url);
    }
  });
  it('stops when the choice cannot be read, and makes no card when it cannot be kept', () => {
    const b = project(), git = join(b.at!, '.git');
    createCard(b, noGithub, { title: 'One', labels: ['bug'], column: 'Backlog' });
    const file = join(git, readdirSync(git).find((f) => f.startsWith('cairvio-board-'))!);
    writeFileSync(file, '{"use":');
    assert.throws(() => boardFor({ repo: 'me/app' }, b.at!), /cannot be read/);
    const other = project();
    mkdirSync(join(other.at!, '.git', file.slice(git.length + 1)));
    assert.throws(() => createCard(other, noGithub, { title: 'One', labels: ['bug'], column: 'Backlog' }));
    assert.equal(allRows(other).cards.length, 0);
  });
  it('is the same in every session folder, also beside a bare repo and in a submodule', () => {
    const at = project().at!, near = folder();
    git(at, 'commit', '-q', '--allow-empty', '-m', 'a');
    git(at, 'worktree', 'add', '-q', join(near, 's1'));
    git(near, 'clone', '-q', '--bare', at, 'b.git');
    for (const w of ['w1', 'w2']) git(join(near, 'b.git'), 'worktree', 'add', '-q', '-b', w, join(near, w));
    const above = project().at!;
    git(above, 'submodule', 'add', '-q', at, 'sub');
    git(join(above, 'sub'), 'worktree', 'add', '-q', '-b', 's', join(near, 'sub1'));
    for (const [one, other, name] of [[at, join(near, 's1'), 'local/app'], [join(near, 'w1'), join(near, 'w2'), 'local/b'], [join(above, 'sub'), join(near, 'sub1'), 'local/sub']] as const) {
      assert.equal(boardFor({}, other).repo, name);
      chooseBoard(one, 'cairvio', name);
      assert.deepEqual(chosenBoard(other), { use: 'cairvio', name });
    }
    assert.equal(chosenBoard(above), null, "a submodule's choice is not its parent's");
  });
  it('keeps the board from the first card on, and after a restore', () => {
    const b = { ...project(), repo: 'local/app' }, other = project(), chosen = project(), file = join(folder(), 'cards.json');
    createCard(b, noGithub, { title: 'One', labels: ['bug'], column: 'Backlog' });
    assert.deepEqual(boardFor({ repo: 'me/new' }, b.at!), { use: 'cairvio', repo: 'local/app', github: 'me/new' });
    exportBoard(b, file, { inUse: true });
    assert.equal(restoreBoard(other, file).inUse, true);
    assert.deepEqual(chosenBoard(other.at!), { use: 'cairvio', name: 'local/app' });
    chooseBoard(chosen.at!, 'github');
    assert.equal(restoreBoard(chosen, file).inUse, false, 'an answer given on this computer stands');
    exportBoard(b, file);
    assert.equal(restoreBoard(project(), file).inUse, false, 'a board that was not in use yet switches nothing');
  });
  it('reads a linked project from the board that project uses', () => {
    const at = project().at!, sub = join(at, 'b');
    mkdirSync(sub);
    writeFileSync(join(sub, 'cairvio.json'), '{}');
    const link = (spec: object) => { const [r] = linkedRepos({ project: { repos: { b: { path: 'b', ...spec } } } }, at); return [r!.use, r!.repo]; };
    assert.deepEqual(link({ repo: 'me/b' }), ['github', 'me/b'], 'the repo named for it here counts');
    assert.deepEqual(link({}), ['cairvio', 'local/b']);
    writeFileSync(join(sub, 'cairvio.json'), '{"repo":"me/b"}');
    assert.equal(boardAt(sub)!.use, 'github');
    chooseBoard(sub, 'cairvio', 'me/b');
    assert.deepEqual(link({ repo: 'me/b' }), ['cairvio', 'me/b'], 'a choice in a folder of the same repo is seen');
  });
});
