import type { Drawing, About, Start, Version } from './types';

/** What a new project is asked: about the person and the app, never about technology. */
export const QUESTIONS: { id: About; ask: string; why: string; choices: [key: string, label: string][] }[] = [
  { id: 'who', ask: 'Who uses it?', why: 'This decides where things are kept.', choices: [['me', 'Only me'], ['house', 'Our house'], ['anyone', 'Anyone who signs up']] },
  { id: 'where', ask: 'Where do you use it most?', why: 'This decides the first screen we draw.', choices: [['phone', 'On a phone'], ['computer', 'At a computer'], ['both', 'Both']] },
  { id: 'offline', ask: 'Must it work without internet?', why: 'Easy to build in now, hard to add later.', choices: [['yes', 'Yes, and catch up later'], ['no', 'Not needed']] },
  { id: 'first', ask: 'What must it do first?', why: 'The rest can wait for later sessions.', choices: [] },
];
export const UNSURE = 'unsure';

/** What is taken when the person isn't sure: the choice that is easiest to change afterwards. */
const TAKEN = { who: 'house', where: 'both', offline: 'no' } as const;
export const answerOf = (s: Start, q: 'who' | 'where' | 'offline') => { const a = s.answers[q]; return a === UNSURE ? TAKEN[q] : a; };
export const firstOf = (s: Start) => { const a = s.answers.first; return a === UNSURE ? s.wishes?.[0]?.label ?? 'The first screen' : a; };
export const nextQuestion = (s: Start) => QUESTIONS.find((q) => s.answers[q.id] === undefined);
export function said(s: Start, q: About): string {
  const a = s.answers[q];
  return a === UNSURE ? 'Not sure yet' : QUESTIONS.find((x) => x.id === q)!.choices.find(([key]) => key === a)?.[1] ?? a ?? '';
}

export type Place = 'screens' | 'rules' | 'data' | 'people' | 'copy';
export interface Piece { id: Place; name: string; does: string; /** The parts it uses. */ uses: Place[] }

/** How the app fits together, as far as the answers tell. The picture and the page about it are both made from this. */
export function piecesOf(s: Start): Piece[] {
  const [who, where] = [answerOf(s, 'who'), answerOf(s, 'where')];
  const first = firstOf(s);
  const wish = s.wishes?.find((w) => w.label === first);
  const alone = who === 'me';
  const all: (Piece | false | undefined | '')[] = [
    where && { id: 'screens', name: { phone: 'Phone screens', computer: 'Computer screens', both: 'Phone and computer' }[where]!, does: 'what you see', uses: ['rules', 'copy'] },
    first && { id: 'rules', name: wish?.part ?? 'The rules', does: wish?.does ?? 'what the app decides', uses: ['data'] },
    who && { id: 'data', name: alone ? 'On your device' : 'Shared storage', does: alone ? 'nothing leaves it' : 'the same for everyone', uses: [] },
    who && !alone && { id: 'people', name: who === 'anyone' ? 'Accounts' : 'House code', does: 'who is who', uses: ['data'] },
    // what is kept on the device already works without internet
    answerOf(s, 'offline') === 'yes' && !alone && { id: 'copy', name: 'Offline copy', does: 'catches up later', uses: ['data'] },
  ];
  const here = all.filter((p): p is Piece => !!p);
  return here.map((p) => ({ ...p, uses: p.uses.filter((u) => here.some((x) => x.id === u)) }));
}

/** A folder name from the name of the app. */
export const folderFor = (name: string) => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

/** A version and what became of it, oldest first: every change to it, and every change to one of those. `after`: only rounds from there on count. */
export function lineOf(d: Drawing, id: string, after = 0): Version[] {
  const first = d.rounds.flatMap((r) => r.versions).find((v) => v.id === id);
  if (!first) return [];
  const line = [first];
  for (const r of d.rounds.slice(after)) {
    const v = r.versions[0];
    if (!r.three && v && r.from && line.some((x) => x.id === r.from)) line.push(v);
  }
  return line;
}
/** The version the project gets: the look the person picked, or what it became when they changed it in the studio afterwards. A change to another look doesn't count: that one was only looked at. */
export const chosen = (s: Start, d: Drawing): Version | undefined => (s.picked ? lineOf(d, s.picked.version, s.picked.rounds).at(-1) : undefined);
