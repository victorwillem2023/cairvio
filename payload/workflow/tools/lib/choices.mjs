// The big choices of a project: what is hard to undo, what was chosen and why. They live in docs/ARCHITECTURE.md under
// "## Big choices", one "### " each, so an agent that reads how the app fits together reads them too. Pure: no I/O here.

export const CHOICES_PAGE = 'docs/ARCHITECTURE.md';
export const BIG = '## Big choices';
export const SMALL = '## Small choices';

/** Under the heading, for whoever changes the code next. */
export const BIG_SAYS = 'Hard to undo later. Before work that goes against one, or when its "Look again when" has come true, tell the owner first and let them choose.';

const LINES = [['chose', 'Chosen'], ['why', 'Why'], ['instead', 'Instead of'], ['again', 'Look again when'], ['undo', 'Changing it later'], ['by', 'Decided by']];
/** What the example leaves to fill in. Other words between < and > are an answer. */
const BLANK = { about: '<what it is about, in everyday words>', chose: '<what was chosen>' };
const flat = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** A heading as it is meant: `##  Big choices: ##` is `## Big choices`. '' when the line is none, or one of a smaller part. */
const headOf = (l) => { const m = /^(##?)[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(l); return m ? `${m[1]} ${flat(m[2]).replace(/\s*:$/, '')}`.toLowerCase() : ''; };

/** The lines of one `## ` part of a page, without its heading. A heading inside a block of code is no heading. */
function partOf(text, heading) {
  const lines = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  let code = '', inside = false;
  const out = [];
  for (const l of lines) {
    // a block ends at the same marks it began with, as many or more, and nothing behind them
    const [, marks = '', rest = ''] = /^\s*(`{3,}|~{3,})(.*)$/.exec(l) ?? [];
    if (code) { if (marks[0] === code[0] && marks.length >= code.length && !rest.trim()) code = ''; } else if (marks && !(marks[0] === '`' && rest.includes('`'))) code = marks;
    const head = code ? '' : headOf(l);
    if (head) { inside = head === heading.toLowerCase(); continue; }
    if (inside) out.push(l);
  }
  return out;
}

/** The big choices on a page: [{ about, chose, why, instead: [text], again, undo, by }]. One without an answer isn't one yet. */
export function choicesIn(text) {
  const out = [];
  let last = null;
  for (const l of partOf(text, BIG)) {
    const head = /^###\s+(.+?)(?:\s+#+)?\s*$/.exec(l);
    if (head) { out.push({ about: head[1], chose: '', why: '', instead: [], again: '', undo: '', by: '' }); last = null; continue; }
    const now = out.at(-1);
    if (!now) continue;
    const m = /^\s*[-*]\s+\*\*(.+?)[:.]?\*\*[:.]?\s*(.*)$/.exec(l);
    if (m) {
      last = LINES.find(([, says]) => says.toLowerCase() === m[1].toLowerCase())?.[0] ?? null;
      if (last) now[last] = last === 'instead' ? m[2].split(';').map(flat).filter(Boolean) : flat(m[2]);
    } else if (last && last !== 'instead' && /^\s+\S/.test(l)) now[last] = flat(`${now[last]} ${l}`);
    else if (!l.trim()) last = null;
  }
  return out.filter((c) => c.chose && c.chose !== BLANK.chose);
}

/** What was decided without asking: [{ about, chose }]. */
export const smallIn = (text) => partOf(text, SMALL).flatMap((l) => { const m = /^\s*[-*]\s+\*\*(.+?)[:.]?\*\*[:.]?\s*(.+)$/.exec(l); return m && m[2].trim() !== BLANK.chose ? [{ about: m[1], chose: flat(m[2]) }] : []; });

/** One choice as it stands on the page. */
export const choiceText = (c) => [`### ${flat(c.about)}`, ...LINES.flatMap(([key, says]) => {
  const v = key === 'instead' ? (c.instead ?? []).map((x) => flat(x).replaceAll(';', ',')).filter(Boolean).join('; ') : flat(c[key]);
  return v ? [`- **${says}:** ${v}`] : [];
})].join('\n');

/** How to write one down, for an agent. */
export const CHOICE_SHAPE = choiceText({ ...BLANK, why: '<why, for this app>', instead: ['<the other way>', '<another way>'], again: '<the sign that it no longer fits>', undo: '<what changing it later takes>', by: '<the owner | the agent>, <date>' });

/** For `arch --choices`: every choice, or how to write the first one. */
export function choiceLines(text) {
  const all = choicesIn(text);
  return [
    ...(all.length ? [`${all.length} big choice${all.length === 1 ? '' : 's'} (${CHOICES_PAGE}, *Big choices*). ${BIG_SAYS}`, '', ...all.flatMap((c) => [choiceText(c), ''])] : [`no big choices written down yet (${CHOICES_PAGE}, *Big choices*)`, '']),
    `A new one goes under "${BIG}" like this, only when it is hard to undo and only after the owner chose:`, CHOICE_SHAPE,
  ];
}
