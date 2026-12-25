import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Card, CardList, NewCard } from '../shared/types';
import { boardAt } from '../../../payload/workflow/tools/lib/boarduse.mjs';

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

const TITLE_TTL = 10 * 60_000;
const CARDS_TTL = 15_000;
const titleCache = new Map<string, { at: number; value: Promise<string | undefined> }>();
const cardsCache = new Map<string, { at: number; list: CardList }>();
const inFlightCards = new Map<string, Promise<CardList>>();
const cardsGen = new Map<string, number>();

/** Clears cached cards and board title for `project` (or all projects when omitted). */
export function invalidateCards(project?: string): void {
  if (project) {
    cardsGen.set(project, (cardsGen.get(project) ?? 0) + 1);
    cardsCache.delete(project);
    inFlightCards.delete(project);
    titleCache.delete(project);
  } else {
    for (const k of new Set([...cardsCache.keys(), ...inFlightCards.keys(), ...cardsGen.keys()])) cardsGen.set(k, (cardsGen.get(k) ?? 0) + 1);
    cardsCache.clear();
    inFlightCards.clear();
    titleCache.clear();
  }
}

/** The title of the board Cairvio uses here. The list of cards names boards by title, and Cairvio knows its own by number. */
function boardTitle(project: string): Promise<string | undefined> {
  const hit = titleCache.get(project);
  if (hit && Date.now() - hit.at < TITLE_TTL) return hit.value;
  let board: { owner?: unknown; repo?: unknown; project?: unknown } = {};
  try { board = (JSON.parse(readFileSync(join(project, 'cairvio.json'), 'utf8')) as { board?: typeof board }).board ?? {}; } catch { /* no board of its own */ }
  const owner = typeof board.owner === 'string' ? board.owner : boardRepo(project)?.split('/')[0];
  if (typeof board.project !== 'number' || !owner || !/^[\w-]+$/.test(owner)) return Promise.resolve(undefined);
  const value = new Promise<string | undefined>((done) => {
    execFile('gh', ['project', 'view', String(board.project), '--owner', owner, '--format', 'json'], { cwd: project, windowsHide: true, timeout: 30_000 }, (error, out) => {
      try { done(error ? undefined : (JSON.parse(out) as { title?: string }).title); } catch { done(undefined); }
    });
  }).then((title) => {
    // Never cache transient failures/undefined titles for 10 minutes
    if (title === undefined && titleCache.get(project)?.value === value) titleCache.delete(project);
    return title;
  });
  titleCache.set(project, { at: Date.now(), value });
  return value;
}

/** Whether the cards are on this computer, on Cairvio's own board: the rule of every Cairvio command (lib/boarduse.mjs), but a
 *  project that is on GitHub keeps showing its cards from there until someone chose. */
export function cardsHere(project: string): boolean {
  const board = boardAt(project);
  return board?.use === 'cairvio' && !board.unsure;
}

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
export async function addCard(project: string, program: string, { title, kind, body }: NewCard & { body?: string }): Promise<void> {
  const words = title.replace(/\s+/g, ' ').trim().replace(/^-+\s*/, '');
  if (!words) throw Error('Say what the card is about.');
  if (!cardsHere(project)) throw Error('The cards of this project are on GitHub.');
  const labelled = ['--label', kind === 'bug' ? 'bug' : 'feature'];
  if (words.length <= TITLE && !body) { await board(project, program, ['--add', words, ...labelled]); invalidateCards(project); return; }
  // a long one gets a short title, and all of it stands in the card
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-card-'));
  try {
    writeFileSync(join(dir, 'card.md'), body ?? title.trim());
    await board(project, program, ['--add', words.length <= TITLE ? words : `${words.slice(0, TITLE - 1).replace(/\s+\S*$/, '')}…`, ...labelled, '--body-file', join(dir, 'card.md')]);
    invalidateCards(project);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Puts something the person pressed for on the board the project uses, also when that is on GitHub, and gives its number. */
export async function offerCard(project: string, program: string, { title, kind, body }: NewCard & { body: string }): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-card-'));
  try {
    writeFileSync(join(dir, 'card.md'), body);
    const out = await board(project, program, ['--add', title, '--label', kind, '--body-file', join(dir, 'card.md')]);
    const number = Number(/#(\d+) made in/.exec(out)?.[1]);
    if (!number) throw Error('The board didn’t say whether the card is there. Look at it before you try again.');
    invalidateCards(project);
    return number;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Takes a card off the board, with why. */
export const dropCard = (project: string, program: string, number: number, why: string): Promise<void> => board(project, program, ['--close', String(number), why]).then(() => invalidateCards(project));

/** The project's open cards and their column: from the board on this computer, or from GitHub with the person's own `gh`. */
export function listCards(project: string, program: string): Promise<CardList> {
  const pending = inFlightCards.get(project);
  if (pending) return pending;
  const gen = cardsGen.get(project) ?? 0;
  const run = (async (): Promise<CardList> => {
    try {
      if (!cardsHere(project)) {
        const hit = cardsCache.get(project);
        if (hit && Date.now() - hit.at < CARDS_TTL) return hit.list;
        const list = await fromGithub(project);
        if (list.ok && (cardsGen.get(project) ?? 0) === gen) cardsCache.set(project, { at: Date.now(), list });
        return list;
      }
      return { ok: true, here: true, cards: ownCards(await board(project, program, ['--list', '--json'])) };
    } catch { return { ok: false, why: whyNot('') }; }
  })().finally(() => { if (inFlightCards.get(project) === run) inFlightCards.delete(project); });
  inFlightCards.set(project, run);
  return run;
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
