import type { Offered, Question } from '../shared/types';
import { ELLIPSIS, YES_LEAD, flat, isNo, isQuestion, normalize } from './own-words';

export type { Offered };

const NOT_YES_BUTTON = /\b(?:but|maar|except|behalve|instead|in\s+plaats\s+van|liever|unless|tenzij|if|als|mits|before|voordat|after|until|till|without|zonder|only|alleen|just\s+(?:the|step|part|one|\d)|skip|omit|exclude|drop|remove|delete|leave\s+out|change|adjust|edit|tweak|modify|alter|revise|rework|shorten|simplify|split|update\s+(?:the\s+|this\s+)?plan|verander\w*|wijzig\w*|aanpas\w*|pas\b[^.,;\n]*\baan|sla\b[^.,;\n]*\bover|laat\b[^.,;\n]*\bweg|verwijder\w*|schrap\w*|anders|not\b|niet\b|step\s+\d|stap\s+\d|\b(?:step|stap|part|deel)\b|eerst\b|(?<!\bthe\s+)first\b(?!\s+(?:one|option|way|choice)\b))/;
const ORDINALS: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4', eerste: '1', tweede: '2', derde: '3', vierde: '4' };
const WEAK_END = new Set(['the', 'a', 'an', 'my', 'your', 'our', 'this', 'that', 'in', 'on', 'at', 'to', 'for', 'with', 'of', 'de', 'het', 'een', 'mijn', 'jouw', 'je', 'dit', 'dat', 'op', 'voor', 'met', 'van']);
const POLITE_END = /(?:\s+(?:please|thanks|thank\s+you|thx|ty|graag|alsjeblieft|alstublieft|aub|bedankt|dank\s+je\s+wel|dankjewel|dank\s+je|dank\s+u|dank|hoor))+$/;

const ITEM_CHOICE = /\((?:my\s+advice|recommended|preferred|default|mijn\s+advies|aanbevolen|voorkeur|standaard)\)|\b(?:option|choice|way|approach|optie|keuze|manier|aanpak)\s+(?:\d|[a-d]\b)/i;
const HEADING_CHOICE = /^(?:\s*[*_#-]*\s*)?(?:which\s+(?!files?\b|parts?\b|lines?\b|tests?\b|functions?\b|components?\b|modules?\b|folders?\b)|(?:two|three|four|\d+)\s+(?:ways|options|choices|approaches|manieren|opties|keuzes)\b|(?:your\s+)?(?:options|choices|alternatives|opties|keuzes|alternatieven)\s*[*_]*[:?]?$|(?:pick|choose|kies)\s+(?:one|between|from|which|een|tussen|uit)\b|welke\s+(?!bestanden\b|onderdelen\b|regels\b|tests?\b))/i;
const CLOSING_CHOICE = /\b(?:1\s*(?:or|of|\/)\s*2|which\s+(?:one|way|option|choice|approach|version|style|theme|place|food|model|mode|look)|choose\s+(?:one|between|which|option|way)|pick\s+(?:one|between|which|option|way|1)|prefer|your\s+choice|welke(?:\s+(?:optie|keuze|manier|versie|wil))?|kies\s+(?:een|tussen|uit|welke|1)|voorkeur)\b|["“']yes,?\s+(?:with|to|for|met)\s+\d["”']/i;
const NON_CHOICE_OR = /\b(?:or\s+(?:tell\s+me|let\s+me\s+know|say|what\s+you\s+want|change|adjust|not\b|no\b|stop\b)|of\s+(?:zeg|vertel|laat\s+weten|verander|niet\b|nee\b))[^.\n]*/gi;

const perspective = (text: string) => flat(text).replace(/\byour\b/g, 'my').replace(/\b(?:jouw|je)\b/g, 'mijn');
const stripPolite = (text: string) => text.replace(POLITE_END, '').trim();
const contentWords = (label: string) => label.split(' ').filter((w) => w.length >= 3 && !WEAK_END.has(w));

/** Removes fenced code blocks (``` or ~~~) so numbered lines inside code examples are never read as choices. */
function stripCodeFences(text: string): string {
  const out: string[] = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!fence && m) { fence = m[1]!; continue; }
    if (fence && m && m[1]![0] === fence[0] && m[1]!.length >= fence.length && !m[2]!.trim()) { fence = ''; continue; }
    if (!fence) out.push(line);
  }
  return out.join('\n');
}

const isYesButton = (text: string) => {
  const clean = normalize(text);
  return YES_LEAD.test(clean) && !ELLIPSIS.test(clean) && !isQuestion(clean) && !isNo(clean) && !NOT_YES_BUTTON.test(clean);
};

interface Block { start: number; end: number; items: { n: string; raw: string; label: string }[] }

/** Splits numbered lists into contiguous blocks so a step list and an options list stay separate. */
function numberedBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let cur: Block | null = null;
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*(\d+)[.)]\s+(.+)$/.exec(lines[i]!);
    if (!m) { if (lines[i]!.trim() && !/^\s+/.test(lines[i]!)) cur = null; continue; }
    const head = m[2]!.replace(/[*_`]/g, '').split(/(?<=[.:—–])\s/)[0]!.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[.:—–]+$/, '').trim();
    if (!head) continue;
    if (!cur || (m[1] === '1' && cur.items.length)) { cur = { start: i, end: i, items: [] }; blocks.push(cur); }
    cur.end = i;
    cur.items.push({ n: m[1]!, raw: m[2]!, label: perspective(head) });
  }
  return blocks.filter((b) => b.items.length >= 2);
}

const hasWord = (text: string, word: string) => text.split(' ').includes(word);

/** Whether a closing sentence contrasts two items from the block on opposite sides of "or" / "of". */
function contrastsItems(closing: string, items: Block['items']): boolean {
  const flatClosing = perspective(closing);
  for (const m of flatClosing.matchAll(/\b(?:or|of)\b/g)) {
    const left = flatClosing.slice(0, m.index!), right = flatClosing.slice(m.index! + m[0].length);
    const onLeft = items.filter((it) => contentWords(it.label).some((w) => hasWord(left, w)));
    const onRight = items.filter((it) => contentWords(it.label).some((w) => hasWord(right, w)));
    if (onLeft.some((a) => onRight.some((b) => a.n !== b.n))) return true;
  }
  return false;
}

/** Whether a numbered block genuinely offers mutually exclusive options rather than sequential plan steps. */
function isOfferedBlock(block: Block, lines: string[], question?: Question | null, buttons: string[] = []): boolean {
  if (block.items.some((it) => ITEM_CHOICE.test(it.raw))) return true;
  const heading = lines.slice(0, block.start).findLast((l) => l.trim()) ?? '';
  if (HEADING_CHOICE.test(heading)) return true;
  const after = lines.slice(block.end + 1).join('\n').replace(NON_CHOICE_OR, '');
  const needed = after.toLowerCase().lastIndexOf('needed from you:');
  const closing = needed >= 0 ? after.slice(needed + 'needed from you:'.length) : after.split('\n').filter((l) => l.trim()).at(-1) ?? '';
  if (CLOSING_CHOICE.test(closing) || contrastsItems(closing, block.items)) return true;
  if (question?.kind === 'reply') {
    if (question.choices.filter((c) => /^\d+$/.test(c.key)).length >= 2) return true;
    if (buttons.length >= 2 && block.items.filter((it) => buttons.some((b) => hasWord(b, it.n) || contentWords(it.label).some((w) => hasWord(b, w)))).length >= 2) return true;
  }
  return false;
}

/** Reads the yes-choices that were really offered: yes-buttons on the open question and offered option lists in the plan text. */
export function offeredFrom(text?: string, question?: Question | null): Offered {
  const buttons: string[] = [];
  if (question?.kind === 'reply') {
    for (const c of question.choices) {
      if (!c.key.startsWith('reply:')) continue;
      for (const candidate of [c.key.slice(6), c.label]) {
        const f = flat(candidate);
        if (f && isYesButton(candidate) && !buttons.includes(f)) buttons.push(f);
      }
    }
  }
  const lines = stripCodeFences(text ?? '').split('\n');
  const picked = numberedBlocks(lines).findLast((b) => isOfferedBlock(b, lines, question, buttons));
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
  return offered.ways.some((w) => matchesWay(tail, w.label));
}
