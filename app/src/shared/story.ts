import type { About, Did, Drawing, Round, Start } from './types';
import { KIND, QUESTIONS, questionsOf, UNSURE } from './starting';

/**
 * What happened in the start of a project, oldest first: what the person said and did, and what was drawn for it. Something new
 * always comes under it, so nothing that was there goes away.
 */
export type Beat = { id: string; at: number } & (
  /** Their words. `lost`: nothing was drawn for it, and why. */
  | { kind: 'said'; text: string; lost?: string }
  /** Something they asked. Without an answer yet it is being looked at. */
  | { kind: 'question'; text: string; answer?: string }
  /** One quiet line. `open`: the version it is about. */
  | { kind: 'did'; text: string; open?: string }
  /** Three looks beside each other. `nth`: which three, from 0. */
  | { kind: 'looks'; round: Round; nth: number }
  | { kind: 'change'; round: Round }
);

const asked = (s: Start, q: string | undefined) => [KIND, ...questionsOf(s), ...QUESTIONS].find((x) => x.id === q);
const label = (s: Start, q: About, key: string) => (key === UNSURE ? 'Not sure yet' : asked(s, q)?.choices.find(([k]) => k === key)?.[1] ?? key);
const of = (s: Start, ...kinds: Did['kind'][]) => (s.past ?? []).filter((p) => kinds.includes(p.kind));

/** The first sentence, and what was added to the idea after it. */
export function wordsOf(s: Start): string[] {
  const more = of(s, 'words').map((p) => p.text), tail = more.map((m) => `\n${m}`).join('');
  return tail && s.words.endsWith(tail) ? [s.words.slice(0, -tail.length), ...more] : [s.words];
}
/** The answers and the lines of the brief that were changed later, each in a quiet line. */
export const answersChanged = (s: Start) => of(s, 'answer').map((p) => ({ id: p.id, text: `${asked(s, p.about)?.ask ?? ''} You changed “${label(s, p.about as About, p.was ?? '')}” to “${label(s, p.about as About, p.text)}”` }));
export const briefChanged = (s: Start) => of(s, 'brief').map((p) => ({ id: p.id, text: `You changed “${p.was}”` }));

/** What was said about the looks before Cairvio kept this history: it stands together in one text. */
export const saidBefore = (s: Start): string => (s.past ? '' : s.look ?? '');

export function storyOf(s: Start, d: Drawing | null): Beat[] {
  const rounds = d?.rounds ?? [], out: Beat[] = [];
  const versions = rounds.flatMap((r) => r.versions.map((v) => ({ v, r })));
  const nameOf = (id?: string) => {
    const x = versions.find(({ v }) => v.id === id);
    return !x ? 'a look' : x.r.from && !x.r.three ? `${x.v.name}, with “${short(x.r.asked)}”` : x.v.name;
  };
  // a round from before this history has no time of its own: it stands right after the one before it
  let at = 0, nth = 0;
  const times = new Map<string, number>();
  const three = rounds.filter((r) => r.three && !r.from), old = saidBefore(s);
  for (const r of rounds) {
    at = r.at ?? at + 1;
    times.set(r.id, at);
    const known = of(s, 'asked', 'others').some((p) => p.round === r.id);
    if (r.three && !r.from) {
      if (old && r === three.at(-1)) out.push({ id: 'before', at, kind: 'said', text: old });
      out.push({ id: r.id, at, kind: 'looks', round: r, nth: nth++ });
    } else if (r.three) out.push({ id: r.id, at, kind: 'did', text: `You asked for three more like ${nameOf(r.from)}`, ...(r.versions[0] ? { open: r.versions[0].id } : {}) });
    else {
      if (!known && !r.better) out.push({ id: `${r.id} said`, at, kind: 'said', text: r.said?.length ? r.said.map((a) => (a.part ? `At ${a.part}: ${a.text}` : a.text)).join('\n') : r.asked });
      out.push({ id: r.id, at, kind: 'change', round: r });
    }
    for (const v of r.versions) if (v.hand) out.push({ id: `${v.id} hand`, at: v.hand.at, kind: 'did', text: `You changed ${nameOf(v.id)} by hand${v.hand.times > 1 ? `, ${v.hand.times} times` : ''}`, open: v.id });
  }
  for (const p of s.past ?? []) {
    // what was asked stands right above what was drawn for it
    const drawn = p.round ? times.get(p.round) : undefined;
    const base = { id: p.id, at: drawn === undefined ? p.at : drawn - 0.5 };
    if (p.kind === 'asked' || (p.kind === 'others' && p.text)) {
      const gone = p.round && d && !rounds.some((r) => r.id === p.round);
      out.push({ ...base, kind: 'said', text: p.text, ...(gone ? { lost: p.joined || (p.look && three.some((r) => times.get(r.id)! > p.at)) ? 'Taken along with what you said next' : 'Nothing was drawn for this' } : {}) });
    } else if (p.kind === 'question') out.push({ ...base, kind: 'question', text: p.text, ...(p.answer ? { answer: p.answer } : {}) });
    else if (p.kind === 'others') out.push({ ...base, kind: 'did', text: 'You asked for three other looks' });
    else if (p.kind === 'picked') out.push({ ...base, kind: 'did', text: `You picked ${nameOf(p.version)}`, ...(p.version ? { open: p.version } : {}) });
    else if (p.kind === 'yes') out.push({ ...base, kind: 'did', text: `You said yes to ${nameOf(p.version)} as the start` });
  }
  return out.map((b, i) => ({ b, i })).sort((a, b) => a.b.at - b.b.at || a.i - b.i).map(({ b }) => b);
}
const short = (text: string) => { const line = text.replace(/\s+/g, ' ').trim(); return line.length > 60 ? `${line.slice(0, 58).trimEnd()}…` : line; };
