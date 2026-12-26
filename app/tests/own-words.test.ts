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

  it('never treats sequential numbered plan steps or fenced code blocks as offered choices', () => {
    const seqPlan = '1. Update the header\n2. Add the footer\n3. Write the tests\n\nNeeded from you: a yes to this plan.';
    const seqWithOr = '1. Update the header\n2. Add the footer\n3. Write the tests\n\nNeeded from you: a yes to this plan, or tell me what to change.';
    const seqPlain = '1. Boat speed on the map.\n2. Night mode for the harbour.\n\nNeeded from you: a yes to this plan.';
    const seqTricky = 'Here is how the options page works:\n1. Update the header\n2. Add the footer\n\nThis updates the header and footer for desktop or mobile.\nNeeded from you: a yes to this plan.';
    const seqFiles = 'Which files I will touch:\n1. src/header.ts\n2. src/footer.ts\n\nNeeded from you: a yes to this plan.';
    const codePlan = 'Here is the sample output:\n\n```txt\n1. Apple (my advice)\n2. Banana\n```\n\nNeeded from you: a yes to this plan.';
    for (const reply of ['yes, 1', 'yes, with 1', 'ok, 1', 'ja, 1', 'ja, met 1', 'yes, 2', 'yes, #1', 'yes, option 1', 'yes, the first one', 'yes, second', 'ja, de eerste', 'ja, de tweede']) {
      expect([reply, agreed(reply, false, seqPlan)]).toEqual([reply, false]);
      expect([reply, agreed(reply, true, seqPlan)]).toEqual([reply, false]);
      expect([reply, agreed(reply, true, seqWithOr)]).toEqual([reply, false]);
      expect([reply, agreed(reply, true, seqTricky)]).toEqual([reply, false]);
      expect([reply, agreed(reply, true, seqFiles)]).toEqual([reply, false]);
      const t = youSaid(says(empty(), seqPlan), reply);
      expect([reply, planState(t), startsBuild(t.items)]).toEqual([reply, 'open', false]);
      expect([reply, planState(startsBuildStage(t))]).toEqual([reply, 'older']);
    }
    for (const reply of ['yes, boat speed', 'yes, night mode', 'ok, night mode']) {
      expect([reply, agreed(reply, true, seqPlain)]).toEqual([reply, false]);
    }
    for (const reply of ['yes, 1', 'yes, apple']) {
      expect([reply, agreed(reply, true, codePlan)]).toEqual([reply, false]);
    }
  });

  it('never approves questioning, hesitant, sarcastic or trailing-off replies', () => {
    const questions = [
      'ja, en dan', 'ja, en dan...', 'ok, en dan', 'ja, en nu', 'ja, en nu...',
      'ja, klopt, en dan', 'ja, doe maar, en dan', 'yes, and then', 'yes, and then...', 'yes, and now...',
    ];
    for (const text of questions) {
      expect([text, readPlanReply(text), plainYes(text), agreed(text, false)]).toEqual([text, 'question', false, false]);
    }
    const unsure = [
      'yes, and...', 'ja, en...', 'ok, and', 'yes, so...', 'yes, just...', 'ja, gewoon...',
      'yes...', 'ok...', 'ja...', 'fine...', 'sure...',
      'ok, so-so', 'yes, so-so', 'fine, so-so',
      'ja, erg', 'ja, heel erg', 'ja, echt erg', 'prima, erg',
      'yeah, right', 'sure, right', 'yes, right...',
    ];
    for (const text of unsure) {
      expect([text, readPlanReply(text), plainYes(text), agreed(text, false)]).toEqual([text, 'unsure', false, false]);
    }
  });

  it('keeps startsBuild and saidYes working on cairvio-actions button choices for bulleted plans', () => {
    const bulletPlan = [
      'You type the total, and the page says what each person pays.',
      '',
      '- The cents add up.',
      '- It follows your typing.',
      '',
      '```cairvio-actions',
      JSON.stringify({ title: 'Build this plan?', actions: [{ kind: 'reply', label: 'Yes, in my browser', main: true }, { kind: 'reply', label: 'Yes, in a file' }] }),
      '```',
    ].join('\n');
    const approved = youSaid(says(empty(), bulletPlan), 'Yes, in my browser');
    expect(planState(approved)).toBe('approved');
    expect(startsBuild(approved.items)).toBe(true);
    expect(saidYes(approved.items)).toBe(true);

    const rejected = youSaid(says(empty(), bulletPlan), 'Yes, in red');
    expect(planState(rejected)).toBe('open');
    expect(startsBuild(rejected.items)).toBe(false);
    expect(saidYes(rejected.items)).toBe(false);
  });

  it('recognises valid Dutch and English plain yeses with modal maar, emojis, fillers and accents', () => {
    const yeses = [
      'pak maar op', 'pak het maar op', 'kom maar op', 'ja, pak het maar op', 'prima, kom maar op',
      'ja, begin maar 👍', 'ja, doe maar alsjeblieft', 'ja, begin maar alstublieft', 'ja, begin maar aub',
      'prima, doe maar dank je', 'ja, begin maar met het plan', 'ja, ga maar door ermee', 'doe maar please',
      'fix it 👍', 'fix it for me', 'fix it and go ahead',
      'ja, goed hè', 'ja, prima hé', 'yes, make it so',
    ];
    for (const text of yeses) {
      expect([text, readPlanReply(text), agreed(text, false)]).toEqual([text, 'yes', true]);
    }
    for (const text of ['ja, kom maar op met een kaart', 'ja, doe maar zonder de kaart', 'fix the header', 'fix it and make it red']) {
      expect([text, readPlanReply(text), agreed(text, false)]).toEqual([text, 'change', false]);
    }
  });

  it('matches real offered choices even with change words, ordinals or polite trailers', () => {
    const keepPlan = 'Two ways to store it:\n\n1. Keep it in your browser.\n2. Save it in a file.\n\nNeeded from you: a yes to this plan, with 1 or 2.';
    const mapPlan = 'Options:\n\n1. With a map.\n2. Without a map.\n\nNeeded from you: pick one.';
    const themePlan = 'Which look do you prefer?\n\n1. Darker theme.\n2. Lighter theme.\n\nNeeded from you: say yes with 1 or 2.';
    const browserPlan = 'You type the total, and the page says what each person pays.\n\n1. **In your browser (my advice).** You just open the page.\n2. **In a file on this computer.** You start a small program each time.\n\nNeeded from you: a yes to this plan, with the last bill kept in your browser or in a file.';

    expect(agreed('Yes, keep it in my browser', false, keepPlan)).toBe(true);
    expect(agreed('Yes, keep it in my browser, please', false, keepPlan)).toBe(true);
    expect(agreed('Yes, keep it in my browser, but make it red', false, keepPlan)).toBe(false);
    expect(agreed('Yes, with a map', false, mapPlan)).toBe(true);
    expect(agreed('Yes, without a map', false, mapPlan)).toBe(true);
    expect(agreed('Yes, with a map, and make it red', false, mapPlan)).toBe(false);
    expect(agreed('Yes, darker theme', false, themePlan)).toBe(true);
    for (const reply of ['yes, the first', 'yes, with the first', 'yes, the first choice', 'ja, de eerste keuze', 'Yes, in my browser, please', 'yes, with 1, please', 'ja, met 1 graag']) {
      expect([reply, agreed(reply, false, browserPlan)]).toEqual([reply, true]);
    }
  });

  it('rejects change or restriction buttons in isYesButton so they never approve a full plan', () => {
    const restricted = [
      'The list gets a map beside it.',
      '',
      '- Header update',
      '- Footer update',
      '',
      '```cairvio-actions',
      JSON.stringify({
        title: 'Build this plan?',
        actions: [
          { kind: 'reply', label: 'Yes, only the header' },
          { kind: 'reply', label: 'Yes, adjust the plan' },
          { kind: 'reply', label: 'OK, skip the footer' },
          { kind: 'reply', label: 'Yes, edit the plan' },
          { kind: 'reply', label: 'Yes, header first' },
        ],
      }),
      '```',
    ].join('\n');
    const q = askFrom(restricted, 'q');
    for (const label of ['Yes, only the header', 'Yes, adjust the plan', 'OK, skip the footer', 'Yes, edit the plan', 'Yes, header first']) {
      expect([label, agreed(label, true, q), agreed(label, true, restricted)]).toEqual([label, false, false]);
      const t = youSaid(says(empty(), restricted), label);
      expect([label, planState(t), startsBuild(t.items), saidYes(t.items)]).toEqual([label, 'open', false, false]);
    }
  });

  it('decisively classifies conditions, apostrophe-less dont, negated scope, colon/dash clauses and make-it-so-that', () => {
    const expected: [string, 'change' | 'question' | 'no'][] = [
      ['yes, if it stays fast', 'change'],
      ['yes, as long as it works offline', 'change'],
      ['yes, after you check the logs', 'change'],
      ['yes, once tests pass', 'change'],
      ['ja, als het snel blijft', 'change'],
      ['ja, mits het offline werkt', 'change'],
      ['ja, zodra de tests slagen', 'change'],
      ['yes, dont do it', 'no'],
      ['yes, dont', 'no'],
      ['yes, not the map', 'change'],
      ['yes, not step 2', 'change'],
      ['ja, niet nu', 'no'],
      ['yes: why is it slow', 'question'],
      ['yes — why is it slow', 'question'],
      ['yes: no', 'no'],
      ['ja: nee', 'no'],
      ['yes, make it so the boat is red', 'change'],
    ];
    for (const [text, group] of expected) {
      expect([text, readPlanReply(text), agreed(text, false)]).toEqual([text, group, false]);
    }
  });

  it('never falls back to re-parsing stripped plan text when offered choices were empty (H1)', () => {
    const planWithBodyOr = [
      '1. Keep the header clean.',
      '2. Show the footer neatly.',
      '',
      'Pick the header or footer layout carefully later.',
      '',
      'Needed from you: a yes to this plan.',
    ].join('\n');
    const opened = says(empty(), planWithBodyOr);
    expect(planState(youSaid(opened, 'yes, 1'))).toBe('open');
    expect(startsBuild(youSaid(opened, 'yes, 1').items)).toBe(false);
    expect(saidYes(youSaid(opened, 'yes, 1').items)).toBe(false);
    expect(planState(startsBuildStage(youSaid(opened, 'yes, 1')))).toBe('older');
  });

  it('does not treat English "of" or shared words in closing prose as Dutch "or" choices (H2)', () => {
    const englishOf = '1. Update the header.\n2. Update the layout.\n\nNeeded from you: approve the header part of the layout.';
    const genericShared = '1. Update the page header.\n2. Update the page footer.\n\nNeeded from you: update the page for desktop or mobile.';
    const dutchOf = '1. In jouw browser.\n2. In een bestand.\n\nNodig van jou: ja met het overzicht in jouw browser of in een bestand.';
    for (const reply of ['yes, 1', 'yes, update the header', 'yes, update the layout']) {
      expect([reply, agreed(reply, true, englishOf)]).toEqual([reply, false]);
    }
    for (const reply of ['yes, 1', 'yes, update the page header']) {
      expect([reply, agreed(reply, true, genericShared)]).toEqual([reply, false]);
    }
    expect(agreed('ja, in mijn browser', false, dutchOf)).toBe(true);
    expect(agreed('ja, met 1', false, dutchOf)).toBe(true);
  });

  it('rejects (default)/(recommended) steps, statement headings, and 4-space indented code blocks (H3)', () => {
    const defaultStep = '1. Add a dark-mode toggle (default).\n2. Save the setting.\n\nNeeded from you: a yes to this plan.';
    const recommendedStep = '1. Use the new API (recommended).\n2. Update the tests.\n\nNeeded from you: a yes to this plan.';
    const screenHeading = 'Which screens change:\n1. Home screen\n2. Settings screen\n\nNeeded from you: a yes to this plan.';
    const dutchHeading = 'Welke schermen veranderen:\n1. Startscherm\n2. Instellingen\n\nNeeded from you: a yes to this plan.';
    const indentedCode = 'Here is the sample output:\n\n    1. Apple (my advice)\n    2. Banana\n\nNeeded from you: a yes to this plan.';
    for (const plan of [defaultStep, recommendedStep, screenHeading, dutchHeading, indentedCode]) {
      expect([plan.slice(0, 30), agreed('yes, 1', true, plan)]).toEqual([plan.slice(0, 30), false]);
      expect([plan.slice(0, 30), agreed('yes, with 1', true, plan)]).toEqual([plan.slice(0, 30), false]);
    }
    expect(agreed('yes, apple', true, indentedCode)).toBe(false);
    expect(agreed('yes, home screen', true, screenHeading)).toBe(false);
  });

  it('handles multi-block plans, nested numbered lists, CRLF line endings and ambiguous prefix matches (M1, M2, M3)', () => {
    const optionsThenSteps = [
      'Two ways to store it:',
      '1. In your browser (my advice).',
      '2. In a file on this computer.',
      '',
      'Steps I will take:',
      '1. Update the header',
      '2. Add the footer',
      '3. Write the tests',
      '',
      'Needed from you: say "yes, with 1" or "yes, with 2", or tell me what to change.',
    ].join('\n');
    expect(agreed('Yes, in my browser', false, optionsThenSteps)).toBe(true);
    expect(agreed('yes, with 1', false, optionsThenSteps)).toBe(true);
    expect(agreed('yes, with 3', false, optionsThenSteps)).toBe(false);
    expect(agreed('yes, update the header', false, optionsThenSteps)).toBe(false);

    const nestedList = [
      'Two ways:',
      '1. Fast mode',
      '   1. Fast startup',
      '   2. Low memory',
      '2. Safe mode',
      '',
      'Needed from you: pick 1 or 2.',
    ].join('\n');
    expect(agreed('yes, fast mode', false, nestedList)).toBe(true);
    expect(agreed('yes, safe mode', false, nestedList)).toBe(true);
    expect(agreed('yes, fast startup', false, nestedList)).toBe(false);

    const crlfPlan = 'Two ways to store it:\r\n1. In your browser (my advice).\r\n2. In a file.\r\n\r\nNeeded from you: pick 1 or 2.';
    expect(agreed('Yes, in my browser', false, crlfPlan)).toBe(true);
    expect(agreed('yes, with 2', false, crlfPlan)).toBe(true);

    const crlfCode = 'Sample:\r\n```txt\r\n1. Apple (my advice)\r\n2. Banana\r\n```\r\nNeeded from you: a yes to this plan.';
    expect(agreed('yes, 1', true, crlfCode)).toBe(false);

    const ambiguousWays = 'Two ways to save:\n1. Save to a file locally.\n2. Save to a file in the cloud.\n\nNeeded from you: pick 1 or 2.';
    expect(agreed('Yes, save to a file', false, ambiguousWays)).toBe(false);
    expect(agreed('Yes, save to a file locally', false, ambiguousWays)).toBe(true);
    expect(agreed('Yes, save to a file in the cloud', false, ambiguousWays)).toBe(true);
  });

  it('rejects spaced ellipses and bare trailing then/dan/now/nu, and allows paired with/without buttons (M4, M5, safety)', () => {
    for (const text of ['yes. . .', 'ok . . .', 'ja . . .', 'yes, then', 'ja, dan', 'ok, dan', 'yes, now', 'ja, nu']) {
      expect([text, readPlanReply(text), agreed(text, false)]).toEqual([text, 'unsure', false]);
    }
    const pairedButtons = [
      'The list gets a map beside it.',
      '',
      '```cairvio-actions',
      JSON.stringify({ title: 'Build this plan?', actions: [{ kind: 'reply', label: 'Yes, with a map', main: true }, { kind: 'reply', label: 'Yes, without a map' }] }),
      '```',
    ].join('\n');
    expect(agreed('Yes, with a map', false, pairedButtons)).toBe(true);
    expect(agreed('Yes, without a map', false, pairedButtons)).toBe(true);

    const unpairedWithout = [
      'The list gets a map beside it.',
      '',
      '```cairvio-actions',
      JSON.stringify({ title: 'Build this plan?', actions: [{ kind: 'reply', label: 'Yes, build it', main: true }, { kind: 'reply', label: 'OK, without the footer' }] }),
      '```',
    ].join('\n');
    expect(agreed('OK, without the footer', true, unpairedWithout)).toBe(false);
  });

  it('allows urgent action yeses ending in now/nu/then/dan, handles indented-then-fenced code, rhetorical headings and prefer-something-else', () => {
    const urgentYeses = [
      'fix it now', 'start now', 'go ahead now', 'yes, do it now', 'yes, build it now',
      'make it so now', 'make it so then', 'yes, go ahead then', 'ja, doe maar dan',
      'oké, doe maar dan', 'ja, begin maar nu',
    ];
    for (const text of urgentYeses) {
      expect([text, readPlanReply(text), agreed(text, false)]).toEqual([text, 'yes', true]);
    }
    for (const text of ['yes, then', 'ja, dan', 'ok, dan', 'yes, now', 'ja, nu']) {
      expect([text, readPlanReply(text), agreed(text, false)]).toEqual([text, 'unsure', false]);
    }

    const indentedThenFence = [
      'Example output:',
      '',
      '    plain indented code',
      '```txt',
      '1. Apple (my advice)',
      '2. Banana',
      '```',
      '',
      'Needed from you: a yes to this plan.',
    ].join('\n');
    expect(agreed('yes, 1', true, indentedThenFence)).toBe(false);
    expect(agreed('yes, apple', true, indentedThenFence)).toBe(false);

    const rhetoricalEn = 'Which files?\n1. src/header.ts\n2. src/footer.ts\n\nNeeded from you: a yes to this plan.';
    const rhetoricalNl = 'Welke bestanden?\n1. src/header.ts\n2. src/footer.ts\n\nNeeded from you: a yes to this plan.';
    expect(agreed('yes, 1', true, rhetoricalEn)).toBe(false);
    expect(agreed('ja, 1', true, rhetoricalNl)).toBe(false);

    const preferElse = '1. Update the header.\n2. Add the footer.\n\nNeeded from you: a yes to this plan (tell me if you prefer something else).';
    expect(agreed('yes, 1', true, preferElse)).toBe(false);
    expect(agreed('yes, with 1', true, preferElse)).toBe(false);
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
