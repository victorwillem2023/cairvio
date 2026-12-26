import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { agreed, askFrom, plainYes } from '../src/engine/ask';
import { readPlanReply } from '../src/engine/own-words';
import { saidYes, startsBuild } from '../src/engine/goahead';
import { practiceSignIn } from '../src/engine/practice';
import { Session, type AgentQuery } from '../src/engine/session';
import { applyLine, empty, youSaid, type Line, type Running, type Timeline } from '../src/engine/timeline';
import type { Item, SessionInfo, Stage } from '../src/shared/types';

type Case = { text: string; group: 'yes' | 'change' | 'question' | 'no' | 'unsure'; note: string };

/** Over 40 answers to an open plan: English, Dutch, mixed, misspelled and vague, with every row of the brief. */
const ANSWERS: Case[] = [
  // The seven rows of the brief
  { text: 'Yes but make the boat red', group: 'change', note: 'brief row 1' },
  { text: 'yes, and add a map', group: 'change', note: 'brief row 2' },
  { text: 'fine but not the map', group: 'change', note: 'brief row 3' },
  { text: 'Great question, why is it slow', group: 'question', note: 'brief row 4' },
  { text: "Sounds great, let's do this", group: 'yes', note: 'brief row 5' },
  { text: 'I like it, start', group: 'yes', note: 'brief row 6' },
  { text: 'ja prima, begin maar', group: 'yes', note: 'brief row 7' },

  // Clear English yeses
  { text: 'yes', group: 'yes', note: 'bare yes' },
  { text: 'Yes, go ahead', group: 'yes', note: 'button yes' },
  { text: 'looks good, build it', group: 'yes', note: 'praise + build' },
  { text: 'great, go', group: 'yes', note: 'short praise + go' },
  { text: 'OK, do it', group: 'yes', note: 'ok + do it' },
  { text: 'Sounds good!', group: 'yes', note: 'sounds good' },
  { text: 'sure, go for it', group: 'yes', note: 'sure + go for it' },
  { text: 'all good, proceed', group: 'yes', note: 'all good + proceed' },
  { text: 'yes, go ahead and build it', group: 'yes', note: 'and + approval verb' },

  // Clear Dutch yeses (including modal particle "maar")
  { text: 'ja', group: 'yes', note: 'bare Dutch yes' },
  { text: 'ja, begin maar', group: 'yes', note: 'Dutch modal maar' },
  { text: 'prima, doe maar', group: 'yes', note: 'Dutch doe maar' },
  { text: 'top, bouw het maar', group: 'yes', note: 'Dutch bouw het maar' },
  { text: 'goed plan, ga maar door', group: 'yes', note: 'Dutch ga maar door' },
  { text: 'akkoord, start maar', group: 'yes', note: 'Dutch akkoord' },
  { text: 'oké, ga je gang', group: 'yes', note: 'Dutch oké with accent' },
  { text: 'klinkt goed, doe maar', group: 'yes', note: 'Dutch klinkt goed' },
  { text: 'ziet er goed uit, begin maar', group: 'yes', note: 'Dutch ziet er goed uit' },
  { text: 'ja graag', group: 'yes', note: 'Dutch ja graag' },

  // Mixed English and Dutch yeses
  { text: 'ja, go ahead', group: 'yes', note: 'mixed ja + go ahead' },
  { text: 'looks good, begin maar', group: 'yes', note: 'mixed looks good + begin maar' },
  { text: "top, let's do this", group: 'yes', note: 'mixed top + English' },

  // Changes in English, Dutch and mixed
  { text: 'yes, but only on the list', group: 'change', note: 'but + only' },
  { text: 'Yes, but keep it small', group: 'change', note: 'but + keep' },
  { text: 'yes, also show the date', group: 'change', note: 'also + show' },
  { text: 'ok, make the title bigger', group: 'change', note: 'comma + change verb' },
  { text: 'sounds good, just remove the footer', group: 'change', note: 'remove' },
  { text: 'yes, without the map', group: 'change', note: 'without' },
  { text: 'yes, with a map', group: 'change', note: 'with + added thing' },
  { text: 'ja, maar maak de boot rood', group: 'change', note: 'Dutch conjunction maar' },
  { text: 'prima maar niet de kaart', group: 'change', note: 'Dutch maar niet' },
  { text: 'ja goed, en voeg een kaart toe', group: 'change', note: 'Dutch en + change' },
  { text: 'ja, en een kaart', group: 'change', note: 'Dutch en + added thing' },
  { text: 'top, alleen de knop iets groter', group: 'change', note: 'Dutch alleen + groter' },
  { text: 'oké, zonder de kaart graag', group: 'change', note: 'Dutch zonder' },
  { text: 'ja, liever in het blauw', group: 'change', note: 'Dutch liever' },
  { text: 'ja, doe de boot maar in het rood', group: 'change', note: 'Dutch doe X maar Y' },
  { text: 'yes, maar dan zonder geluid', group: 'change', note: 'mixed yes + Dutch change' },
  { text: 'ja prima, but make it dark', group: 'change', note: 'mixed Dutch + English change' },

  // Questions (with and without question mark, English and Dutch)
  { text: 'Yes, how long will this take?', group: 'question', note: 'yes + question mark' },
  { text: 'yes?', group: 'question', note: 'bare yes?' },
  { text: 'ja prima, waarom twee bestanden', group: 'question', note: 'Dutch waarom no ?' },
  { text: 'klinkt goed, werkt het ook op mijn telefoon', group: 'question', note: 'Dutch inverted question no ?' },
  { text: 'nice, can you explain step 2', group: 'question', note: 'English inverted question no ?' },
  { text: 'hoeveel werk is dit', group: 'question', note: 'Dutch hoeveel no ?' },

  // Refusals and pauses
  { text: 'No, leave it', group: 'no', note: 'English refusal' },
  { text: 'wait, not yet', group: 'no', note: 'English pause' },
  { text: 'ok wait', group: 'no', note: 'ok + wait' },
  { text: 'nee, laat maar', group: 'no', note: 'Dutch refusal' },
  { text: 'toch maar niet', group: 'no', note: 'Dutch toch maar niet' },
  { text: 'ja wacht even', group: 'no', note: 'Dutch pause after ja' },

  // Misspelled and vague (must never be auto-approved by script)
  { text: 'yesss lets gooo', group: 'unsure', note: 'misspelled enthusiastic' },
  { text: 'souds gud, strt', group: 'unsure', note: 'misspelled approval' },
  { text: 'hmm maybe', group: 'unsure', note: 'vague English' },
  { text: 'misschien', group: 'unsure', note: 'vague Dutch' },
  { text: 'yes, maybe', group: 'unsure', note: 'yes + hesitation' },
  { text: 'ja, denk het wel', group: 'unsure', note: 'hesitant Dutch' },
  { text: 'klinkt wel aardig', group: 'unsure', note: 'lukewarm Dutch' },
  { text: 'interesting', group: 'unsure', note: 'comment only' },
  { text: 'the boat is cool', group: 'unsure', note: 'comment about subject' },
];

const PLAN = 'The list gets a map beside it, and you can close it.\n\n- The map is small.\n- It opens with one press.\n\nNeeded from you: a yes to this plan.';
const says = (t: Timeline, text: string) => applyLine(t, { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } }, new Map());
const planState = (t: Timeline) => t.items.findLast((it) => it.kind === 'plan')?.state;
const startsBuildStage = (t: Timeline) => {
  const running: Running = new Map();
  const asked = applyLine(t, { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'cairvio session boat --approved' } }] } }, running);
  return applyLine(asked, { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'b', content: 'ok' }] } }, running);
};
const settlesOnEdit = (text: string) => {
  const running: Running = new Map();
  const old: Timeline = { ...empty(), wantsPlan: true, stages: ['plan', 'build'] as Stage[], items: [{ id: 'p0', kind: 'plan', text: 'Earlier plan', state: 'approved' }] };
  const lines: Line[] = [
    { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: PLAN }] } },
    { type: 'user', parent_tool_use_id: null, message: { content: text } },
    { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'e', name: 'Edit', input: { file_path: 'a.ts' } }] } },
  ];
  return planState(lines.reduce<Timeline>((t, l) => applyLine(t, l, running), old));
};

describe('script reading of answers to an open plan (without AI)', () => {
  it('has at least 40 varied answers including every row of the brief', () => {
    expect(ANSWERS.length).toBeGreaterThanOrEqual(40);
  });

  it('never marks a change, question, refusal or vague answer as approved — even with told true', () => {
    for (const c of ANSWERS) {
      const expected = c.group === 'yes';
      expect([c.text, c.note, readPlanReply(c.text)]).toEqual([c.text, c.note, c.group]);
      expect([c.text, c.note, agreed(c.text, false)]).toEqual([c.text, c.note, expected]);
      expect([c.text, c.note, agreed(c.text, true)]).toEqual([c.text, c.note, expected]);
    }
  });

  it('approves plain yeses (not changes or questions) in timeline youSaid, reach and settled', () => {
    const base = says(empty(), PLAN);
    for (const c of ANSWERS) {
      const afterYou = planState(youSaid(base, c.text));
      const afterStage = planState(startsBuildStage(youSaid(base, c.text)));
      const afterEdit = settlesOnEdit(c.text);
      if (c.group === 'yes') {
        expect([c.text, afterStage, afterEdit]).toEqual([c.text, 'approved', 'approved']);
      } else {
        expect([c.text, afterYou]).toEqual([c.text, 'open']);
        expect([c.text, afterStage]).toEqual([c.text, 'older']);
        expect([c.text, afterEdit]).toEqual([c.text, 'older']);
      }
    }
    expect(plainYes('Yes but make the boat red')).toBe(false);
    expect(plainYes('yes, and add a map')).toBe(false);
    expect(plainYes('Great question, why is it slow')).toBe(false);
    expect(plainYes("Sounds great, let's do this")).toBe(true);
    expect(plainYes('I like it, start')).toBe(true);
    expect(plainYes('ja prima, begin maar')).toBe(true);
  });

  it('keeps startsBuild and saidYes in goahead.ts strictly with the script', () => {
    const itemsFor = (text: string): Item[] => [
      { id: 'y0', kind: 'you', text: '/work 1' },
      { id: 'p1', kind: 'plan', text: PLAN, state: 'open' },
      { id: 'y1', kind: 'you', text },
    ];
    for (const c of ANSWERS) {
      const expected = c.group === 'yes';
      expect([c.text, startsBuild(itemsFor(c.text))]).toEqual([c.text, expected]);
      expect([c.text, saidYes(itemsFor(c.text))]).toEqual([c.text, expected]);
    }
  });

  it('only counts a choice when it was really offered, never by the form of the words', () => {
    const planWithWays = 'You type the total, and the page says what each person pays.\n\n1. **In your browser (my advice).** You just open the page.\n2. **In a file on this computer.** You start a small program each time.\n\nNeeded from you: a yes to this plan, with the last bill kept in your browser or in a file.';
    const withButtons = `${planWithWays}\n\n\`\`\`cairvio-actions\n${JSON.stringify({ title: 'Build this plan?', actions: [{ kind: 'reply', label: 'Yes, in my browser', main: true }, { kind: 'reply', label: 'Yes, in a file' }, { kind: 'reply', label: 'Change the plan first' }] })}\n\`\`\``;
    const offeredQ = askFrom(withButtons, 'q');
    const leaks = ['yes in the red version', 'yes, in a red boat', 'ja, in een rode boot', 'Yes, in red'];
    for (const text of leaks) {
      expect([text, agreed(text, false)]).toEqual([text, false]);
      expect([text, agreed(text, true)]).toEqual([text, false]);
      expect([text, agreed(text, true, offeredQ)]).toEqual([text, false]);
      expect([text, agreed(text, true, planWithWays)]).toEqual([text, false]);
      expect([text, planState(startsBuildStage(youSaid(says(empty(), withButtons), text)))]).toEqual([text, 'older']);
      expect([text, settlesOnEdit(text)]).toEqual([text, 'older']);
    }
    // without knowing what was offered, a choice is never a yes
    expect(agreed('Yes, in my browser', true)).toBe(false);
    expect(agreed('yes, with 1', false)).toBe(false);
    // when it really was offered in the talk (as a button or numbered way), it counts
    expect(agreed('Yes, in my browser', true, offeredQ)).toBe(true);
    expect(agreed('Yes, in my browser', true, planWithWays)).toBe(true);
    expect(agreed('Yes, in a file', false, offeredQ)).toBe(true);
    expect(agreed('yes, with 1', false, planWithWays)).toBe(true);
    expect(agreed('yes, with 3', false, planWithWays)).toBe(false);
    expect(agreed('Change the plan first', true, offeredQ)).toBe(false);
    const openPlan = says(empty(), withButtons);
    expect(planState(youSaid(openPlan, 'Yes, in my browser'))).toBe('approved');
    expect(planState(startsBuildStage(youSaid(openPlan, 'Yes, in my browser')))).toBe('approved');
    expect(planState(startsBuildStage(youSaid(says(empty(), planWithWays), 'Yes, in my browser')))).toBe('approved');
    expect(planState(startsBuildStage(youSaid(says(empty(), planWithWays), 'yes, with 1')))).toBe('approved');
    expect(planState(startsBuildStage(youSaid(openPlan, 'Change the plan first')))).toBe('older');
  });

  it('sends what the person typed word for word, and preserves saidInPrompt for every answer', async () => {
    const sent: SDKUserMessage[] = [];
    const query: AgentQuery = ({ prompt }) => Object.assign((async function* () {
      for await (const m of prompt as AsyncIterable<SDKUserMessage>) {
        sent.push(m);
        yield { type: 'assistant', session_id: 'a1', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Ok.' }] } } as never;
        yield { type: 'result', subtype: 'success', is_error: false, session_id: 'a1', result: '' } as never;
      }
    })(), { interrupt: async () => undefined });
    const info: SessionInfo = { id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 };
    const s = new Session(info, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query });
    for (const c of ANSWERS) {
      const before = sent.length;
      s.say(c.text);
      await vi.waitFor(() => expect(sent.length).toBeGreaterThan(before));
      await vi.waitFor(() => expect(s.info.state).not.toBe('working'));
      const delivered = String(sent[before]!.message.content);
      expect(delivered).toBe(c.text.trim());
      expect(saidInPrompt(delivered)).toEqual(saidInPrompt(c.text));
    }
    // "ja, begin maar" is never turned into "yes" and stays non-committing
    expect(saidInPrompt('yes').commit).toBe(true);
    expect(saidInPrompt('ja, begin maar').commit).toBe(false);
    expect(saidInPrompt('ja prima, begin maar').commit).toBe(false);
    s.close();
  });
});
