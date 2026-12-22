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
    if (!last.endsWith('?')) return null;
    return { kind: 'reply', id, title: last.split(/(?<=[.!?])\s+/).at(-1) ?? last, choices: [] };
  }
  const rest = clean.slice(at + 'needed from you:'.length).trim();
  const lines = rest.split('\n').map((l) => l.trim()).filter(Boolean);
  const numbered = lines.map((l) => /^(\d)[.)]\s+(.+)$/.exec(l)).filter((m) => m !== null);
  const title = (lines.find((l) => !/^\d[.)]\s/.test(l)) ?? 'Which one?').replace(/^(?:a|your) yes to (.+?)\.?$/i, 'say yes to $1?');
  const yes = approvals(rest.toLowerCase());
  // Beside a "say done", numbers are questions to answer in words, not choices to press.
  if (numbered.length > 1 && !yes.some((c) => c.key !== 'yes')) {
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

function approvals(ask: string): Choice[] {
  const push = /["“']push["”']|\bsay push\b/.test(ask);
  const done = /["“'](?:done|commit|finish it)["”']|\bsay done\b/.test(ask);
  const both: Choice[] = [];
  if (done) both.push({ key: 'done', label: 'Done, commit it', main: true });
  if (push) both.push({ key: 'push', label: 'Push it', main: !done });
  if (both.length) return both;
  return /\b(?:a|your) (?:yes|go|ok)\b|\bapprov/.test(ask) ? [{ key: 'yes', label: 'Yes, go ahead', main: true }] : [];
}
