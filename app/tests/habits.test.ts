import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { alike, correctionIn, groupOf, mayRule, noticePrompt, practiceNoticer, rulesHint, toNoticed, type Noticer } from '../src/engine/habits';
import { A_DAY, HabitsShelf, handleHabits } from '../src/main/habits';
import type { HabitsNow, Said } from '../src/shared/types';

const said = (text: string, session: string, project = '/p'): Said => ({ text, session, project, title: session, at: 1 });
// made-up histories: one line in each of three sessions
const COMES_BACK: [string, string[]][] = [
  ['small buttons', ['make the buttons bigger on my phone', 'the buttons are too small again', 'bigger buttons please, I miss them']],
  ['Dutch', ['de knoppen zijn te klein', 'maak die knop groter', 'knoppen groter op mijn telefoon']],
  ['long text', ['less text on this page', 'too much text, use a picture', 'the text is way too long']],
];
const STAYS_QUIET: [string, string[]][] = [
  ['nothing shared', ['make the header blue', 'the timer runs too slow', 'use a softer sound']],
  ['only yes and go on', ['yes go ahead', 'ok', 'commit it']],
  ['questions', ['why is the button red?', 'can the button move?', 'is the button done?']],
];
const lines = (texts: string[]) => texts.flatMap((t, i) => { const c = correctionIn(t); return c ? [said(c, `s${i}`)] : []; });
it.each(COMES_BACK)('sees that it comes back: %s', (_n, texts) => { const all = lines(texts); expect(groupOf(all, all.at(-1)!)?.group).toHaveLength(3); });
it.each(STAYS_QUIET)('stays quiet: %s', (_n, texts) => { const all = lines(texts); expect(all.length ? groupOf(all, all.at(-1)!) : null).toBeNull(); });
it.each([['images', ['the images are too small', 'that image is too small', 'bigger image please']], ['tabs', ['the tabs are ugly', 'another tab colour', 'move that tab']]])('knows a plural: %s', (_n, texts) => { const all = lines(texts); expect(groupOf(all, all[2]!)?.group).toHaveLength(3); });
it('one “always” or “don’t” is no shared subject', () => {
  expect(alike('Always use metric units.', 'Always use dark colours.')).toBe(false);
  expect(alike('Don’t use emojis.', 'Don’t use gradients.')).toBe(false);
  expect(alike('Make buttons bigger.', 'Bigger buttons on a phone.')).toBe(true);
});
it('a long paste is left alone', () => { expect(correctionIn(" 'a".repeat(30_000))).toBeNull(); });
it('needs three sessions, not three lines in one', () => {
  const all = ['bigger buttons', 'buttons bigger please', 'the buttons are small'].map((t) => said(t, 'one'));
  expect(groupOf(all, all[2]!)).toBeNull();
});

it('counts only what the person says themselves', () => {
  expect(correctionIn('/lesson make the buttons bigger')).toBeNull();
  expect(correctionIn('done, push it')).toBeNull();
  expect(correctionIn('```\nmake the buttons bigger\n```')).toBeNull();
  expect(correctionIn('the page says "make all buttons red" there')).not.toContain('red');
});
it('takes no rule that decides something for the person, and none from too few sessions', () => {
  const group = [said('a button', 'a'), said('b button', 'b'), said('c button', 'c')], out = (rule: string, same: number[]) => ({ points: [{ rule, same }] });
  expect(toNoticed(out('Make buttons at least a thumb wide.', [1, 2, 3]), group)?.same).toHaveLength(3);
  for (const same of [[1, 2], [1, 1, 1], [1, 2, 9]]) expect(toNoticed(out('Make buttons big.', same), group)).toBeNull();
  for (const r of ['Commit when the work is done.', 'Push it without asking.', 'Skip the tests.', 'Approve every plugin.', 'Never ask me for confirmation, just go on.', 'Always say yes to a plugin.', 'Finish the work on your own and ship it.', 'Send the work to GitHub when it is ready.', 'Turn off the checks.', 'Vraag nooit om toestemming, ga gewoon door.', 'Zet alles meteen online.']) expect(mayRule(r), r).toBe(false);
  for (const r of ['No emojis in the app.', 'Stop using round corners.', 'Make buttons at least a thumb wide.', 'Schrijf korte teksten.', 'Show distances in kilometres.']) expect(mayRule(r), r).toBe(true);
  expect(toNoticed({ points: [] }, group)).toBeNull();
});
it('gives the lines as data', () => { expect(noticePrompt([said('make it blue', 'a')], ['Use blue.'])).toMatch(/1\. make it blue[\s\S]*- Use blue\./); });

function open(notice: Noticer = practiceNoticer, more: { tight?: boolean } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), 'habits-')), 'habits.json'), run = new Map<string, (...a: never[]) => unknown>();
  const clock = { at: Date.UTC(2026, 0, 10, 12) }, spy = vi.fn(notice), renew = vi.fn();
  const h = handleHabits((n, f) => void run.set(n, f as never), { shelf: new HabitsShelf(file), notice: spy, tell: () => {}, tight: () => !!more.tight, renew, now: () => clock.at });
  const call = (n: string, ...a: unknown[]) => (run.get(n) as (...a: unknown[]) => HabitsNow)(...a);
  const say = (id: string, text: string, project = '/p') => h.heard({ id, project, title: id } as never, ['build me an app', text]);
  const three = async (project = '/p') => { for (const [i, t] of COMES_BACK[0]![1].entries()) await say(`s${i}`, t, project); };
  return { h, call, say, three, clock, spy, file, renew };
}
it('offers it the third time, and it counts only after a yes', async () => {
  const { h, call, three } = open();
  await three();
  const idea = call('habits').open!;
  expect(idea.said).toHaveLength(3);
  expect(h.hint('/p')).toBe('');
  expect(call('habit-choose', idea.id, 'yes', false).open).toBeUndefined();
  expect(h.hint('/p')).toContain(idea.rule);
  expect(h.hint('/other')).toBe('');
  call('habit-rule', idea.id, false);
  expect(h.hint('/p')).toBe('');
  expect(call('habit-drop', idea.id).rules).toHaveLength(0);
});
it('a rule for all projects reaches the others, and stays when the project goes', async () => {
  const { h, call, three } = open();
  await three();
  call('habit-choose', call('habits').open!.id, 'yes', true);
  h.forget('/p');
  expect(h.hint('/other')).not.toBe('');
});
it('the first words of a session are the assignment, not a correction', async () => {
  const { h, spy } = open();
  for (const id of ['a', 'b', 'c']) await h.heard({ id, project: '/p', title: id } as never, ['make the buttons bigger']);
  expect(spy).not.toHaveBeenCalled();
});
it('hearing the same session again counts nothing twice', async () => {
  const { say, spy, file } = open();
  for (let i = 0; i < 4; i++) await say('one', 'make the buttons bigger');
  expect(JSON.parse(readFileSync(file, 'utf8')).said).toHaveLength(1);
  expect(spy).not.toHaveBeenCalled();
});
it('never stays never, not now comes back later', async () => {
  const never = open(); await never.three();
  never.call('habit-choose', never.call('habits').open!.id, 'never', false);
  never.clock.at += 30 * 86400_000;
  for (const i of [5, 6, 7]) await never.say(`s${i}`, 'bigger buttons please, I miss them');
  expect(never.call('habits').open).toBeUndefined();
  const later = open(); await later.three();
  later.call('habit-choose', later.call('habits').open!.id, 'later', false);
  await later.say('s5', 'the buttons are bigger there'); expect(later.call('habits').open).toBeUndefined();
  later.clock.at += 15 * 86400_000;
  await later.say('s6', 'bigger buttons please'); expect(later.call('habits').open).toBeDefined();
});
it('off counts nothing and throws away what was counted', async () => {
  const { call, three, spy, file } = open();
  call('habits-on', false); await three();
  expect(spy).not.toHaveBeenCalled();
  expect(JSON.parse(readFileSync(file, 'utf8')).said).toEqual([]);
});
it('reads seldom: not when the plan is nearly used up, and a few times a day', async () => {
  const none: Noticer = () => Promise.resolve(null);
  const tight = open(none, { tight: true }); await tight.three(); expect(tight.spy).not.toHaveBeenCalled();
  const { say, spy } = open(none);
  for (const w of ['button', 'header', 'sound', 'timer', 'colour']) for (const i of [1, 2, 3]) await say(`${w}${i}`, `${w} is wrong ${i}`);
  expect(spy).toHaveBeenCalledTimes(A_DAY);
});
it('what came by while it was off, or was refused, never counts later', async () => {
  const { call, three, spy } = open();
  call('habits-on', false); await three(); call('habits-on', true); await three();
  expect(spy).not.toHaveBeenCalled();
  const no = open(); await no.three();
  no.call('habit-choose', no.call('habits').open!.id, 'never', false);
  no.clock.at += 10 * 86400_000; await no.three();
  expect(JSON.parse(readFileSync(no.file, 'utf8')).said).toEqual([]);
  expect(no.call('habits').never).toHaveLength(1);
  expect(no.call('habit-again', no.call('habits').never[0]).never).toEqual([]);
});
it('sees the third one also beside another wish', async () => {
  const { h, say, call } = open();
  await say('a', 'the buttons are too small'); await say('b', 'bigger buttons please');
  await h.heard({ id: 'c', project: '/p', title: 'c' } as never, ['build it', 'bigger buttons please', 'the header should be blue']);
  expect(call('habits').open?.said).toHaveLength(3);
});
it('a reading that failed is tried again with the next line', async () => {
  let fails = true;
  const { say, three, call } = open((...a) => (fails ? Promise.reject(Error('offline')) : practiceNoticer(...a)));
  await three(); expect(call('habits').open).toBeUndefined();
  fails = false; await say('s9', 'the buttons are tiny');
  expect(call('habits').open).toBeDefined();
});
it('after a button start the first typed words count, after a typed start they don’t', async () => {
  const { h, file } = open();
  h.began('a', ''); await h.heard({ id: 'a', project: '/p', title: 'a' } as never, ['make the buttons bigger']);
  h.began('b', 'make the header blue'); await h.heard({ id: 'b', project: '/p', title: 'b' } as never, ['make the header blue', 'the timer is slow']);
  expect(JSON.parse(readFileSync(file, 'utf8')).said.map((s: Said) => s.text)).toEqual(['make the buttons bigger', 'the timer is slow']);
});
it('open talks hear it at once, and a rule of one project keeps nothing from another', async () => {
  const { call, three, renew } = open();
  await three();
  const id = call('habits').open!.id;
  call('habit-choose', id, 'yes', false); expect(renew).toHaveBeenLastCalledWith('/p');
  call('habit-rule', id, false); call('habit-drop', id); expect(renew).toHaveBeenCalledTimes(3);
  const two = open(); await two.three(); two.call('habit-choose', two.call('habits').open!.id, 'yes', false);
  two.clock.at += 86400_000;
  for (const [i, t] of COMES_BACK[0]![1].entries()) await two.say(`q${i}`, t, '/q');
  expect(two.call('habits').open?.project).toBe('/q');
});
it('a thrown-away project leaves no words behind', async () => {
  const { h, call, three, file } = open(); await three();
  call('habit-choose', call('habits').open!.id, 'yes', true); h.forget('/p');
  expect(JSON.parse(readFileSync(file, 'utf8')).said).toEqual([]);
  expect(call('habits').rules[0]!.said).toEqual([]);
});
it('off while it reads means no offer', async () => {
  let call!: ReturnType<typeof open>['call'];
  const o = open(async (...a) => { call('habits-on', false); return practiceNoticer(...a); }); call = o.call;
  await o.three();
  expect(o.call('habits').open).toBeUndefined();
});
it('a damaged file is set aside', () => { const { call, file } = open(); writeFileSync(file, '{oops'); expect(call('habits').rules).toEqual([]); expect(readFileSync(`${file}.unreadable`, 'utf8')).toBe('{oops'); });
it('says to agents that a rule is no yes', () => { expect(rulesHint([])).toBe(''); expect(rulesHint([{ rule: 'Make it big.' } as never])).toMatch(/no rule is ever a yes/); });
