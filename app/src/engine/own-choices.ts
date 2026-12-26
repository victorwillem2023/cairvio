import type { Offered, Question } from '../shared/types';
import { ELLIPSIS, YES_LEAD, flat, isNo, isQuestion, normalize } from './own-words';

export type { Offered };

const NOT_YES_ALWAYS = /\b(?:but|maar|except|behalve|instead|in\s+plaats\s+van|liever|unless|tenzij|if|als|mits|before|voordat|after|until|till|only|alleen|just\s+(?:the|step|part|one|\d)|skip|omit|exclude|drop|remove|delete|leave\s+out|change|adjust|edit|tweak|modify|alter|revise|rework|shorten|simplify|split|update\s+(?:the\s+|this\s+)?plan|verander\w*|wijzig\w*|aanpas\w*|pas\b[^.,;\n]*\baan|sla\b[^.,;\n]*\bover|laat\b[^.,;\n]*\bweg|verwijder\w*|schrap\w*|anders|not\b|niet\b|step\s+\d|stap\s+\d|\b(?:step|stap|part|deel)\b|eerst\b|(?<!\bthe\s+)first\b(?!\s+(?:one|option|way|choice)\b))/;
const WITHOUT_WORD = /\b(?:without|zonder)\b/;
const ORDINALS: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4', eerste: '1', tweede: '2', derde: '3', vierde: '4' };
const WEAK_END = new Set(['the', 'a', 'an', 'my', 'your', 'our', 'this', 'that', 'in', 'on', 'at', 'to', 'for', 'with', 'of', 'de', 'het', 'een', 'mijn', 'jouw', 'je', 'dit', 'dat', 'op', 'voor', 'met', 'van']);
const GENERIC_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'part', 'page', 'step', 'item', 'update', 'add', 'change',
  'make', 'use', 'show', 'keep', 'save', 'build', 'write', 'create', 'open', 'run', 'set', 'get', 'put', 'check',
  'test', 'tests', 'work', 'works', 'plan', 'code', 'app', 'user', 'data', 'your', 'our', 'its', 'can', 'will',
  'each', 'new', 'all', 'one', 'two', 'een', 'het', 'met', 'van', 'voor', 'naar', 'aan', 'bij', 'uit', 'ook',
  'nog', 'wel', 'niet', 'stap', 'pagina', 'maak', 'voeg', 'zet', 'pas', 'werk',
]);
const POLITE_END = /(?:\s+(?:please|thanks|thank\s+you|thx|ty|graag|alsjeblieft|alstublieft|aub|bedankt|dank\s+je\s+wel|dankjewel|dank\s+je|dank\s+u|dank|hoor))+$/;

const ITEM_ADVICE = /\((?:my\s+advice|mijn\s+advies)\)/i;
const ITEM_OPTION = /^(?:[*_`]*\s*)?(?:option|choice|way|approach|optie|keuze|manier|aanpak)\s+(?:\d|[a-d])\b/i;
const HEADING_CHANGE = /\b(?:change|changes|changed|update|updates|updated|move|moves|get|gets|break|broke|fail|need|needs|touch|touched|affect|affected|verander\w*|wijzig\w*|krijg\w*|raak\w*)\b/i;
const HEADING_CHOICE = /^(?:\s*[*_#-]*\s*)?(?:(?:which\s+(?!files?\b|screens?\b|parts?\b|steps?\b|lines?\b|tests?\b|functions?\b|components?\b|modules?\b|folders?\b|changes?\b|tasks?\b)|welke?\s+(?!bestanden\b|schermen\b|onderdelen\b|stappen\b|regels\b|wijzigingen\b|taken\b)).*\?\s*[*_]*$|which\s+(?:one|way|option|choice|approach|version|style|theme|look|mode|model|food|storage|format)\b|welke\s+(?:optie|keuze|manier|aanpak|versie|stijl|vorm)\b|(?:two|three|four|\d+)\s+(?:ways|options|choices|approaches|manieren|opties|keuzes)\b|(?:your\s+)?(?:options|choices|alternatives|opties|keuzes|alternatieven)\s*[*_]*[:?]?$|(?:pick|choose|kies)\s+(?:one|between|from|which|een|tussen|uit)\b)/i;
const STEP_HEADING = /^(?:\s*[*_#-]*\s*)?(?:steps?|plan|changes|tasks|todo|what\s+i(?:'ll|\s+will)\s+do|how\s+i(?:'ll|\s+will)|stappen|wijzigingen|wat\s+ik\s+ga\s+doen)\b/i;
const CLOSING_CHOICE = /\b(?:1\s*(?:or|of|\/)\s*2|which\s+(?:one|way|option|choice|approach|version|style|theme|place|food|model|mode|look)|choose\s+(?:one|between|which|option|way)|pick\s+(?:one|between|which|option|way|1)|do\s+you\s+prefer\b(?!\s+(?:something\s+else|a\s+change|another|to\s+change))|which\b[^.?\n]*\bprefer|your\s+choice|welke(?:\s+(?:optie|keuze|manier|versie|wil))?|kies\s+(?:een|tussen|uit|welke|1)|voorkeur)\b|["“']yes,?\s+(?:with|to|for|met)\s+\d["”']/i;
const NON_CHOICE_OR = /\b(?:or\s+(?:tell\s+me|let\s+me\s+know|say|what\s+you\s+want|change|adjust|not\b|no\b|stop\b)|of\s+(?:zeg|vertel|laat\s+weten|verander|niet\b|nee\b)|(?:tell\s+me|let\s+me\s+know|say)\s+if\s+you\s+prefer|(?:if\s+you\s+)?prefer\s+(?:something\s+else|another|different|a\s+change|changes?|to\s+change))[^.)\n]*/gi;
const DUTCH_CUES = /\b(?:het|de|een|jouw|mijn|kies|welke|ja|zeg|wil|nodig|met|voor|dit|deze|ofwel)\b/;
const ENGLISH_CUES = /\b(?:the|your|this|that|shall|should|yes|with|from|you|please|pick|choose|which)\b/;

const perspective = (text: string) => flat(text).replace(/\byour\b/g, 'my').replace(/\b(?:jouw|je)\b/g, 'mijn');
const stripPolite = (text: string) => text.replace(POLITE_END, '').trim();
const contentWords = (label: string) => label.split(' ').filter((w) => w.length >= 3 && !WEAK_END.has(w));
const hasWord = (text: string, word: string) => text.split(' ').includes(word);
const indentOf = (line: string) => line.match(/^\s*/)![0]!.replace(/\t/g, '    ').length;

/** Removes fenced code blocks (``` / ~~~) and 4-space indented code blocks after normalizing CRLF line endings. */
function stripCodeBlocks(text: string): string {
  const out: string[] = [];
  let fence = '', indented = false, prevBlank = true;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const blank = !line.trim();
    if (indented) {
      if (blank || indentOf(line) >= 4) continue;
      indented = false;
    }
    const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!fence && m) { fence = m[1]!; prevBlank = false; continue; }
    if (fence) {
      if (m && m[1]![0] === fence[0] && m[1]!.length >= fence.length && !m[2]!.trim()) fence = '';
      continue;
    }
    if (prevBlank && !blank && indentOf(line) >= 4) { indented = true; continue; }
    out.push(line);
    prevBlank = blank;
  }
  return out.join('\n');
}

const isButtonBase = (clean: string) => YES_LEAD.test(clean) && !ELLIPSIS.test(clean) && !isQuestion(clean) && !isNo(clean) && !NOT_YES_ALWAYS.test(clean);
const buttonTail = (clean: string) => flat(clean.replace(YES_LEAD, ''));

/** Collects offered yes-buttons, allowing "without X" / "zonder X" only when paired with a matching "with X" / "met X" button. */
function buttonsFrom(question?: Question | null): string[] {
  if (question?.kind !== 'reply') return [];
  const buttons: string[] = [], tails = new Set<string>(), deferred: { f: string; clean: string }[] = [];
  for (const c of question.choices) {
    if (!c.key.startsWith('reply:')) continue;
    for (const candidate of [c.key.slice(6), c.label]) {
      const f = flat(candidate), clean = normalize(candidate);
      if (!f || !isButtonBase(clean)) continue;
      if (WITHOUT_WORD.test(clean)) { deferred.push({ f, clean }); continue; }
      if (!buttons.includes(f)) buttons.push(f);
      tails.add(buttonTail(clean));
    }
  }
  for (const { f, clean } of deferred) {
    const positive = buttonTail(clean).replace(/\bwithout\b/g, 'with').replace(/\bzonder\b/g, 'met');
    if (tails.has(positive) && !buttons.includes(f)) buttons.push(f);
  }
  return buttons;
}

interface Block { start: number; end: number; indent: number; items: { n: string; raw: string; label: string }[] }

/** Splits top-level numbered lists into contiguous blocks, ignoring deeper-indented sub-items. */
function numberedBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let cur: Block | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) continue;
    const indent = indentOf(line);
    if (cur && indent > cur.indent) continue;
    const m = /^\s*(\d+)[.)]\s+(.+)$/.exec(line);
    if (!m) { cur = null; continue; }
    const head = m[2]!.replace(/[*_`]/g, '').split(/(?<=[.:—–])\s/)[0]!.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[.:—–]+$/, '').trim();
    if (!head) continue;
    if (!cur || (m[1] === '1' && cur.items.length)) {
      if (indent >= 4) continue;
      cur = { start: i, end: i, indent, items: [] };
      blocks.push(cur);
    }
    cur.end = i;
    cur.items.push({ n: m[1]!, raw: m[2]!, label: perspective(head) });
  }
  return blocks.filter((b) => b.items.length >= 2);
}

const headingBefore = (block: Block, lines: string[]) => lines.slice(0, block.start).findLast((l) => l.trim()) ?? '';
const isChoiceHeading = (line: string) => HEADING_CHOICE.test(line) && !HEADING_CHANGE.test(line);

function distinctiveWords(item: Block['items'][number], all: Block['items']): string[] {
  return contentWords(item.label).filter((w) => !GENERIC_WORDS.has(w) && all.filter((o) => contentWords(o.label).includes(w)).length === 1);
}

/** Whether a closing sentence contrasts two distinct items from the block on opposite sides of "or" (or Dutch "of"). */
function contrastsItems(closing: string, items: Block['items']): boolean {
  const flatClosing = perspective(closing);
  const dutch = DUTCH_CUES.test(flatClosing) && !ENGLISH_CUES.test(flatClosing);
  const sep = dutch ? /\b(?:or|of)\b/g : /\bor\b/g;
  for (const m of flatClosing.matchAll(sep)) {
    const left = flatClosing.slice(0, m.index!), right = flatClosing.slice(m.index! + m[0].length);
    const onLeft = items.filter((it) => distinctiveWords(it, items).some((w) => hasWord(left, w)));
    const onRight = items.filter((it) => distinctiveWords(it, items).some((w) => hasWord(right, w)));
    if (onLeft.some((a) => onRight.some((b) => a.n !== b.n))) return true;
  }
  return false;
}

function closingAfter(block: Block, lines: string[]): string {
  const after = lines.slice(block.end + 1).join('\n').replace(NON_CHOICE_OR, '');
  const needed = after.toLowerCase().lastIndexOf('needed from you:');
  return needed >= 0 ? after.slice(needed + 'needed from you:'.length) : after.split('\n').filter((l) => l.trim()).at(-1) ?? '';
}

function hasDirectChoice(block: Block, lines: string[], closing: string, buttons: string[]): boolean {
  if (block.items.some((it) => ITEM_ADVICE.test(it.raw))) return true;
  if (block.items.filter((it) => ITEM_OPTION.test(it.raw)).length >= 2) return true;
  if (isChoiceHeading(headingBefore(block, lines))) return true;
  if (contrastsItems(closing, block.items)) return true;
  return buttons.length >= 2 && block.items.filter((it) => buttons.some((b) => distinctiveWords(it, block.items).some((w) => hasWord(b, w)))).length >= 2;
}

function hasClosingChoice(block: Block, lines: string[], closing: string, question?: Question | null, buttons: string[] = []): boolean {
  if (STEP_HEADING.test(headingBefore(block, lines))) return false;
  if (CLOSING_CHOICE.test(closing)) return true;
  if (question?.kind !== 'reply') return false;
  if (question.choices.filter((c) => /^\d+$/.test(c.key)).length >= 2) return true;
  return buttons.length >= 2 && block.items.filter((it) => buttons.some((b) => hasWord(b, it.n))).length >= 2;
}

/** Reads the yes-choices that were really offered: yes-buttons on the open question and offered option lists in the plan text. */
export function offeredFrom(text?: string, question?: Question | null): Offered {
  const buttons = buttonsFrom(question);
  const lines = stripCodeBlocks(text ?? '').split('\n');
  const blocks = numberedBlocks(lines);
  if (!blocks.length) return { buttons, ways: [] };
  const closing = closingAfter(blocks.at(-1)!, lines);
  const direct = blocks.filter((b) => hasDirectChoice(b, lines, closing, buttons));
  const picked = direct.at(-1) ?? (hasClosingChoice(blocks.at(-1)!, lines, closing, question, buttons) ? blocks.at(-1) : undefined);
  return { buttons, ways: picked ? picked.items.map(({ n, label }) => ({ n, label })) : [] };
}

function wayNumber(tail: string): string | null {
  const num = /^(?:(?:with|met|to|for|voor|option|optie|choice|keuze|way|manier|nr|number|nummer|#)\s+)*#?(\d+)$/.exec(tail)?.[1];
  if (num) return num;
  const ord = /^(?:(?:with|met|to|for|voor)\s+)?(?:(?:the|de)\s+)?(first|second|third|fourth|eerste|tweede|derde|vierde)(?:\s+(?:one|option|choice|way|optie|keuze|manier))?$/.exec(tail)?.[1];
  return ord ? ORDINALS[ord] ?? null : null;
}

function matchesLabel(choice: string, label: string): boolean {
  if (!choice || !label) return false;
  if (choice === label) return true;
  const words = choice.split(' ');
  return words.length >= 2 && !WEAK_END.has(words.at(-1)!) && label.startsWith(`${choice} `);
}

function matchesWay(tail: string, label: string): boolean {
  const direct = perspective(tail);
  if (matchesLabel(direct, label)) return true;
  const stripped = perspective(tail.replace(/^(?:with|met)\s+/, ''));
  return stripped !== direct && matchesLabel(stripped, label);
}

/** Whether `text` picks one of the choices that the open plan or question actually offered. */
export function matchesOffered(text: string, offered: Offered): boolean {
  const clean = normalize(text);
  if (!clean || ELLIPSIS.test(clean) || isQuestion(clean) || isNo(clean)) return false;
  const f = flat(text), bare = stripPolite(f);
  if (offered.buttons.includes(f) || (bare && offered.buttons.includes(bare))) return true;
  if (!offered.ways.length || !YES_LEAD.test(clean)) return false;
  const tail = stripPolite(flat(clean.replace(YES_LEAD, '')));
  if (!tail) return false;
  const nr = wayNumber(tail);
  if (nr) return offered.ways.some((w) => w.n === nr);
  return offered.ways.filter((w) => matchesWay(tail, w.label)).length === 1;
}
