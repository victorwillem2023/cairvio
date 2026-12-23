// The end-state line of an approved spec: every plan says what the best version is before it picks one (/spec step 2). A spec
// whose "End state:" line is missing, empty or still the template's placeholder fails; a spec that is a step toward the end
// state but says neither a card nor "no card" for the rest gets an advice line. Also each item of what the user sees and of when
// it fails names the test that fails without it (itemTestProblems). Specs not yet approved are still being written: not read. Pure.

import { inMode } from './standalone.mjs';

/** The text after "End state:", or null when the spec has no such line. */
export function endStateOf(spec) {
  const m = /^End state:[ \t]*(.*)$/m.exec(String(spec ?? ''));
  return m ? m[1].trim() : null;
}

/** The text after "On the phone:", or null when the spec has no such line. */
export const phoneLineOf = (spec) => /^On the phone:[ \t]*(.*)$/m.exec(String(spec ?? ''))?.[1].trim() ?? null;

/** True when the spec says the owner approved it ("Owner approval: approved on ..."). */
export const isApproved = (spec) => /^Owner approval:\s*approved\b/im.test(String(spec ?? ''));

/** A line still as the template wrote it: empty, or the best version itself still in <angle brackets>. */
const unfilled = (line) => !line || /^<[^>]*>/.test(line) || /^\.?$/.test(line.replace(/This spec:.*$/i, '').trim());

/**
 * { fails, advice } for the approved specs given as [name, text] pairs: a missing or unfilled End state line fails; a spec
 * that is "a step" toward it with no card number (#n) for the rest is advice.
 */
export function endStateProblems(specs) {
  const fails = []; const advice = [];
  for (const [name, text] of specs) {
    if (!isApproved(text)) continue;
    const line = endStateOf(text);
    if (line == null || unfilled(line)) {
      fails.push(inMode`workflow/specs/${name}: the "End state:" line is ${line == null ? 'missing' : 'empty'}: say the best version in one sentence, and whether this spec is it or a step toward it (.claude/skills/spec/SKILL.md, step 2)`);
      continue;
    }
    const thisSpec = /This spec:(.*)$/i.exec(line)?.[1] ?? '';
    // the rest becomes a card only on the owner's yes (/spec step 4): its number, or "no card", on the line
    if (/\bstep\b/i.test(thisSpec) && !/#\d+|\bno card\b/i.test(thisSpec)) {
      advice.push(inMode`advice: workflow/specs/${name} is a step toward its end state and does not say what becomes of the rest: ask the owner whether it becomes a card, then put its number, or "no card", on the End state line`);
    }
  }
  return { fails, advice };
}

/**
 * The "On the phone:" line of the approved specs, when people use the product on a phone: { fails, advice }. Left as the
 * template wrote it (empty, or in <angle brackets>) fails: the plan says what the phone shows before anything is built, so the
 * phone's view is not built a second time. A spec without the line (written before the template had it) gets an advice line.
 */
export function phoneLineProblems(specs, phone) {
  const fails = []; const advice = [];
  if (!phone) return { fails, advice };
  for (const [name, text] of specs) {
    if (!isApproved(text)) continue;
    const line = phoneLineOf(text);
    if (line == null) advice.push(inMode`advice: workflow/specs/${name} has no "On the phone:" line: say what the phone shows of this change before it is built (the spec template has the line)`);
    else if (!line || /^<[^>]*>/.test(line)) fails.push(inMode`workflow/specs/${name}: the "On the phone:" line is empty: say what the phone shows of this change, what it leaves off and why, or "the same as on the computer" (.claude/skills/spec/SKILL.md)`);
  }
  return { fails, advice };
}

// the sections whose items each name a test, and where one ends ("Map ends it moves" closes the failures)
const ITEM_SECTIONS = ['What the user sees', 'When it fails'];
// the name after "Test:" (as the template writes it), quotes off: none when empty, a <placeholder> ("walk <name>" too), or only a
// word for no name yet ("TBD", "none yet", "?", a bare "walk")
const testName = (text) => /\bTests?:\s*(.*)$/i.exec(text)?.[1].trim().replace(/^["'`]|["'`.]+$/g, '').trim() ?? '';
const named = (text) => { const n = testName(text); return Boolean(n) && !n.startsWith('<') && !/<name>/i.test(n) && !/^(?:none|tbd|todo|later|n\/a|walk|\?+)(?:\s+yet)?$/i.test(n); };
const FIELD_PLACEHOLDER = /^(?:none|tbd|todo|later|n\/a|pending|unknown|unchecked|unverified|untested|unavailable|missing|no\s+result|not\s+(?:yet\s+)?(?:run|executed|tested|checked|verified)|did\s+not\s+run|\?+)(?:\s+yet)?$/i;
const OBSERVED_UNRUN = /^(?:none|tbd|todo|later|n\/a|pending|unknown|unchecked|unverified|untested|unavailable|no\s+result|not\s+(?:yet\s+)?(?:run|executed|tested|checked|verified)|did\s+not\s+run|\?+)(?:\s+yet)?(?:\b|$)/i;
const CHECK_TEMPLATE = /^<[a-zA-Z][^>]*>$|<method>|<expected>|<outcome>/i;
const FAILED_OBSERVATION = /^(?:broken|skipped?|blocked|aborted|crashed|timed?\s+out|not\s+pass(?:ed|ing)?|did\s+not\s+pass|unsuccessful)\b|(?<!\b(?:0|no|zero)\s)\bfail(?:ed|s|ing|ure|ures)?\b/i;
const isFieldPlaceholder = (v) => !v || CHECK_TEMPLATE.test(v) || FIELD_PLACEHOLDER.test(v);
const isObservedPlaceholder = (v, expected = '') => {
  if (!v || CHECK_TEMPLATE.test(v)) return true;
  if (expected && v.trim().toLowerCase() === expected.trim().toLowerCase()) return false;
  return FIELD_PLACEHOLDER.test(v) || OBSERVED_UNRUN.test(v);
};
const isFailedObservation = (v, expected = '') => {
  if (!v) return false;
  if (expected && v.trim().toLowerCase() === expected.trim().toLowerCase()) return false;
  return FAILED_OBSERVATION.test(v);
};

function blankQuoted(s) {
  return s.replace(/"[^"]*"|`[^`]*`|(?<![a-zA-Z0-9])'[^']*'(?![a-zA-Z0-9])/g, (m) => ' '.repeat(m.length));
}

function checkSpan(s) {
  const outsideQuotes = blankQuoted(s);
  const m = /(?:^|[\s.;])Check:(?=\s|$)/i.exec(outsideQuotes);
  if (!m) return null;
  const after = m.index + m[0].length;
  // Stop the Check span before any subsequent standalone `Test:` / `Tests:` marker (with whitespace after colon)
  const rest = outsideQuotes.slice(after);
  const nextTest = /\sTests?:\s/i.exec(rest);
  const end = nextTest ? after + nextTest.index : s.length;
  return { start: m.index, after, end };
}

/** Remove only the standalone Check: span before parsing Test: so `Check: npm run test:one` is not misread, while trailing `Test: "..."` is preserved. */
const withoutCheck = (text) => {
  const s = String(text ?? '');
  const span = checkSpan(s);
  return span ? `${s.slice(0, span.start)} ${s.slice(span.end)}`.trim() : s;
};

/**
 * Parse a structured one-off check on a spec bullet:
 *   Check: <method> | expected: <expected result> | observed: <actual outcome>
 * Never matches inside a quoted Test: name, preserves apostrophes, backticks, and shell pipes in method,
 * and never executes anything from plan text.
 */
export function parseOneOffCheck(text) {
  const s = String(text ?? '');
  const span = checkSpan(s);
  if (!span) return null;
  const tail = s.slice(span.after, span.end).trim();
  if (!tail) return { method: '', expected: '', observed: '' };
  const parts = tail.split(/\s*\|\s*(?=(?:expected|observed|actual|outcome)\s*:)/i).map((p) => p.trim()).filter(Boolean);
  const method = (parts[0] ?? '').replace(/^method:\s*/i, '').trim();
  let expected = '';
  let observed = '';
  for (const part of parts.slice(1)) {
    const exp = /^expected:\s*(.*)$/i.exec(part);
    if (exp) { expected = exp[1].trim(); continue; }
    const obs = /^(?:observed|actual|outcome):\s*(.*)$/i.exec(part);
    if (obs) { observed = obs[1].trim(); continue; }
  }
  return { method, expected, observed };
}

const hasValidCheckPlan = (text) => {
  const c = parseOneOffCheck(text);
  return Boolean(c && !isFieldPlaceholder(c.method) && !isFieldPlaceholder(c.expected));
};
const hasItemVerification = (text) => named(withoutCheck(text)) || hasValidCheckPlan(text);
// the template's answer when nothing changes or can fail: "nothing", "- None.", "Nothing changes on screen", "Nothing can fail: ..."
const NOTHING = /^(?:(?:[-*]|\d+\.)\s*)?["'`]?(?:nothing|none|no change)(?:\W*$|:\s|\s+(?:changes on screen|can fail|on screen)\b)/i;

/** One "## <title>" section of a spec: its bullets, each with its indented lines after it ([{ text, line }]), and whether it
 *  holds other words than bullets and "nothing" (an item written as a paragraph). */
function sectionOf(spec, title) {
  const lines = String(spec ?? '').split(/\r?\n/);
  // "## When it fails" or "### When it fails (and its codes)": a heading with words after it is the same section
  const at = lines.findIndex((l) => new RegExp(`^#{2,3}\\s+${title}\\b`, 'i').test(l.trim()));
  const bullets = []; let prose = false;
  if (at < 0) return { bullets, prose };
  for (let i = at + 1; i < lines.length && !/^#{1,3} /.test(lines[i]) && !/^Map ends it moves/i.test(lines[i]); i++) {
    const l = lines[i];
    if (!l.trim() || NOTHING.test(l.trim()) || l.trim().startsWith('|')) continue; // a table is not read: its rows are no bullets
    if (/^[-*] |^\d+\. /.test(l)) bullets.push({ text: l, line: i + 1 });
    else if (bullets.length && /^\s+\S/.test(l)) bullets.at(-1).text += ` ${l.trim()}`;
    else prose = true;
  }
  return { bullets, prose };
}

/**
 * Each item of what the user sees and of when it fails names the test that fails without it ("Test: <name>"), so a thing the
 * spec asks for cannot go missing with every test green: { fails, advice } over the approved specs. In a spec where an item
 * names one, each item that names none fails, and so do items written as a paragraph. A spec where none does (written before
 * the template asked, or a short one such as /ui's) gets one advice line.
 */
export function itemTestProblems(specs) {
  const fails = []; const advice = [];
  for (const [name, text] of specs) {
    if (!isApproved(text)) continue;
    const sections = ITEM_SECTIONS.map((s) => sectionOf(text, s));
    const bare = sections.flatMap((s) => s.bullets).filter((b) => !hasItemVerification(b.text));
    const prose = ITEM_SECTIONS.filter((_, i) => sections[i].prose && !sections[i].bullets.length);
    const says = [...bare.map((b) => {
      const c = parseOneOffCheck(b.text);
      if (c) return inMode`workflow/specs/${name}:${b.line}: Check entry needs a non-empty method and expected result (Check: <method> | expected: <expected> | observed: <outcome>)`;
      return inMode`workflow/specs/${name}:${b.line}: "${b.text.replace(/^[-*\d.]+\s*/, '').slice(0, 60)}" names no test: end it with Test: "<the test that fails without it>", Test: walk <name> or Test: owner tries it`;
    }),
      ...prose.map((t) => inMode`workflow/specs/${name}: "${t}" is a paragraph: write each item as a bullet ending with its Test:`)];
    if (!says.length) continue;
    const any = sections.some((x) => x.bullets.some((b) => hasItemVerification(b.text)));
    if (any) fails.push(...says);
    else advice.push(inMode`advice: workflow/specs/${name}: its items name no test: end each item of "What the user sees" and "When it fails" with its Test: (/spec, Tests)`);
  }
  return { fails, advice };
}

/**
 * The tests a finished spec names that are not there (what /ship checks): a "Test: <name>" no test file's text holds, a
 * "Test: walk <name>" with no tests/smoke/<name>.json, or one nothing walks. `testTexts`: the test files' text; `walks`: the walk
 * names there (a Map to 'walked', or in a prototype 'later' or 'off': gate.mjs smokeWalks).
 */
export function missingTests(specs, { testTexts, walks }) {
  // letters and digits only, so it('the user\'s plan') and def test_the_users_plan are found as the same name
  const plain = (s) => ` ${s.toLowerCase().replace(/\\'|['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const all = testTexts.map(plain);
  const out = [];
  for (const [name, text] of specs) {
    if (!isApproved(text)) continue;
    for (const b of ITEM_SECTIONS.flatMap((s) => sectionOf(text, s).bullets)) {
      const oneOff = parseOneOffCheck(b.text);
      if (oneOff) {
        if (isFieldPlaceholder(oneOff.method) || isFieldPlaceholder(oneOff.expected)) {
          out.push(inMode`workflow/specs/${name}:${b.line}: Check entry is incomplete: specify method and expected result`);
        } else if (isObservedPlaceholder(oneOff.observed, oneOff.expected)) {
          out.push(inMode`workflow/specs/${name}:${b.line}: Check "${oneOff.method.slice(0, 60)}" has no observed outcome yet (empty, pending, or unknown)`);
        } else if (isFailedObservation(oneOff.observed, oneOff.expected)) {
          out.push(inMode`workflow/specs/${name}:${b.line}: Check "${oneOff.method.slice(0, 60)}" did not pass (observed: ${oneOff.observed.slice(0, 60)})`);
        }
      }
      const testPart = withoutCheck(b.text);
      if (!named(testPart)) continue;
      const raw = /\bTests?:\s*(.*)$/i.exec(testPart)?.[1].trim() ?? '';
      const q = /^["'`]/.exec(raw)?.[0];
      // a closing ' is one no letter follows (the user's plan keeps its apostrophe)
      const end = q === "'" ? raw.slice(1).search(/'(?![a-z])/i) + 1 : q ? raw.indexOf(q, 1) : -1;
      const said = (q ? raw.slice(1, end > 0 ? end : undefined) : raw.replace(/\.+$/, '')).trim();
      const walk = /^walk\s+["'`]?([\w.-]+?)(?:\.json)?["'`]?(?:[\s.,;]|$)/i.exec(said)?.[1];
      if (walk) {
        if (!walks.has(walk)) out.push(inMode`workflow/specs/${name}:${b.line}: Test: walk ${walk} names no walk: tests/smoke/${walk}.json is not there`);
        // a prototype walks only the critical ones, five at most: another is checked by nobody
        else if (walks.get?.(walk) === 'off') out.push(inMode`workflow/specs/${name}:${b.line}: Test: walk ${walk} is not walked in a prototype: mark it "critical": true (a path a person cannot do without), or write Test: owner tries it`);
        else if (walks.get?.(walk) === 'later') out.push(inMode`workflow/specs/${name}:${b.line}: Test: walk ${walk} is critical, but past the five a prototype walks: take the mark off one that matters less, or write Test: owner tries it`);
        continue;
      }
      if ((!q && /\bowner\b|\bby hand\b/i.test(said)) || /^walk\b/i.test(said)) continue;
      if (!all.some((t) => t.includes(plain(said)))) out.push(inMode`workflow/specs/${name}:${b.line}: Test: "${said.slice(0, 70)}" is in no test file: write it, or put the name of the test that checks it`);
    }
  }
  return out;
}
