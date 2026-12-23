import type { Choice, Question } from '../shared/types';

const plain = (s: string) => s.replace(/[*_`]/g, '').replace(/^>\s?/gm, '').trim();

/**
 * The question at the end of a turn. Cairvio's skills close with "Needed from you:", so that line leads;
 * without it, a closing question counts. The buttons only ever send words the person could have typed.
 */
export function askFrom(text: string, id: string): Question | null {
  const clean = plain(text);
  const at = clean.toLowerCase().lastIndexOf('needed from you:');
  if (at < 0) {
    const last = clean.split('\n').filter(Boolean).at(-1) ?? '';
    const title = last.split(/(?<=[.!?])\s+/).at(-1) ?? last;
    if (last.endsWith('?')) return { kind: 'reply', id, title, choices: approvals(title.toLowerCase()) };
    // "Reply "commit" to go ahead." asks as well, without a question mark
    return /^(?:just |please |then )*(?:say|reply|type|answer)\b.*["“'](?:yes|go|ok|go ahead|done|commit|finish it|push)["”']/i.test(title) ? { kind: 'reply', id, title, choices: approvals(title.toLowerCase()) } : null;
  }
  const rest = clean.slice(at + 'needed from you:'.length).trim();
  const lines = rest.split('\n').map((l) => l.trim()).filter(Boolean);
  const numbered = lines.map((l) => /^(\d)[.)]\s+(.+)$/.exec(l)).filter((m) => m !== null);
  const intro = lines.find((l) => !/^\d[.)]\s/.test(l));
  // numbered questions and requests are answered in words, so they are no choices to press
  const open = numbered.some((m) => /\?$/.test(m[2]!) || /^(?:say|tell|send|give|look|check|open|answer|let me know)\b/i.test(m[2]!));
  const title = (intro ?? (numbered.length > 1 ? (open ? `${numbered.length} things need your answer` : 'Which one?') : numbered[0]?.[2] ?? 'Your answer')).replace(/^(?:a|your) yes to (.+?)\.?$/i, 'say yes to $1?');
  const asked = rest.toLowerCase();
  const yes = approvals(asked).filter((c) => c.key !== 'yes' || numbered.length < 2);
  // Beside a "say done", numbers are questions to answer in words, not choices to press.
  if (numbered.length > 1 && !open && !yes.length) {
    const choices = numbered.map((m, i): Choice => ({ key: m[1]!, label: m[2]!, main: i === 0 }));
    return { kind: 'reply', id, title, choices };
  }
  return { kind: 'reply', id, title: title[0]!.toUpperCase() + title.slice(1), choices: yes };
}

/** The text without its closing "Needed from you:" part, which stands above the chat as the question. */
export function withoutAsk(text: string): string {
  const at = [...text.matchAll(/^[>*_\s]*needed from you\b/gim)].at(-1);
  return at ? text.slice(0, at.index).replace(/[>\s]+$/, '') : text;
}

/** "Shall I go ahead?" and the like: a yes answers it. With an "or" in it, a yes says nothing. */
const YES_NO = /(?:^(?:try|start|fix|build|make|add|keep|use|go on|continue|go ahead)|(?:^|[\s,(])(?:shall i|should i|may i|can i|do you want me to|want me to|would you like me to|ok(?:ay)? (?:to|if i)|ready for me to|are you ok(?:ay)? with|do you agree|does (?:this|that|the plan) (?:look|sound|work)|(?:is|are) (?:this|that|these|the plan) (?:ok|okay|good|fine|right)|(?:look|sound)s? (?:good|right|ok|okay)))\b[^?]*\?/;
function yesNo(ask: string): string | null {
  const found = YES_NO.exec(ask);
  if (!found || /\bor\b(?! not\b)/.test(found[0]) || (ask.match(/\?/g)?.length ?? 0) !== 1) return null;
  // "Which one shall I build?" wants another answer
  return /\b(?:which|what|how|where|when|who|whose|why)\b[^.!?\n]*$/.test(ask.slice(0, found.index)) ? null : found[0];
}

/** A plain yes, and nothing more: "yes, but smaller" is not one. */
export const plainYes = (text: string) => /^(?:yes|yes please|ok|okay|go|go ahead|yes,? go ahead|do it|yes,? do it)[.!]*$/i.test(text.trim());

/** Whether a closing question asks for a yes to build what stands above it, instead of to something small on the way. */
export function asksToBuild(text: string): boolean {
  const ask = askFrom(text, '');
  if (!ask || ask.kind !== 'reply' || !ask.choices.some((c) => c.key === 'yes')) return false;
  const clean = plain(text);
  const at = clean.toLowerCase().lastIndexOf('needed from you:');
  const words = (at < 0 ? ask.title : clean.slice(at + 'needed from you:'.length)).toLowerCase();
  if (ASKED_FOR.test(words)) return true;
  const above = at < 0 ? clean.slice(0, clean.lastIndexOf(ask.title)) : clean.slice(0, at);
  return above.trim().length > 60 && /\b(?:go ahead|build|implement|plan|start(?! (?:by|with))|(?:make|do|apply) (?:it|this|that|these|the|those)\b)/.test(words);
}

const ASKED_FOR = /\b(?:a|your) (?:yes|go|ok)\b|\bapprov/;
function approvals(ask: string): Choice[] {
  const q = yesNo(ask);
  // The agent may only commit or push after those very words, so a yes to that question sends them. "Shall I build it and then commit?" is about building.
  const first = /\b(?:i|me to|okay to|ok to)\s+(?:(?:now|also|then|go ahead and)\s+)*(commit|push)\b/.exec(q ?? '')?.[1];
  const push = /["“']push["”']|\bsay push\b/.test(ask) || first === 'push' || (first === 'commit' && /\bpush\b/.test(q!));
  const done = /["“'](?:done|commit|finish it)["”']|\bsay done\b/.test(ask) || first === 'commit';
  const both: Choice[] = [];
  if (done) both.push({ key: 'done', label: 'Done, commit it', main: true });
  if (push) both.push({ key: 'push', label: 'Push it', main: !done });
  if (both.length) return both;
  return q !== null || ASKED_FOR.test(ask) || /["“'](?:yes|go|ok|go ahead)["”']/.test(ask) ? [{ key: 'yes', label: 'Yes, go ahead', main: true }] : [];
}
