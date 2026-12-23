// The only code that talks to the GitHub board (a Projects board over the repo's issues), through `gh`.
// Pure apart from the runner: every call is `run(args, input)` with an argument list (never a shell string),
// so tests pass a fake and the real one is in workflow/tools/board.mjs. Columns and type labels come from the config.

import { addDepends, dependsElsewhere, dependsOn, dependsOnLines, ownRefs, ownRefsOnLines, removeDepends } from './cardgraph.mjs';
import { looksLikeFile, setTouches, touchedPaths } from './claims.mjs';
import { inMode } from './standalone.mjs';

/** A failure said as one plain sentence, safe to print as is. */
export class BoardError extends Error {
  constructor(message) { super(message); this.name = 'BoardError'; }
}

// One plain sentence for a failed gh call: missing, no network, not signed in, or gh's own first line. Marked `gh`, so a
// read-only command can carry on with a warning instead of stopping the flow around it.
function failure(res, what) {
  const e = ghFailure(res, what);
  e.gh = true;
  return e;
}
function ghFailure(res, what) {
  if (res.error?.code === 'ENOENT') {
    return new BoardError('gh (the GitHub command line) is not installed or not on the PATH: install it from https://cli.github.com and run gh auth login.');
  }
  const err = `${res.stderr ?? ''}`.trim();
  if (/rate limit|submitted too quickly|secondary rate|abuse detection/i.test(err)) {
    return new BoardError("GitHub's rate limit stopped gh: wait a while (up to an hour) and run it again.");
  }
  if (/auth login|not logged in|authentication|HTTP 401|Bad credentials/i.test(err)) {
    return new BoardError('gh is not signed in to GitHub: run gh auth login (and gh auth refresh -s project for the board).');
  }
  if (/connect|network|resolve host|timeout|timed out|no such host|internet/i.test(err)) {
    return new BoardError('The board cannot be reached: gh could not connect to GitHub (no network?).');
  }
  if (/scope|project/i.test(err) && /permission|scope|access/i.test(err)) {
    return new BoardError('gh may not touch the board: run gh auth refresh -s project.');
  }
  const first = err.split('\n').find((l) => l.trim()) ?? res.error?.message ?? 'no answer';
  return new BoardError(`gh failed while ${what}: ${first.trim().replace(/\s+/g, ' ').slice(0, 160)}`);
}

function gh(run, what, args, input) {
  let res;
  try { res = run(args, input); } catch (e) { res = { status: null, stdout: '', stderr: '', error: e }; }
  if (res.error || res.status !== 0) throw failure(res, what);
  return `${res.stdout ?? ''}`;
}

function ghJson(run, what, args) {
  const out = gh(run, what, args);
  try { return JSON.parse(out); } catch { throw new BoardError(`gh gave an answer that is not JSON while ${what}.`); }
}

/** What the board and labels are, read once and kept: pass one to createCard (and the others) for many calls in a row. */
export const boardCache = () => ({});

const project = (board) => [String(board.project), '--owner', board.owner];
const columnList = (names) => names.join(', ');

/** The column field (Status by default) and its options, read from the project; ids are never hard-coded. */
function statusField(board, run, cache = {}) {
  if (cache.field) return cache.field;
  const { fields = [] } = ghJson(run, 'reading the board', ['project', 'field-list', ...project(board), '--format', 'json']);
  const name = board.field ?? 'Status';
  const field = fields.find((f) => f.name === name && Array.isArray(f.options));
  if (!field) throw new BoardError(`The board has no column field called "${name}".`);
  return (cache.field = field);
}

function knownColumn(board, column) {
  if (!board.columns.includes(column)) {
    throw new BoardError(`There is no column "${column}" on the board. The columns are: ${columnList(board.columns)}.`);
  }
}

function projectId(board, run, cache = {}) {
  if (!cache.projectId) cache.projectId = ghJson(run, 'reading the board', ['project', 'view', ...project(board), '--format', 'json']).id;
  return cache.projectId;
}

function setColumn(board, run, itemId, column, cache) {
  const field = statusField(board, run, cache);
  const option = field.options.find((o) => o.name === column);
  if (!option) {
    throw new BoardError(`The board has no column "${column}". It has: ${columnList(field.options.map((o) => o.name))}.`);
  }
  gh(run, 'setting the column', ['project', 'item-edit', '--id', itemId, '--project-id', projectId(board, run, cache),
    '--field-id', field.id, '--single-select-option-id', option.id]);
}

const repoLabels = (board, run, cache) => cache.labels ??= new Set(ghJson(run, 'reading the labels',
  ['label', 'list', '--repo', board.repo, '--limit', '1000', '--json', 'name']).map((l) => l.name));

/** Makes the labels the repo lacks; returns the names made. `colorOf(name)` picks the colour (the config's `labelColor` by default). */
function ensureLabels(board, run, labels, cache = {}, colorOf = () => board.labelColor ?? 'ededed') {
  const made = [];
  if (!labels.length) return made;
  const have = repoLabels(board, run, cache);
  for (const name of labels) {
    if (have.has(name)) continue;
    gh(run, 'making a label', ['label', 'create', name, '--repo', board.repo, '--color', colorOf(name)]);
    have.add(name);
    made.push(name);
  }
  return made;
}

// The label groups the config names (`board.types` and `board.labels`: areas, effort, feasibility), each with a colour.
const LABEL_COLORS = { types: 'c5def5', areas: 'ededed', value: 'f9d0c4', effort: 'fef2c0', feasibility: 'd4f0d4', milestone: '0e8a16' };
export function labelGroups(board) {
  const l = board.labels ?? {};
  return { types: board.types ?? [], areas: l.areas ?? [], value: l.value ?? [], effort: l.effort ?? [], feasibility: l.feasibility ?? [], milestone: l.milestone ?? [] };
}
const allLabels = (board) => Object.values(labelGroups(board)).flat();
const colorFor = (board) => { const g = labelGroups(board); return (name) => LABEL_COLORS[Object.keys(g).find((k) => g[k].includes(name))] ?? 'ededed'; };

// The config's type labels (`board.types`): a card has exactly one; none in the config means no rule.
const typesOf = (board, labels) => (board.types ?? []).filter((t) => labels.includes(t));

function oneType(board, labels) {
  if (!board.types?.length || typesOf(board, labels).length === 1) return;
  throw new BoardError(`A card needs exactly one type label: ${board.types.join(', ')} (add it with --label).`);
}

/** Makes the issue (labels made first when missing), puts it on the board and sets its column. */
export function createCard(board, run, { title, body = '', labels = [], column }, cache = boardCache()) {
  knownColumn(board, column);
  oneType(board, labels);
  ensureLabels(board, run, labels, cache);
  const url = gh(run, 'making the card', ['issue', 'create', '--repo', board.repo, '--title', title, '--body-file', '-',
    ...labels.flatMap((l) => ['--label', l])], body).trim().split('\n').pop().trim();
  const number = Number(url.match(/\/issues\/(\d+)$/)?.[1]);
  if (!number) throw new BoardError(`gh made the card but did not say its number (it said "${url}").`);
  try {
    const item = ghJson(run, 'putting the card on the board', ['project', 'item-add', ...project(board), '--url', url, '--format', 'json']);
    setColumn(board, run, item.id, column, cache);
    return { number, url, itemId: item.id };
  } catch (e) {
    // The issue exists already: say which, so a caller that keeps a list does not make it twice.
    if (e instanceof BoardError) e.card = { number, url };
    throw e;
  }
}

/** Puts an existing issue (feedback, an error alert, an idea filed on GitHub) on the board with its labels, in `column`. */
export function adoptCard(board, run, number, { labels = [], column }, cache = boardCache()) {
  knownColumn(board, column);
  oneType(board, labels);
  ensureLabels(board, run, labels, cache);
  if (labels.length) gh(run, `labelling card #${number}`, ['issue', 'edit', String(number), '--repo', board.repo, ...labels.flatMap((l) => ['--add-label', l])]);
  const item = ghJson(run, 'putting the card on the board', ['project', 'item-add', ...project(board), '--url', `https://github.com/${board.repo}/issues/${Number(number)}`, '--format', 'json']);
  setColumn(board, run, item.id, column, cache);
  return { number: Number(number), itemId: item.id };
}

/** Moves card #number to the column with that name. */
export function moveCard(board, run, number, column, cache = boardCache()) {
  knownColumn(board, column);
  setColumn(board, run, itemId(board, run, number, cache), column, cache);
}

// The card's entry on our project, from one small query for that issue (not the whole board); kept in the cache.
// `gh issue view --json projectItems` has no item id, so this is GraphQL. Numbers go in as variables.
const ITEM_QUERY = 'query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){issue(number:$n){projectItems(first:20){nodes{id project{number}}}}}}';

function itemId(board, run, number, cache) {
  const n = Number(number);
  const ids = cache.itemIds ??= new Map();
  if (ids.has(n)) return ids.get(n);
  const [owner, repo] = board.repo.split('/');
  const res = ghJson(run, `finding card #${n} on the board`, ['api', 'graphql', '-f', `query=${ITEM_QUERY}`,
    '-f', `o=${owner}`, '-f', `r=${repo}`, '-F', `n=${n}`]);
  const nodes = res.data?.repository?.issue?.projectItems?.nodes ?? [];
  const item = nodes.find((i) => i?.project?.number === Number(board.project));
  if (!item?.id) throw new BoardError(`Card #${n} is not on the board.`);
  ids.set(n, item.id);
  return item.id;
}

function extractCommentId(url) {
  const m = /#(issuecomment-\d+)\b/.exec(String(url ?? ''));
  return m ? m[1] : null;
}

/** Adds a comment to card #number (the text goes in on stdin, never on the command line). Returns { url, commentId } when gh prints the comment URL. */
export function commentCard(board, run, number, text) {
  const out = gh(run, `commenting on card #${number}`, ['issue', 'comment', String(number), '--repo', board.repo, '--body-file', '-'], text).trim();
  const url = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || null;
  return { url, commentId: extractCommentId(url) };
}

const BLOCKED = 'Blocked';

/** Moves card #number to Blocked and adds the reason as a comment ("Blocked: <reason>"). A reason is required. */
export function blockCard(board, run, number, reason, cache = boardCache()) {
  const why = `${reason ?? ''}`.trim();
  if (!why) throw new BoardError(`Say why card #${number} is blocked: --block <number> "<reason>".`);
  moveCard(board, run, number, BLOCKED, cache);
  commentCard(board, run, number, `Blocked: ${why}`);
}

/** Title, text, labels, state and column of card #number. */
export function readCard(board, run, number) {
  const c = ghJson(run, `reading card #${number}`, ['issue', 'view', String(number), '--repo', board.repo,
    '--json', 'number,title,body,state,url,labels,projectItems']);
  const onBoard = (c.projectItems ?? []).find((p) => p.status?.name);
  return { number: c.number, title: c.title, body: c.body, state: c.state, url: c.url,
    labels: (c.labels ?? []).map((l) => l.name), column: onBoard?.status.name ?? null };
}

/** What a new card lacks of the labels the ranking, the review and the grouping read (a type, an area, an effort), each with the
 *  command that sets it: [] when it has them, or when the config names no such labels. */
export function missingLabels(board, number, labels) {
  const groups = labelGroups(board);
  const word = (l) => l.replace(/^[^:]*:\s*/, '');
  return [['type', groups.types, `gh issue edit ${number} --repo ${board.repo} --add-label <${groups.types.join('|')}>`],
    ['area', groups.areas, `gh issue edit ${number} --repo ${board.repo} --add-label "<${groups.areas.join('|')}>"`],
    ['effort', groups.effort, inMode`npm run board -- --rate ${number} effort <${groups.effort.map(word).join('|')}>`]]
    .filter(([, names]) => names.length && !names.some((n) => labels.includes(n))).map(([what, , fix]) => `no ${what} (${fix})`);
}

/**
 * Rates card #number in one label group (value, effort, feasibility): sets "<group>: <word>" and takes off the group's other
 * labels, so a card never holds two values. The words are the config's (board.labels.<group>). Returns the label set.
 */
export function rateCard(board, run, number, group, word) {
  const names = labelGroups(board)[group];
  if (!['value', 'effort', 'feasibility'].includes(group) || !names?.length) throw new BoardError(`Rate value, effort or feasibility, for example --rate ${number} value high.`);
  const label = names.find((l) => l.toLowerCase() === `${group}: ${String(word ?? '').toLowerCase()}`);
  if (!label) throw new BoardError(`${group} is one of: ${names.map((l) => l.replace(/^[^:]+:\s*/, '')).join(', ')}.`);
  const card = readCard(board, run, number);
  const drop = card.labels.filter((l) => names.includes(l) && l !== label);
  ensureLabels(board, run, [label], {}, colorFor(board));
  gh(run, `rating card #${number}`, ['issue', 'edit', String(number), '--repo', board.repo, '--add-label', label, ...drop.flatMap((l) => ['--remove-label', l])]);
  return label;
}

/** Writes card #number's whole text (a card sized for its area gets its line: lib/shipped.mjs withSized). */
export function writeBody(board, run, number, body) {
  gh(run, `writing the text of #${number}`, ['issue', 'edit', String(number), '--repo', board.repo, '--body-file', '-'], body);
}

/** Takes `label` off card #number (the owner let a card an agent made onto the list: board --accept). */
export function unlabelCard(board, run, number, label) {
  gh(run, `taking "${label}" off card #${number}`, ['issue', 'edit', String(number), '--repo', board.repo, '--remove-label', label]);
}

/** Card #number depends on the cards `on` (they must be done first): a "Depends on: #a, #b" line in its text, kept in one line. */
/** Adds (or with remove takes off) what card `number` depends on; returns the full list it ends up with ("#3", "owner/repo#852"). */
export function dependCard(board, run, number, on, { remove = false } = {}) {
  if (!on.length) throw new BoardError(`Name what #${number} depends on, for example --depends ${number} 1,3.`);
  if (on.includes(number)) throw new BoardError(`#${number} cannot depend on itself.`);
  const c = readCard(board, run, number);
  // this repo's own name before a number is this board's card, as the graph reads it (ownRefs)
  const mine = ownRefsOnLines(c.body, board.repo);
  const body = remove ? removeDepends(mine, on) : addDepends(mine, on);
  gh(run, `writing the dependencies of #${number}`, ['issue', 'edit', String(number), '--repo', board.repo, '--body-file', '-'], body);
  return [...dependsOn(body).map((n) => `#${n}`), ...dependsElsewhere(body)];
}

/** Sets the files card #number will change (its "Touches" line: the plan and today's work read it); returns the paths written. */
export function touchCard(board, run, number, paths) {
  const clean = [...new Set(paths.map((p) => p.trim()).filter(looksLikeFile))];
  if (!clean.length) throw new BoardError(`Name the files or folders #${number} changes, for example --touches ${number} "src/core/geo.ts, src/web/panels/".`);
  const c = readCard(board, run, number);
  const body = setTouches(c.body, clean);
  gh(run, `writing the files #${number} touches`, ['issue', 'edit', String(number), '--repo', board.repo, '--body-file', '-'], body);
  return touchedPaths(body);
}

export const PLAN_MARK = '<!-- kit:plan -->';

/** Saves an approved (or draft) plan as a structured comment on card #number and updates its Touches line when paths are given. */
export function savePlan(board, run, number, { text, touches = [], approvedOn = null, skipComment = false, existingCommentUrl = null, existingCommentId = null }) {
  const bodyText = String(text ?? '').trim();
  if (!bodyText) throw new BoardError(`Plan text is empty for #${number}.`);
  const cleanTouches = [...new Set(touches.map((p) => String(p).trim()).filter(looksLikeFile))];
  const header = approvedOn ? `**Approved plan** (${approvedOn})` : '**Plan** (pending approval)';
  const lines = [PLAN_MARK, header, '', bodyText];
  if (cleanTouches.length && !/^\*\*Touches:\*\*/m.test(bodyText)) lines.push('', `**Touches:** ${cleanTouches.map((p) => `\`${p}\``).join(', ')}`);
  const body = lines.join('\n');
  let commentUrl = existingCommentUrl;
  let commentId = existingCommentId;
  if (!skipComment) {
    const posted = commentCard(board, run, number, body);
    commentUrl = posted.url;
    commentId = posted.commentId;
  }
  let writtenTouches = [];
  if (cleanTouches.length) {
    try {
      writtenTouches = touchCard(board, run, number, cleanTouches);
    } catch (e) {
      if (e instanceof BoardError) {
        e.partialSave = { number: Number(number), approvedOn, commentUrl, commentId, touchesRequested: cleanTouches, touchesWritten: [] };
      }
      throw e;
    }
  }
  return {
    number: Number(number),
    approvedOn,
    touches: writtenTouches,
    ...(commentUrl ? { commentUrl } : {}),
    ...(commentId ? { commentId } : {}),
  };
}

/** Reads the latest kit plan comment saved on card #number, or null when none exists. */
export function readPlan(board, run, number) {
  const res = ghJson(run, `reading plan comments on #${number}`, ['issue', 'view', String(number), '--repo', board.repo, '--json', 'comments']);
  return latestPlan(res.comments);
}

export function latestPlan(input) {
  const comments = Array.isArray(input) ? input : [];
  const plan = [...comments].reverse().find((c) => String(c.body ?? '').trimStart().startsWith(PLAN_MARK));
  if (!plan) return null;
  const body = String(plan.body).trim();
  const approvedOn = /^\*\*Approved plan\*\*\s*\(([^)]+)\)/m.exec(body)?.[1]?.trim() ?? null;
  const commentId = extractCommentId(plan.url) ?? (typeof plan.id === 'string' && plan.id ? plan.id : null);
  return { body, approvedOn, createdAt: plan.createdAt ?? null, commentId };
}

/** Cards (open and closed, at most 20) whose title or text contains the words; the words go to gh as one argument. */
export function searchCards(board, run, words) {
  const text = String(words ?? '').trim();
  if (!text) throw new BoardError('Search needs some words, for example --search "export to pdf".');
  return ghJson(run, 'searching the cards', ['issue', 'list', '--repo', board.repo, '--state', 'all', '--limit', '20',
    '--search', text, '--json', 'number,title,state,projectItems'])
    .map((c) => ({ number: c.number, title: c.title, state: String(c.state).toLowerCase(),
      column: (c.projectItems ?? []).find((p) => p.status?.name)?.status.name ?? null }));
}


/** Every card (open and closed, at most 1000): number, title, state (lower case), labels, column, and when it was made and last
 *  changed, for the worksheet, the ranking and the triage. `wholeText`: the card's whole text (the stage check reads it). */
export function listCards(board, run, { wholeText = false } = {}) {
  return withElsewhere(run, ghJson(run, 'reading the cards', ['issue', 'list', '--repo', board.repo, '--state', 'all', '--limit', '1000',
    '--json', 'number,title,state,labels,projectItems,createdAt,updatedAt,closedAt,body'])
    .map((c) => ({ number: c.number, title: c.title, state: String(c.state).toLowerCase(), labels: (c.labels ?? []).map((l) => l.name),
      column: (c.projectItems ?? []).find((p) => p.status?.name)?.status.name ?? null, createdAt: c.createdAt ?? null, updatedAt: c.updatedAt ?? null, closedAt: c.closedAt ?? null,
      // otherwise only the "Depends on: #n" lines are kept from the text (lib/cardgraph.mjs), not the whole body
      // (and its "Touches" line: what it changes, for today's plan, lib/today.mjs; and its "Sized up for its area" line, for the ranking)
      // (a card that names this repo in a dependency, "owner/repo#852", means its own board's #852: ownRefs)
      body: wholeText ? (ownRefs(c.body, board.repo) ?? '') : [dependsOnLines(ownRefs(c.body, board.repo)), /^\W*touches\W*[:.].*$/im.exec(String(c.body ?? ''))?.[0] ?? '', /^\W*sized (?:up|down) for its area\b.*$/im.exec(String(c.body ?? ''))?.[0] ?? ''].filter(Boolean).join('\n') })));
}

/**
 * Each open card's dependencies on cards in other repos that are still open there (`waitsElsewhere`: "owner/repo#6") and when
 * the others closed (`closedElsewhere`: { "owner/repo#5": closedAt }): such a
 * card waits until that one is closed, as it would for one of its own (lib/cardgraph.mjs). One look per card named; one
 * that cannot be read (no access, gone) counts as open, said in `why`.
 */
function withElsewhere(run, cards) {
  const state = new Map();
  for (const c of cards.filter((x) => x.state === 'open')) {
    const refs = dependsElsewhere(c.body);
    if (!refs.length) continue;
    for (const ref of refs) if (!state.has(ref)) {
      const [repo, n] = ref.split('#');
      let s = { state: 'unknown', closedAt: null };
      try { const v = JSON.parse(gh(run, `reading ${ref}`, ['issue', 'view', n, '--repo', repo, '--json', 'state,closedAt'])); s = { state: String(v.state).toLowerCase(), closedAt: v.closedAt ?? null }; } catch { /* unread: waits */ }
      state.set(ref, s);
    }
    c.waitsElsewhere = refs.filter((r) => state.get(r).state !== 'closed');
    // when each closed there, so --next can say the card is unlocked once the last of them is
    c.closedElsewhere = Object.fromEntries(refs.filter((r) => state.get(r).state === 'closed').map((r) => [r, state.get(r).closedAt]));
  }
  return cards;
}

/** Closes card #number with the reason as its last comment (a duplicate, out of date, won't do: the owner said so). */
export function closeCard(board, run, number, reason) {
  if (!String(reason ?? '').trim()) throw new BoardError(`Say why #${number} is closed, for example --close ${number} "duplicate of #12".`);
  gh(run, `closing card #${number}`, ['issue', 'close', String(number), '--repo', board.repo, '--comment', reason]);
}

/** Every card's number, state and whole text as GitHub has it (nothing rewritten), for a change written back to many cards. */
export function rawCards(board, run, { state = 'all' } = {}) {
  return ghJson(run, 'reading the cards', ['issue', 'list', '--repo', board.repo, '--state', state, '--limit', '1000', '--json', 'number,state,body'])
    .map((c) => ({ number: c.number, state: String(c.state).toLowerCase(), body: c.body ?? '' }));
}

/** Takes card #number off the board (the issue itself stays). */
export function removeFromBoard(board, run, number, cache = boardCache()) {
  gh(run, `taking card #${number} off the board`, ['project', 'item-delete', String(board.project), '--owner', board.owner, '--id', itemId(board, run, number, cache)]);
}

/** The boards (projects) linked to a repo: [{ number, title, owner }] (owner: the user or organisation the board belongs to). */
export function repoProjects(run, repo) {
  const [o, r] = repo.split('/');
  const res = ghJson(run, `reading the boards of ${repo}`, ['api', 'graphql', '-f', 'query=query($o:String!,$r:String!){repository(owner:$o,name:$r){projectsV2(first:20){nodes{number title owner{... on User{login} ... on Organization{login}}}}}}', '-f', `o=${o}`, '-f', `r=${r}`]);
  return (res.data?.repository?.projectsV2?.nodes ?? []).map((p) => ({ number: p.number, title: p.title, owner: p.owner?.login ?? o }));
}

/** Which columns from the config the project lacks (empty when it has them all), the ones it has, and the
 *  open cards with no type label from the config (`untyped`, empty when the config lists no types), and the labels the config
 *  names (types, areas, effort, feasibility) that the repo does not have (`unknownLabels`). */
export function checkBoard(board, run, cache = boardCache()) {
  const have = statusField(board, run, cache).options.map((o) => o.name);
  const untyped = !board.types?.length ? [] : ghJson(run, 'reading the cards', ['issue', 'list', '--repo', board.repo,
    '--state', 'open', '--limit', '1000', '--json', 'number,title,labels'])
    .filter((c) => !typesOf(board, (c.labels ?? []).map((l) => l.name)).length)
    .map((c) => ({ number: c.number, title: c.title }));
  const named = allLabels(board);
  const unknownLabels = named.length ? named.filter((n) => !repoLabels(board, run, cache).has(n)) : [];
  return { columns: have, missing: board.columns.filter((c) => !have.includes(c)), untyped, unknownLabels };
}

// GraphQL takes the option list inline; names are JSON strings, colours an enum. Options are matched by name, so cards keep their column.
const optionList = (names) => '[' + names.map((n) => `{name: ${JSON.stringify(n)}, color: GRAY, description: ""}`).join(', ') + ']';

/**
 * Sets the board up from the config: the labels (types, areas, effort, feasibility), the project (made when `board.project` is not
 * a number yet, titled `title`, and linked to the repo), and the column field's options (the config's columns in order; options the
 * board already has and the config does not list stay, after them). Safe to run again: it only makes what is missing.
 */
export function initBoard(board, run, cache = boardCache(), { title } = {}) {
  const labelsMade = ensureLabels(board, run, allLabels(board), cache, colorFor(board));
  let project = Number(board.project), created = false;
  if (!Number.isInteger(project) || project <= 0) {
    project = Number(ghJson(run, 'making the project', ['project', 'create', '--owner', board.owner, '--title', title ?? board.repo.split('/')[1], '--format', 'json']).number);
    if (!project) throw new BoardError(inMode`gh made the project but did not say its number: look it up on GitHub and put it in workflow/config/board.json under board.project.`);
    created = true;
    try { run(['project', 'link', String(project), '--owner', board.owner, '--repo', board.repo]); } catch { /* linking is a convenience */ }
  }
  const b = { ...board, project };
  const field = statusField(b, run, cache);
  const have = field.options.map((o) => o.name);
  const columnsAdded = board.columns.filter((c) => !have.includes(c));
  if (columnsAdded.length) {
    const names = [...board.columns, ...have.filter((n) => !board.columns.includes(n))];
    const query = `mutation { updateProjectV2Field(input: {fieldId: ${JSON.stringify(field.id)}, singleSelectOptions: ${optionList(names)}}) { projectV2Field { ... on ProjectV2SingleSelectField { id } } } }`;
    gh(run, 'setting the columns', ['api', 'graphql', '-f', `query=${query}`]);
    delete cache.field;
  }
  return { project, created, labelsMade, columnsAdded };
}
