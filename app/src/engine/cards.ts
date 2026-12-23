import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Card, CardList, NewCard } from '../shared/types';
import { boardAt, chosenBoard, gitPlaces } from '../../../payload/workflow/tools/lib/boarduse.mjs';

interface Issue { number: number; title: string; body: string; labels: { name: string }[]; column?: string | null; projectItems?: { title?: string; status?: { name?: string } | null }[] }

/** The first sentence that says something, for under the title. */
export function firstLine(body: string): string {
  const line = body.replace(/<!--[\s\S]*?-->/g, '').split('\n').map((l) => l.replace(/^[#>*\-\s]+|[*_`]/g, '').trim()).find((l) => l.length > 12) ?? '';
  return line.length > 140 ? `${line.slice(0, 139)}…` : line;
}

/** Cairvio's own line in a card: "Depends on: #12, #15". */
const needsIn = (body: string) => [...body.matchAll(/^\W*depends on\W*[:.](.*)$/gim)].flatMap((m) => [...m[1]!.matchAll(/(?:^|[\s,(])#(\d+)/g)].map((n) => Number(n[1])));

/** `board`: the title of the project's own board, for a card that stands on more than one. */
export const toCards = (issues: Issue[], board?: string): Card[] => issues.map((i) => {
  const all = i.projectItems ?? [];
  // Only the project's own board says where a card stands. When that board isn't known, a card never counts as done because of one of several.
  const own = board === undefined ? all.find((p) => p.status?.name && p.status.name !== 'Done') ?? (all.length === 1 ? all[0] : undefined) : all.find((p) => p.title === board);
  const column = i.column ?? own?.status?.name;
  const needs = needsIn(i.body ?? '');
  return { number: i.number, title: i.title, labels: i.labels.map((l) => l.name), summary: firstLine(i.body ?? ''), ...(column ? { column } : {}), ...(needs.length ? { needs } : {}) };
});

export function whyNot(error: string): string {
  if (/ENOENT/.test(error)) return 'The GitHub program (gh) is not installed, so your cards can’t be read.';
  if (/auth login|not logged/i.test(error)) return 'GitHub doesn’t know you here. Run “gh auth login” once in a terminal.';
  if (/no git remotes|not a git repository/i.test(error)) return 'This project isn’t on GitHub, so it has no cards.';
  return 'Your cards can’t be read right now.';
}

const FIELDS = 'number,title,body,labels';

/** The repo Cairvio keeps this project's cards in. In a fork, `gh` on its own could pick the other one. */
export function boardRepo(project: string): string | null {
  try {
    const repo = (JSON.parse(readFileSync(join(project, 'cairvio.json'), 'utf8')) as { board?: { repo?: unknown } }).board?.repo;
    return typeof repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(repo) ? repo : null;
  } catch { return null; }
}

/** The title of the board Cairvio uses here. The list of cards names boards by title, and Cairvio knows its own by number. */
function boardTitle(project: string): Promise<string | undefined> {
  let board: { owner?: unknown; repo?: unknown; project?: unknown } = {};
  try { board = (JSON.parse(readFileSync(join(project, 'cairvio.json'), 'utf8')) as { board?: typeof board }).board ?? {}; } catch { /* no board of its own */ }
  const owner = typeof board.owner === 'string' ? board.owner : boardRepo(project)?.split('/')[0];
  if (typeof board.project !== 'number' || !owner || !/^[\w-]+$/.test(owner)) return Promise.resolve(undefined);
  return new Promise((done) => {
    execFile('gh', ['project', 'view', String(board.project), '--owner', owner, '--format', 'json'], { cwd: project, windowsHide: true, timeout: 30_000 }, (error, out) => {
      try { done(error ? undefined : (JSON.parse(out) as { title?: string }).title); } catch { done(undefined); }
    });
  });
}

/** The project is on GitHub while nobody said which board it uses, so its cards may well be there. */
function maybeOnGithub(project: string): boolean {
  if (chosenBoard(project)) return false;
  try {
    if ((JSON.parse(readFileSync(join(project, 'cairvio.json'), 'utf8')) as { board?: { use?: unknown } }).board?.use) return false;
    return /^\s*url\s*=.*\bgithub\.com[:/]/m.test(readFileSync(join(gitPlaces(project)!.common, 'config'), 'utf8'));
  } catch { return false; }
}

/** Whether the cards are on this computer, on Cairvio's own board: the rule of every Cairvio command (lib/boarduse.mjs), but a
 *  project that is on GitHub keeps showing its cards from there until someone chose. */
export const cardsHere = (project: string): boolean => boardAt(project)?.use === 'cairvio' && !maybeOnGithub(project);

const board = (project: string, program: string, args: string[]) => new Promise<string>((done, fail) => {
  execFile('node', [program, 'board', ...args], { cwd: project, windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 60_000 },
    (error, out, err) => (error ? fail(Error(err.trim().split('\n')[0] || error.message)) : done(out)));
});

/** What `cairvio board --list --json` prints, as cards. */
export function ownCards(said: string): Card[] {
  const { cards } = JSON.parse(said) as { cards: (Omit<Issue, 'labels'> & { labels: string[] })[] };
  return toCards(cards.map((c) => ({ ...c, labels: c.labels.map((name) => ({ name })) })));
}

const TITLE = 120;
/** Puts a card on the board on this computer. What the person typed is one argument, and never one that starts an option. */
export async function addCard(project: string, program: string, { title, kind }: NewCard): Promise<void> {
  const words = title.replace(/\s+/g, ' ').trim().replace(/^-+\s*/, '');
  if (!words) throw Error('Say what the card is about.');
  if (!cardsHere(project)) throw Error('The cards of this project are on GitHub.');
  const labelled = ['--label', kind === 'bug' ? 'bug' : 'feature'];
  if (words.length <= TITLE) { await board(project, program, ['--add', words, ...labelled]); return; }
  // a long one gets a short title, and all of it stands in the card
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-card-'));
  try {
    writeFileSync(join(dir, 'card.md'), title.trim());
    await board(project, program, ['--add', `${words.slice(0, TITLE - 1).replace(/\s+\S*$/, '')}…`, ...labelled, '--body-file', join(dir, 'card.md')]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** The project's open cards and their column: from the board on this computer, or from GitHub with the person's own `gh`. */
export async function listCards(project: string, program: string): Promise<CardList> {
  try {
    if (!cardsHere(project)) return await fromGithub(project);
    return { ok: true, here: true, cards: ownCards(await board(project, program, ['--list', '--json'])) };
  } catch { return { ok: false, why: whyNot('') }; }
}

function fromGithub(project: string, fields = `${FIELDS},projectItems`): Promise<CardList> {
  const repo = boardRepo(project);
  return new Promise((done) => {
    execFile('gh', ['issue', 'list', ...(repo ? ['--repo', repo] : []), '--state', 'open', '--limit', '1000', '--json', fields],
      { cwd: project, windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 60_000 },
      (error, stdout, stderr) => {
        // A sign-in that may not read boards still reads the cards themselves.
        if (error && fields !== FIELDS && /read:project|projectItems/.test(stderr)) { done(fromGithub(project, FIELDS)); return; }
        if (error) { done({ ok: false, why: whyNot(`${error.message}\n${stderr}`) }); return; }
        let issues: Issue[];
        try { issues = JSON.parse(stdout) as Issue[]; } catch { done({ ok: false, why: whyNot('') }); return; }
        const several = new Set(issues.flatMap((i) => (i.projectItems ?? []).map((p) => p.title))).size > 1;
        void (several ? boardTitle(project) : Promise.resolve(undefined)).then((title) => done({ ok: true, cards: toCards(issues, title) }));
      });
  });
}
