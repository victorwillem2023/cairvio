#!/usr/bin/env node
// What each shipped card took, kept and shown (lib/shipped.mjs): the other side of a card's effort label.
//   npm run shipped                        what the cards took: by effort label, the ones bigger than they looked, the areas that
//                                          run big, what the review keeps finding, the files that got in the way (/retro reads it)
//   npm run shipped -- --weeks 4           names one by one only the cards of the last 4 weeks (the labels are measured over all)
//   npm run shipped -- --note <topic> [--rounds <n>] [--review "<kind>=<n>, ..." | --review none] [--hard "<file>: <what got in the way>"]...
//                                          what only the builder knows, added to the feature's record (/ship step 9): what the fresh
//                                          review found by kind (missing, extra, tests, two-ways, messier, rule-copied, safety, data,
//                                          other, with its words: other=2 (naming; dead code)), the files that made it harder, and
//                                          --rounds only to correct the count
//   node workflow/tools/shipped.mjs --record <topic> --dir <session folder> [--card <n,m>] --subject "<s>"
//                                          session.mjs --finish runs this, never a person: the size of the change against main,
//                                          the days since the session started, the cards' labels, and from the chats that worked
//                                          on it (lib/chatwork.mjs) the tokens and the rounds with the owner; it says when a
//                                          review ran or was due and what it found is not kept yet
// The records are a line each in git's common folder (workflow-shipped.jsonl): no commit, one file for every session folder.
// They stay on this computer; a fresh clone starts measuring again.
import { loadReview, reviewMetrics } from './lib/reviewstate.mjs';
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { addRecord, FINDINGS, otherWords, parseHard, parseReview, recordsText, shipRecord, sizedFrom, tookLines, trendLines, withNote } from './lib/shipped.mjs'; import { datesOfCards } from './lib/board.mjs';
import { shippedFile, shippedRecords } from './lib/codestate.mjs';
import { featureChats, sessionStart } from './lib/featurechats.mjs';
import { cmd, standalone } from './lib/standalone.mjs';
import { tokens as tokenCount } from './lib/sessioncost.mjs';
import { needs, readLevels, FILE as LEVELS } from './lib/levels.mjs';
import { over } from './lib/reviewdue.mjs';
import { MAIN } from './lib/branch.mjs';
import { readConfig } from './lib/config.mjs';
import { shipTimeOf } from './lib/shippass.mjs';

const git = (cwd, ...a) => { try { return execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }).trim(); } catch { return ''; } };
const root = git(process.cwd(), 'rev-parse', '--show-toplevel');
const main = git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir').replace(/[\\/]\.git$/, '');
const argv = process.argv.slice(2);
const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const values = (name) => argv.flatMap((a, i) => (a === name && argv[i + 1] !== undefined ? [argv[i + 1]] : []));
const save = (records) => writeFileSync(shippedFile(main), recordsText(records));

/** The labels of the cards together, read from the board, and the effort they had before any was sized for its area (the biggest,
 *  as the record's effort; null when none was): nothing when the board cannot be read (the record is kept without them). */
async function labelsOf(cards, board) {
  if (!board?.repo || !cards.length) return { labels: [], sizedFrom: null };
  try {
    const { readCard } = await import('./lib/board.mjs');
    const { ghRun } = await import('./lib/gh.mjs');
    const read = cards.map((n) => readCard(board, ghRun, n));
    const before = read.map((c) => sizedFrom(c.body) ?? c.labels.map((l) => /^effort:\s*(\w+)/i.exec(l)?.[1]?.toLowerCase()).find(Boolean));
    const sized = read.some((c) => sizedFrom(c.body));
    return { labels: [...new Set(read.flatMap((c) => c.labels))], sizedFrom: sized ? ['large', 'medium', 'small'].find((e) => before.includes(e)) ?? null : null };
  } catch { return { labels: [], sizedFrom: null }; }
}

if (argv.includes('--record')) {
  const topic = value('--record');
  const dir = value('--dir');
  if (!topic || !dir) { console.error('shipped: --record <topic> --dir <session folder> (session.mjs --finish runs it)'); process.exit(1); }
  const config = readConfig(main);
  const cards = String(value('--card') ?? '').split(',').map(Number).filter(Boolean);
  const started = sessionStart(main, topic);
  const chats = featureChats(main, { topic, dir, cards, since: started ? new Date(started) : null, prefix: config.session?.prefix ?? basename(main) });
  const record = shipRecord({
    topic, cards, subject: value('--subject') ?? '', started, numstat: git(dir, 'diff', '--numstat', '--no-renames', MAIN, 'HEAD'),
    added: git(dir, 'diff', '--name-only', '--no-renames', '--diff-filter=A', MAIN, 'HEAD'),
    ...(await labelsOf(cards, config.board)), areas: config.board?.labels?.areas ?? [], types: config.board?.types ?? [],
    ...(({ tokens, tokenParts, turns, tokensWhy, rounds }) => ({ tokens, tokenParts, turns, tokensWhy, rounds }))(chats),
    // the kit the project had when it shipped: what cards cost is compared across kit updates (lib/shipped.mjs, kitLine)
    kit: (() => {
      try {
        if (standalone) return JSON.parse(readFileSync(join(main, 'cairvio.json'), 'utf8')).version ?? null;
        return /^version=(\S+)/m.exec(readFileSync(join(main, 'workflow', 'record'), 'utf8'))?.[1] ?? null;
      } catch { return null; }
    })(),
    gate: shipTimeOf(dir),
  });
  const state = loadReview(dir);
  record.quality = reviewMetrics(state);
  if (state.history.length) record.review = parseReview(state.history.flatMap(h => h.findings.map(f => f.kind)).join(',') || 'none');
  const records = addRecord(shippedRecords(main), record);
  save(records);
  const kept = records.findLast((r) => r.topic === topic);
  const rounds = kept.rounds != null ? `, ${kept.rounds} round${kept.rounds === 1 ? '' : 's'} with you` : '';
  const tokens = kept.tokens ? `, ${tokenCount(kept.tokens)} tokens` : '';
  console.log(`Kept what it took: ${record.lines} line${record.lines === 1 ? '' : 's'} changed in ${record.files.length} file${record.files.length === 1 ? '' : 's'}${record.days != null ? ` over ${record.days} day${record.days === 1 ? '' : 's'}` : ''}${rounds}${tokens}${record.effort ? `, for a card labelled effort ${record.effort}` : ''} (${cmd('shipped')}).`);
  // what only the builder can add: the review's findings, when one ran or was due (by its label, no label counting as medium, or by its size)
  let due = false;
  try { const f = join(main, standalone?.levelsFile ?? LEVELS); const lv = readLevels(existsSync(f) ? readFileSync(f, 'utf8') : null); due = needs(lv.process.review, record.effort ?? 'medium') || over({ lines: record.lines, files: record.files.length }, lv.reviewAt); } catch { /* the levels cannot be read: due is not said */ }
  if ((chats.reviewed || due) && kept.review == null) console.log(`Not kept yet: what the review ${chats.reviewed ? 'found' : 'was due to find'}: ${cmd(`shipped --note ${topic} --review "<kind>=<n>, ..."`)} (other=<n> (<a few words>); --review none when it found nothing).`);
} else if (argv.includes('--note')) {
  const topic = value('--note');
  const rounds = value('--rounds');
  if (!topic || (rounds !== undefined && !/^\d+$/.test(rounds))) { console.error('shipped: --note <topic> [--rounds <n>] [--review "<kind>=<n>, ..." | --review none] [--hard "<file>: <what got in the way>"]...'); process.exit(1); }
  const hard = values('--hard').map(parseHard);
  if (hard.includes(null)) { console.error('shipped: --hard names one file and why, for example --hard "src/core/plan.ts: every caller builds its own week".'); process.exit(1); }
  const said = String(value('--review') ?? '').replace(/\([^)]*\)/g, '').split(/[,;]+/).map((p) => p.split(/[=:]/)[0].trim().toLowerCase()).filter((k) => k && k !== 'none' && !FINDINGS.includes(k));
  const { records, found } = withNote(shippedRecords(main), topic, { rounds: rounds === undefined ? null : Number(rounds), review: parseReview(value('--review')), others: otherWords(value('--review')), hard });
  if (!found) { console.log(`shipped: no record of "${topic}" to add to (one is kept when a feature is finished). Nothing was written.`); process.exit(0); }
  save(records);
  console.log(`shipped: noted on "${topic}"${said.length ? ` (${said.join(', ')} counted as "other": the kinds are ${FINDINGS.join(', ')})` : ''}`);
} else {
  const weeks = Number(value('--weeks')) || 0;
  const records = shippedRecords(main);
  console.log(tookLines(records, { since: weeks ? new Date(Date.now() - weeks * 7 * 86_400_000) : null }).join('\n'));
  // the five numbers, two weeks against the two before (lib/shipped.mjs trendLines); the cards' dates from the board when it can be read
  const config = (() => { try { return readConfig(main); } catch { return {}; } })();
  console.log(trendLines(records, { cards: datesOfCards(config.board, new Date(Date.now() - 28 * 86_400_000)) }).join('\n'));
}
