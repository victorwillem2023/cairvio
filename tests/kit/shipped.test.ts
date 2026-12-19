// What each shipped card took (lib/shipped.mjs): the record a finish keeps, what the builder notes on it, and what the records
// say together: what the effort labels really mean here, which files got in the way, what the review keeps finding.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addRecord, areaFiles, calibrate, comingBack, hardFiles, otherWords, smallAreas, parseHard, parseNumstat, parseRecords, parseReview, recordsText, reviewPatterns, shipRecord, sizedEffort, sizedFrom, sizeForArea, tookLines, withNote, withSized } from '../../payload/workflow/tools/lib/shipped.mjs';
import { chatWork } from '../../payload/workflow/tools/lib/chatwork.mjs';
import { rankCards, scoreCard } from '../../payload/workflow/tools/lib/rank.mjs';
import { hotspots } from '../../payload/workflow/tools/lib/hotspots.mjs';
import { trendLines } from '../../payload/workflow/tools/lib/shipped.mjs';
import { freshChatLine, LONG_TURNS, thirdRoundLine } from '../../payload/workflow/tools/lib/chatwork.mjs';

const rec = (topic: string, effort: string | null, lines: number, more: Record<string, unknown> = {}) => ({ at: '2026-11-01T10:00:00.000Z', topic, cards: [], subject: '', started: null, days: null,
  files: ['src/a.ts'], lines, effort, areas: [] as string[], type: null, tokens: null, rounds: null, review: null, hard: [] as { file: string; why: string }[], ...more });
const many = (effort: string, sizes: number[], more: Record<string, unknown> = {}) => sizes.map((n, i) => rec(`${effort}-${n}-${i}`, effort, n, more));

describe('the record a finish keeps', () => {
  it('counts the lines and files of the change, without the files a script writes', () => {
    const files = parseNumstat('10\t2\tsrc/a.ts\n-\t-\tlogo.png\n400\t0\tpackage-lock.json\n90\t90\tdocs/MAP.md\n3\t0\tdocs/guide/plans.md\n');
    assert.deepEqual(files, [{ file: 'src/a.ts', lines: 12 }, { file: 'logo.png', lines: 0 }, { file: 'docs/guide/plans.md', lines: 3 }]);
  });
  it('takes the effort, area and type from the cards\' labels, the biggest effort when cards were built as one', () => {
    const r = shipRecord({ topic: 'rest-week', cards: ['12', '14'], subject: 'Plans: a rest week', at: '2026-11-10T12:00:00Z', started: '2026-11-08T09:00:00+01:00',
      numstat: '10\t2\tsrc/a.ts\n', labels: ['feature', 'effort: small', 'effort: large', 'area: Plans', 'value: high'], areas: ['area: UI', 'area: Plans'], types: ['ui', 'feature'] });
    assert.deepEqual([r.cards, r.effort, r.areas, r.type, r.lines, r.days], [[12, 14], 'large', ['area: Plans'], 'feature', 12, 2]);
    assert.deepEqual([r.rounds, r.review, r.hard], [null, null, []]);
  });
  it('keeps a record without labels or a start, and reads its own lines back', () => {
    const r = shipRecord({ topic: 'x', numstat: '' });
    assert.deepEqual([r.effort, r.days, r.lines, r.tokens], [null, null, 0, null]);
    assert.deepEqual(parseRecords(recordsText([r]) + 'not json\n{"other":1}\n'), [r]);
  });
  it('a finish of the same topic again replaces its record and keeps what was noted', () => {
    const first = { ...rec('pr', 'small', 100), rounds: 2 };
    const again = addRecord([rec('other', 'small', 5), first], rec('pr', 'small', 140, { at: '2026-11-03T10:00:00.000Z' }));
    assert.deepEqual(again.map((r) => [r.topic, r.lines, r.rounds]), [['other', 5, null], ['pr', 140, 2]]);
    assert.equal(addRecord([first], rec('pr', 'small', 9, { at: '2027-03-01T10:00:00.000Z' })).length, 2, 'months later it is another feature');
  });
});

describe('what the builder notes at /ship', () => {
  it('reads the review\'s findings by kind; an unknown kind counts as other, none as a clean review', () => {
    assert.deepEqual(parseReview('two-ways=1, tests: 2; naming'), { 'two-ways': 1, tests: 2, other: 1 });
    assert.deepEqual([parseReview('none'), parseReview(undefined)], [{}, null]);
  });
  it('keeps the words of an "other" finding, a semicolon inside the brackets too, and lists them', () => {
    assert.deepEqual(parseReview('other=2 (naming; dead code), tests=1'), { other: 2, tests: 1 });
    assert.deepEqual([otherWords('other=2 (naming; dead code), tests=1, layering'), otherWords('none'), otherWords('other=1')], [['naming', 'dead code', 'layering'], [], []]);
    const { records } = withNote([rec('a', 'small', 10, { cards: [7] })], 'a', { review: { other: 2 }, others: ['naming', 'dead code'] });
    assert.ok(tookLines(records).some((l) => /"other" findings, in its words: naming, dead code \(#7\)/.test(l)), tookLines(records).join('\n'));
  });
  it('rounds the builder noted are a correction the next finish keeps; counted ones are counted again', () => {
    const counted = addRecord([rec('pr', 'small', 100, { rounds: 1, measure: 'chats' })], rec('pr', 'small', 140, { rounds: 2 }));
    const noted = withNote([rec('pr', 'small', 100, { rounds: 1, measure: 'chats' })], 'pr', { rounds: 5 }).records;
    assert.deepEqual([counted[0].rounds, addRecord(noted, rec('pr', 'small', 140, { rounds: 2 }))[0].rounds], [2, 5]);
    assert.equal(addRecord([rec('pr', 'small', 100, { rounds: 3 })], rec('pr', 'small', 140, { rounds: 0 }))[0].rounds, 3, 'a record from before the count holds noted rounds');
  });
  it('a file that got in the way needs the file and the reason', () => {
    assert.deepEqual(parseHard('src\\core\\plan.ts: every caller builds its own week'), { file: 'src/core/plan.ts', why: 'every caller builds its own week' });
    assert.equal(parseHard('the planner was hard'), null);
  });
  it('adds the note to the topic\'s last record, and says when there is none', () => {
    const { records, found } = withNote([rec('a', 'small', 10), rec('b', 'small', 10)], 'a', { rounds: 3, review: { tests: 1 }, hard: [{ file: 'src/a.ts', why: 'two jobs' }] });
    assert.deepEqual([found, records[0].rounds, records[0].review, records[0].hard.length, records[1].rounds], [true, 3, { tests: 1 }, 1, null]);
    assert.equal(withNote(records, 'nope', { rounds: 1 }).found, false);
  });
});

describe('what the records say together', () => {
  it('says the tokens of a label from the new input (fresh and written to the cache) and output, not the cached re-reads; the totals only while no record has parts', () => {
    const chats = (e: string, fresh: number, cached: number, written = 0) => ({ ...rec('t', e, 10), measure: 'chats', tokens: fresh + cached + written, tokenParts: { cached, fresh, written, output: 0 }, turns: 3 });
    const c = calibrate([chats('small', 1000, 90_000), chats('small', 3000, 10_000), { ...rec('old', 'small', 10), measure: 'chats', tokens: 5_000_000 }]);
    assert.deepEqual([c.by.small.tokens, c.by.small.tokensIn], [2000, 'new'], 'a record with only a total is left out');
    assert.equal(calibrate([chats('small', 5, 90_000, 8000), chats('small', 5, 90_000, 4000)]).by.small.tokens, 6005, 'in Claude Code the new input is mostly what was written to the cache');
    const before = [90_000, 95_000, 100_000, 105_000, 110_000].map((tokens, i) => ({ ...rec(`old${i}`, 'small', 10), measure: 'chats', tokens }));
    const old = calibrate(before);
    assert.deepEqual([old.by.small.tokens, old.by.small.tokensIn], [100_000, 'all'], 'records kept before the parts still say their total');
    assert.match(tookLines(before).join('\n'), /100 k tokens in all/);
    assert.equal(shipRecord({ topic: 't', tokens: 9, tokenParts: { cached: 5, fresh: 2, written: 1, output: 1 }, turns: 4 }).turns, 4);
  });
  const records = [...many('small', [80, 100, 120, 90, 110]), ...many('medium', [300, 340, 280, 360, 320]), ...many('large', [900, 1000])];
  it('measures a medium card in small ones once both have five shipped cards; a label with fewer keeps its usual cost', () => {
    const c = calibrate(records);
    assert.deepEqual([c.by.small.lines, c.by.medium.lines, c.cost], [100, 320, { small: 1, medium: 3.2, large: 4, measured: ['small', 'medium'] }]);
    assert.equal(calibrate(many('small', [80, 100, 120, 90, 110])).cost, null, 'small alone measures nothing');
    assert.equal(calibrate(records.slice(1)).cost, null, 'four small cards are not enough');
  });
  it('keeps the measured cost between sensible ends, and a large card never cheaper than a medium one', () => {
    const c = calibrate([...many('small', [10, 10, 10, 10, 10]), ...many('medium', [900, 900, 900, 900, 900]), ...many('large', [20, 20, 20, 20, 20])]);
    assert.deepEqual([c.cost?.medium, c.cost?.large], [4, 4]);
  });
  it('names an area whose cards run bigger than their label, and the cards far bigger than they looked', () => {
    const ui = many('small', [200, 220, 180, 210], { areas: ['area: UI'] });
    const c = calibrate([...records, ...ui, rec('huge', 'small', 400, { cards: [41], rounds: 4 })]);
    // (its own cards pull the label's usual size up too: 150 lines now, so twice a plain small card reads as 1.4 times the label)
    assert.deepEqual(c.areas, { 'area: UI': 1.4 });
    assert.deepEqual(c.outliers.map((r) => r.topic), ['huge']);
  });
  it('the ranking counts effort with what was measured, and says so', () => {
    const card = (number: number, labels: string[]) => ({ number, title: `card ${number}`, state: 'open', labels, column: 'Backlog' });
    const cards = [card(1, ['value: high', 'effort: medium']), card(2, ['value: medium', 'effort: small']), card(3, ['value: high', 'effort: small', 'area: UI'])];
    assert.deepEqual(rankCards(cards).map((c) => c.number), [3, 2, 1], 'by the labels: a small card of high value first, then medium for small against high for medium, by number');
    const measured = { cost: { small: 1, medium: 1.2, large: 4, measured: ['small', 'medium'] }, areas: { 'area: UI': 2 } };
    const ranked = rankCards(cards, { measured });
    assert.deepEqual(ranked.map((c) => c.number), [1, 2, 3]);
    assert.match(ranked[0].why, /effort medium \(measured: 1\.2 small ones\)/);
    assert.match(ranked[2].why, /effort small \(UI cards run 2 times their label\)/);
    assert.equal(scoreCard(card(4, ['value: high']), undefined, measured).score, scoreCard(card(4, ['value: high'])).score, 'a card with no effort label is counted as before');
  });
  it('a card of an area that runs bigger than its label goes a size up when its effort is set, and is not counted bigger twice', () => {
    const up = sizeForArea('small', ['ui', 'area: UI'], { 'area: UI': 1.7 });
    assert.deepEqual(up, { effort: 'medium', from: 'small', area: 'area: UI', factor: 1.7 });
    assert.deepEqual(sizeForArea('Medium', ['area: Trips'], { 'area: Trips': 0.6 })?.effort, 'small', 'one that runs smaller goes a size down');
    assert.deepEqual([sizeForArea('large', ['area: UI'], { 'area: UI': 2 }), sizeForArea('small', ['area: Maps'], { 'area: UI': 2 }), sizeForArea(undefined, ['area: UI'], { 'area: UI': 2 })], [null, null, null], 'large stays large; another area or no effort: as given');
    const names = ['effort: small', 'Effort: Medium'];
    assert.deepEqual(sizedEffort('effort: small', ['area: UI'], { 'area: UI': 1.7 }, names), { label: 'Effort: Medium', sized: up, say: '; effort medium, not small: UI cards here run about 1.7 times their label (npm run shipped)' });
    assert.deepEqual(sizedEffort('effort: medium', ['area: UI'], { 'area: UI': 1.7 }, names), { label: 'effort: medium', sized: null, say: '' }, 'the board has no large label: as given');
    assert.equal(sizedEffort('effort: small', ['area: UI'], undefined, names).label, 'effort: small', 'nothing measured yet: as given');
    const body = withSized('**What it would do.** a map.\n', up);
    assert.equal(body, '**What it would do.** a map.\n\nSized up for its area: UI cards here run about 1.7 times their label (was small).');
    assert.equal(sizedFrom(body), 'small');
    assert.equal(withSized(body, null), '**What it would do.** a map.', 'rated again with no sizing: the line goes');
    assert.equal(withSized(body, { ...up, factor: 1.5 }).match(/Sized up/g)?.length, 1, 'rated again: one line, replaced');
    // the ranking counts the area once: the label already carries it
    const measured = { cost: { small: 1, medium: 2, large: 4, measured: ['small', 'medium'] }, areas: { 'area: UI': 2 } };
    const sized = { number: 5, title: 'a map', state: 'open', labels: ['value: high', 'effort: medium', 'area: UI'], column: 'Backlog', body };
    assert.equal(scoreCard(sized, undefined, measured).score, scoreCard(sized, undefined, { ...measured, areas: {} }).score);
    assert.match(scoreCard(sized, undefined, measured).why, /effort medium \(.*sized for its area\)/);
  });
  it('a card sized for its area is measured against its size before, so the area keeps its number', () => {
    const ui = (from?: string) => many('medium', [250, 250, 250, 250], { areas: ['area: UI'], ...(from ? { sizedFrom: from } : {}) });
    assert.deepEqual(calibrate([...records, ...ui('small')]).areas, { 'area: UI': 2.5 });
    assert.deepEqual(calibrate([...records, ...ui()]).areas, {}, 'measured against medium they look the right size');
    assert.equal(shipRecord({ topic: 'x', labels: ['effort: medium'], sizedFrom: 'small' }).sizedFrom, 'small');
    assert.equal(shipRecord({ topic: 'x', labels: ['effort: medium'], sizedFrom: 'medium' }).sizedFrom, undefined);
  });
  it('a file that got in the way of two cards is named, and is one of the things the code says to work on', () => {
    const hard = hardFiles([rec('a', 'small', 10, { cards: [12], hard: [{ file: 'src/plan.ts', why: 'two jobs in one function' }] }), rec('b', 'small', 10, { hard: [{ file: 'src/plan.ts', why: 'no seam for the week' }, { file: 'src/once.ts', why: 'x' }] })]);
    assert.deepEqual(hard, [{ file: 'src/plan.ts', cards: ['#12', 'b'], whys: ['two jobs in one function', 'no seam for the week'] }]);
    const spot = hotspots({ hard })[0];
    assert.deepEqual([spot.kind, spot.files], ['in-the-way', ['src/plan.ts']]);
    assert.match(spot.what, /^src\/plan\.ts got in the way of 2 shipped cards \(#12, b\): no seam for the week$/);
  });
  it('the files an area\'s cards usually change: in half of its last cards and at least two, docs left out', () => {
    const ui = (files: string[]) => rec('u', 'small', 10, { areas: ['area: UI'], files });
    const list = areaFiles([ui(['src/web/page.ts', 'README.md']), ui(['src/web/page.ts', 'src/web/once.ts', 'README.md']), ui(['src/web/other.ts']), rec('p', 'small', 10, { areas: ['area: Plans'], files: ['src/web/page.ts'] })], 'area: UI');
    assert.deepEqual(list, [{ file: 'src/web/page.ts', of: 2, total: 3 }]);
  });
  it('a kind of finding the review keeps making is said, with where to catch it', () => {
    const reviewed = [{ 'two-ways': 1 }, { 'two-ways': 2, tests: 1 }, {}, { 'two-ways': 1 }].map((review, i) => rec(`r${i}`, 'small', 10, { review }));
    assert.deepEqual(reviewPatterns(reviewed).map((p) => [p.kind, p.cards, p.of]), [['two-ways', 3, 4]]);
    assert.deepEqual(reviewPatterns(reviewed.slice(0, 2)), [], 'two cards are no pattern');
  });
  it('says it all in plain lines, and says so when nothing is on record', () => {
    assert.match(tookLines([])[0], /no record yet/);
    const lines = tookLines([...records, rec('huge', 'small', 400, { cards: [41], rounds: 4, at: '2026-11-19T10:00:00.000Z' })], { since: new Date('2026-11-15') });
    assert.match(lines[0], /13 shipped features on record, 1 since 2026-11-15/);
    assert.ok(lines.some((l) => /small \(6\): typically 105 lines changed in 1 file, 4 rounds with you/.test(l)), lines.join('\n'));
    assert.ok(lines.some((l) => /measured: a medium card is 3 small ones and a large one 4/.test(l)), lines.join('\n'));
    assert.ok(lines.some((l) => /bigger than they looked: #41 \(small: 400 lines, 4 rounds\)/.test(l)), lines.join('\n'));
  });
});

describe('the areas whose cards ship small', () => {
  it('names an area whose last cards ship at most a small card\'s usual size, once small has five records', () => {
    const base = many('small', [100, 100, 100, 100, 100]);
    const ui = many('medium', [60, 80, 90, 70], { areas: ['area: UI'] });
    const trips = many('medium', [300, 320, 280, 310], { areas: ['area: Trips'] });
    assert.deepEqual(smallAreas([...base, ...ui, ...trips]), { 'area: UI': 75 });
    assert.deepEqual(smallAreas([...ui, ...trips]), {}, 'no small records: nothing to compare with');
  });
});

describe('what a card cost under each kit version', async () => {
  const { kitLine } = await import('../../payload/workflow/tools/lib/shipped.mjs');
  it('keeps the kit version on the record', () => {
    assert.equal(shipRecord({ topic: 'a', kit: '4.7.0' }).kit, '4.7.0');
    assert.equal(shipRecord({ topic: 'a' }).kit, null);
  });
  it('keeps how long its gate:ship took, when it is known', () => {
    const gate = { seconds: 252, tests: 240, files: 547, whole: true };
    assert.deepEqual(shipRecord({ topic: 'a', gate }).gate, gate);
    assert.equal('gate' in shipRecord({ topic: 'a' }), false);
  });
  it('says nothing until two kit versions have three cards of one size with a token count, then one line', () => {
    const on = (kit: string, tokens: number[], measure: string | null = 'chats') => tokens.map((t, i) => rec(`${kit}-${i}`, 'small', 40, { kit, tokens: t, measure }));
    assert.equal(kitLine([...on('4.6.0', [300_000, 310_000, 320_000]), ...on('4.7.0', [200_000, 210_000])]), null);
    assert.equal(kitLine([...on('4.6.0', [300_000, 310_000, 320_000], null), ...on('4.7.0', [200_000, 210_000, 260_000])]), null, 'tokens counted the older way are not compared');
    assert.equal(kitLine([...on('4.6.0', [300_000, 310_000, 320_000]), ...on('4.6.1', [100_000]), ...on('4.7.0', [200_000, 210_000, 260_000])]),
      "  what a small card's session used, by kit version: kit 4.6: 305 k tokens (4 cards); kit 4.7: 210 k tokens (3 cards)");
  });
});

describe('what the chats say about one feature', () => {
  const at = (m: number) => new Date(Date.UTC(2026, 10, 20, 10, m)).toISOString();
  const said = (m: number, text: string) => ({ type: 'user', timestamp: at(m), sessionId: 's1', message: { content: text } });
  const answer = (m: number, id: string, calls: Record<string, unknown>[] = [], sessionId = 's1') => ({ type: 'assistant', timestamp: at(m), sessionId,
    message: { id, usage: { input_tokens: 100, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, content: calls.map((input, i) => ({ type: 'tool_use', name: (input.name as string) ?? 'Bash', id: `${id}-${i}`, input })) } });
  const opts = { topic: 'wind', folder: 'app-wind', others: ['app-wind-rules', 'app-sky'], cards: [12], since: new Date(at(0)), until: new Date(at(59)) };
  it('counts a chat in the main folder from the command that names its cards, and stops where it names another session folder', () => {
    const chat = [said(1, '<command-name>/work</command-name>\n<command-args>12</command-args>'), answer(2, 'a'), answer(3, 'b', [{ command: 'node workflow/scripts/session.mjs wind --card 12' }]),
      answer(4, 'c', [{ command: "cd 'C:/x/app-wind-rules' && npm run gate" }]), answer(5, 'd')];
    assert.equal(chatWork([{ lines: chat }], opts).tokens, 220);
    const parts = [answer(2, 'a'), { ...answer(3, 'b'), message: { id: 'b', usage: { input_tokens: 5, output_tokens: 50, cache_creation_input_tokens: 300, cache_read_input_tokens: 4000 }, content: [] } }];
    const w = chatWork([{ lines: [chat[0], ...parts] }], opts);
    assert.deepEqual([w.tokens, w.tokenParts, w.turns], [4465, { cached: 4000, fresh: 105, written: 300, output: 60 }, 2], 'the total keeps its parts, and each answer is a turn');
    const word = [answer(1, 'a', [{ command: 'node workflow/scripts/session.mjs --finish app-sky --subject "wind again"' }]), answer(2, 'b', [{ command: 'node workflow/scripts/session.mjs --serve sky\ngit log --grep wind' }])];
    assert.equal(chatWork([{ lines: word }], { ...opts, cards: [] }).tokens, null, 'the topic as a word after the command is not the topic');
    const elsewhere = [said(1, 'hello'), answer(2, 'a'), answer(3, 'b', [{ command: 'npm run gate' }])];
    const none = chatWork([{ lines: elsewhere }], opts);
    assert.deepEqual([none.tokens, none.rounds], [null, null]);
    assert.match(none.tokensWhy ?? '', /no chat since 2026-11-20 names its folder \(app-wind\)/);
  });
  it('counts a round for each message of the owner after the hand-over that led to a code change, until done; a subagent counts with its chat', () => {
    const chat = [answer(1, 'a', [{ command: 'node workflow/scripts/session.mjs wind --card 12' }]), answer(2, 'b', [{ command: 'node workflow/scripts/session.mjs --handover wind' }]),
      said(3, 'the arrow points the wrong way'), answer(4, 'c', [{ name: 'Edit', file_path: 'C:/x/app-wind/src/arrow.ts' }]),
      said(5, 'what should I try next?'), answer(6, 'd', [{ name: 'Edit', file_path: 'C:/x/app-wind/docs/guide.md' }]),
      said(7, 'and the colour is off'), answer(8, 'e', [{ name: 'Write', file_path: 'C:\\x\\app-wind\\src\\colour.ts' }]),
      said(9, 'done'), answer(10, 'f', [{ name: 'Edit', file_path: 'C:/x/app-wind/src/last.ts' }])];
    const review = [{ ...answer(11, 'r', [{ name: 'Agent', prompt: 'Follow .claude/skills/review/SKILL.md for wind' }]), isSidechain: true }];
    const w = chatWork([{ lines: review, side: true }, { lines: chat }], opts);
    assert.deepEqual([w.rounds, w.tokens, w.reviewed], [2, 770, true]);
    assert.deepEqual([w.turns, w.chatTurns], [7, 6], 'the chat that re-reads is the main one: the answers of a subagent are not its turns');
  });
  it('feedback in a later chat counts, with a screenshot too; a command that only reads, a file named like a folder and /ship do not', () => {
    const built = [answer(1, 'a', [{ command: 'node workflow/scripts/session.mjs wind --card 12' }]), answer(2, 'b', [{ command: 'node workflow/scripts/session.mjs --handover wind' }])];
    const later = [{ ...said(10, ''), message: { content: [{ type: 'image', source: {} }, { type: 'text', text: 'the colour is off' }] } },
      answer(11, 'c', [{ command: "cd 'C:/x/app-wind' && node -e \"[1].map(a => a)\" > /dev/null" }]), answer(12, 'd', [{ name: 'Read', file_path: 'C:/x/app/public/app-sky-logo.svg' }]),
      answer(13, 'e', [{ name: 'Edit', file_path: 'C:/x/app-wind/src/colour.ts' }]),
      said(14, '<command-message>ship</command-message>\n<command-name>/ship</command-name>\n<command-args>wind</command-args>'), answer(15, 'f', [{ name: 'Edit', file_path: 'C:/x/app-wind/src/lint.ts' }])];
    const w = chatWork([{ lines: later.map((l) => ({ ...l, sessionId: 's2' })) }, { lines: built }], { ...opts, others: ['app-sky'] });
    assert.equal(w.rounds, 1);
    assert.equal(w.chatTurns, (w.turns ?? 0) - 2, 'a fix in a fresh chat counts that chat, not the long one before it');
  });
  it("a chat's length is all it re-reads: other cards in it count, what came before its compaction does not", () => {
    const other = [said(1, '<command-name>/work</command-name>\n<command-args>99</command-args>'), answer(2, 'x1'), answer(3, 'x2'), answer(4, 'x3')];
    const ours = [said(5, '<command-name>/work</command-name>\n<command-args>12</command-args>'), answer(6, 'a'), answer(7, 'b')];
    const w = chatWork([{ lines: [...other, ...ours] }], opts);
    assert.deepEqual([w.turns, w.chatTurns], [2, 5]);
    const compacted = [...other, { type: 'user', isCompactSummary: true, sessionId: 's1', timestamp: at(4), message: { content: 'This session is being continued from a previous conversation.' } }, ...ours];
    assert.equal(chatWork([{ lines: compacted }], opts).chatTurns, 2);
    const inline = [...ours, { ...answer(8, 'sub1'), isSidechain: true }, { ...answer(9, 'sub2'), isSidechain: true }];
    assert.equal(chatWork([{ lines: inline }], opts).chatTurns, 2, "a subagent's answers kept in the chat's own file are not its length");
  });
  it('a change the builder subagent makes counts, and so does an answer whose first line names nothing', () => {
    const main = [answer(1, 'a', [{ command: 'node workflow/scripts/session.mjs wind --card 12' }]), answer(2, 'b', [{ command: 'node workflow/scripts/session.mjs --handover wind' }]),
      said(3, 'the arrow is off'), answer(4, 'c', [{ name: 'SendMessage', message: 'the arrow is off' }])];
    const builder = [{ ...answer(5, 'd', [{ name: 'Edit', file_path: 'C:/x/app-wind/src/arrow.ts' }]), isSidechain: true }];
    assert.equal(chatWork([{ lines: builder, side: true }, { lines: main }], opts).rounds, 1);
    const fresh = [said(10, 'the colour is off'), answer(11, 'e'), answer(11, 'e', [{ name: 'Edit', file_path: 'C:/x/app-wind/src/colour.ts' }])].map((l) => ({ ...l, sessionId: 's3' }));
    assert.equal(chatWork([{ lines: main.slice(0, 2) }, { lines: fresh }], opts).rounds, 1);
  });
  it('another card opened in the same chat ends it, its builder does not count, and feedback that starts with "finish" is no done', () => {
    const sky = { ...opts, others: ['app-sky'], prefix: 'app' };
    const chat = [said(1, '<command-name>/work</command-name>\n<command-args>12</command-args>'), answer(2, 'a', [{ command: 'node workflow/scripts/session.mjs --handover wind' }]),
      said(3, 'finish the empty state too'), answer(4, 'b', [{ name: 'Edit', file_path: 'C:/x/app-wind/src/empty.ts' }]),
      said(5, '<command-name>/work</command-name>\n<command-args>15</command-args>'), answer(6, 'c'), answer(7, 'd', [{ command: 'node workflow/scripts/session.mjs sky --card 15' }])];
    const skyBuilder = [{ type: 'user', timestamp: at(8), sessionId: 's1', isSidechain: true, message: { content: 'Build the spec in C:/x/app-sky' } }, { ...answer(9, 'e'), isSidechain: true }];
    const w = chatWork([{ lines: skyBuilder, side: true }, { lines: chat }], sky);
    assert.deepEqual([w.tokens, w.rounds], [220, 1]);
    const near = [said(1, '<command-name>/ship</command-name>\n<command-args>wind-rules</command-args>'), answer(2, 'a')];
    assert.equal(chatWork([{ lines: near }], opts).tokens, null, 'a topic that starts with this one is another');
    const bare = [said(1, '<command-name>/work</command-name>\n<command-args>12</command-args>'), answer(2, 'a'), said(3, '<command-name>/ship</command-name>\n<command-args></command-args>'), answer(4, 'b')];
    assert.equal(chatWork([{ lines: bare }], opts).tokens, 220, 'a bare /ship stays on it');
  });
});

describe('this part keeps coming back', () => {
  const day = (d: number) => new Date(Date.UTC(2026, 10, d, 12)).toISOString();
  const ship = (topic: string, d: number, type: string, files: string[], more: Record<string, unknown> = {}) => rec(topic, 'small', 10, { at: day(d), type, files, ...more });
  it('flags a file repaired twice right after a feature changed it, never a test or a doc, and counts what came back', () => {
    const records = [ship('f1', 1, 'feature', ['src/foot.ts', 'tests/foot.test.ts']), ship('b1', 3, 'bug', ['src/foot.ts', 'tests/foot.test.ts', 'README.md'], { areas: ['area: Trips'] }),
      ship('f2', 10, 'ui', ['src/foot.ts']), ship('b2', 12, 'bug', ['src/foot.ts'], { areas: ['area: Trips'] }), ship('b3', 25, 'bug', ['src/foot.ts'])];
    const back = comingBack(records);
    assert.deepEqual(back.files.map((f) => [f.file, f.back, f.ships, f.lastAt]), [['src/foot.ts', 2, 5, day(12)]], 'b3 came 13 days after the last feature: not counted');
    assert.deepEqual(back.cameBack, { n: 2, of: 5, parts: [{ part: 'Trips', n: 2 }] });
    assert.ok(tookLines(records).some((l) => /came back: 2 of the last 5 ships repaired files a feature changed in the 7 days before \(Trips 2\)/.test(l)));
  });
  it('flags a file changed in 8 of the last 50 ships, and an area where 2 of its last 5 ships touched twice the usual files', () => {
    const base = Array.from({ length: 8 }, (_, i) => ship(`s${i}`, i + 1, 'feature', ['src/plan.ts', `src/own${i}.ts`], { areas: ['area: UI'] }));
    const wide = [ship('w1', 20, 'feature', ['src/plan.ts', ...'bcdefg'.split('').map((x) => `src/${x}.ts`)], { areas: ['area: Places'] }), ship('w2', 21, 'feature', ['x', 'y', 'z', 'q', 'r'].map((x) => `src/${x}.ts`), { areas: ['area: Places'] })];
    const back = comingBack([...base, ...wide]);
    assert.deepEqual(back.files.map((f) => f.file), ['src/plan.ts']);
    assert.deepEqual(back.scatter.map((s) => [s.area, s.wide, s.of, s.lastAt]), [['area: Places', 2, 2, day(21)]]);
    const refactors = wide.map((r) => ({ ...r, areas: ['area: Code health'] }));
    assert.deepEqual(comingBack([...base, ...refactors]).scatter, [], 'code health cards touch many files by design');
    const unlabelled = [...base, ...wide].map((r) => ({ ...r, effort: null }));
    assert.deepEqual(comingBack(unlabelled).scatter.map((s) => s.area), ['area: Places'], 'cards with no effort label are measured against the unlabelled ones');
  });
  it('names the ships the owner sent back twice or more (a third round), the last first, by area, else source file, else none', () => {
    const records = [ship('r0', 1, 'workflow', ['src/route.ts'], { areas: ['area: Code health'], rounds: 3 }), ship('r1', 1, 'ui', ['src/map.ts'], { areas: ['area: Map'], rounds: 3 }), ship('r2', 2, 'feature', ['.github/ci.yml', 'README.md', 'package-lock.json', 'src/feel.ts'], { rounds: 4 }),
      ship('r3', 3, 'feature', ['docs/a.md'], { rounds: 5 }), ship('r4', 4, 'bug', ['src/x.ts'], { rounds: 1 }), ship('r5', 5, 'bug', ['src/y.ts'])];
    assert.deepEqual(comingBack(records).rounds.map((r) => [r.part, r.rounds, r.at]), [['src/feel.ts', 4, day(2)], ['Map', 3, day(1)]], 'one send-back is not a third round; a docs-only or code health ship names no part');
  });
});

describe('the five numbers, two weeks against the two before', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const at = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const rec = (d: number, o: Record<string, unknown>) => ({ at: at(d), topic: `t${d}`, cards: [], files: ['src/a.ts'], lines: 10, effort: 'small', areas: [], rounds: 1, ...o });
  it('says each number now and before, and marks the ones that moved by a fifth', () => {
    const records = [rec(20, { type: 'feature', rounds: 1 }), rec(18, { type: 'feature', rounds: 1 }), rec(5, { type: 'feature', rounds: 3 }), rec(4, { type: 'bug', rounds: 1, files: ['src/a.ts'] })];
    const cards = [{ createdAt: at(2), closedAt: null }, { createdAt: at(3), closedAt: at(1) }, { createdAt: at(16), closedAt: at(15) }];
    const out = trendLines(records, { now, cards });
    assert.match(out[0], /^The last 14 days against the 14 before \(2 ships, was 2\)/);
    assert.ok(out.includes('  rounds with you per card: 2 (was 1) (moved)'));
    assert.ok(out.includes('  ships that are bugs: 50% (was 0%) (moved)'), 'from nothing to something moved');
    assert.ok(out.includes('  cards opened for each one closed: 2 (was 1) [2 opened, 1 closed] (moved)'), 'the mark ends the line');
    assert.ok(out.includes('  came back (repairs on files a feature changed in the 7 days before): 1 (was 0) (moved)'));
  });
  it('counts the ships that move or reshape code: a refactor card, and a workflow card in the code health area from before', () => {
    const records = [rec(20, { type: 'feature' }), rec(5, { type: 'refactor' }), rec(4, { type: 'workflow', areas: ['area: Code health'] }),
      rec(3, { type: 'workflow' }), rec(2, { type: 'feature' })];
    assert.ok(trendLines(records, { now }).includes('  ships that move or reshape code: 50% (was 0%) (moved)'));
  });
  it('leads with what a card cost: new tokens where every record has its parts, and the cache\'s share of the input', () => {
    const parts = (cached: number, fresh: number) => ({ measure: 'chats', tokens: cached + fresh, tokenParts: { cached, fresh, written: 0, output: 0 } });
    const out = trendLines([rec(20, parts(900_000, 100_000)), rec(3, parts(600_000, 200_000))], { now });
    assert.equal(out[1], '  tokens new per small card: 200 k (was 100 k) (moved)', 'the cost comes first');
    assert.ok(out.includes('  input read from the cache: 75% (was 90%)'));
    const old = trendLines([rec(20, { measure: 'chats', tokens: 1_000_000 }), rec(3, parts(600_000, 200_000))], { now });
    assert.equal(old[1], '  tokens in all per small card: 800 k (was 1000 k) (moved)', 'a record from before the parts: both spans count all');
  });
  it('says nothing with no ships in four weeks', () => {
    assert.deepEqual(trendLines([rec(60, { type: 'bug' })], { now }), []);
  });
});

describe('the third round', () => {
  it('prompts a private comparison after the second send-back (the hand-over keeps it to once)', () => {
    const line = thirdRoundLine(2) ?? '';
    assert.match(line, /same failure.*reproduce and trace/);
    assert.match(line, /Unrelated requests need no design review/);
    assert.doesNotMatch(line, /\?|offer.*spike/i);
    assert.equal(thirdRoundLine(1), null);
    assert.match(thirdRoundLine(3) ?? '', /^third round/, 'a hand-over run only after the third send-back still says it');
    assert.equal(thirdRoundLine(null), null);
  });
  it('tells a long chat to fix a send-back in a fresh one, from the session command; a short chat goes on here', () => {
    const line = freshChatLine('maps', LONG_TURNS) ?? '';
    assert.match(line, /^long chat: \d+ answers/);
    assert.match(line, /session\.mjs --chat "Feedback round on maps, .*step 6/, 'the prompt names the topic and the round');
    assert.equal(freshChatLine('maps', LONG_TURNS - 1), null);
    assert.equal(freshChatLine('maps', null), null, 'chats that cannot be read say nothing');
  });
});
