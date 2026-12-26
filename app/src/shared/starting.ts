import type { Drawing, About, Round, SessionInfo, Start, Version } from './types';

/** Said to the agent with every look that was picked before the work began. A plan that comes after it needs no three others. */
export const NO_OTHERS = 'so no other versions of it first.';

/** What a new project is asked: about the person and the app, never about technology. */
export const QUESTIONS: { id: About; ask: string; why: string; choices: [key: string, label: string][] }[] = [
  { id: 'who', ask: 'Who uses it?', why: 'This decides where things are kept.', choices: [['me', 'Only me'], ['house', 'Our house'], ['anyone', 'Anyone who signs up']] },
  { id: 'where', ask: 'Where do you use it most?', why: 'This decides the first screen we draw.', choices: [['phone', 'On a phone'], ['computer', 'At a computer'], ['both', 'Both']] },
  { id: 'offline', ask: 'Must it work without internet?', why: 'Easy to build in now, hard to add later.', choices: [['yes', 'Yes, and catch up later'], ['no', 'Not needed']] },
  { id: 'first', ask: 'What do you want to try first?', why: 'Pick as many as you like. The rest is kept as ideas for later.', choices: [] },
];
export const UNSURE = 'unsure';

/** What is taken when the person isn't sure: the choice that is easiest to change afterwards. */
const TAKEN = { who: 'house', where: 'both', offline: 'no' } as const;
/** Whether the person asks for a game made in Godot, and not for something about Godot. */
export const isGodotIdea = (words: string) => /\b(?:in|with|using) godot\b(?! (?:plugins?|add-?ons?))|\bgodot[ -](?:\w+ )?game\b/i.test(words);
/** Whether the person asks for a game to play, and not for an app about games. */
export const isGameIdea = (words: string) => isGodotIdea(words) || (/\b(?:game|platformer|roguelike|shooter|spelletje)\b/i.test(words) && !/\b(?:apps?|website|site|tracker|planner|tracks?|keeps? score|scores? of|results|game[ -](?:nights?|shop|store|library|club|collection))\b/i.test(words));
// a game is played alone unless somebody says otherwise, and needs no code for the house
export const answerOf = (s: Start, q: 'who' | 'where' | 'offline') => { const a = s.answers[q]; return a !== UNSURE ? a : q === 'who' && isGameIdea(s.words) ? 'me' : TAKEN[q]; };
/** Whether the person says that the app itself keeps nothing. “It saves nothing to a server” says only where. */
export const keepsNothing = (s: Pick<Start, 'words'>) => /\b(?:(?:keep|save|store|remember)s? nothing|nothing (?:is|gets|has to be|needs to be) (?:kept|saved|stored|remembered)|(?:does ?n[o’']t|do ?n[o’']t|does not|do not|never|without|no need to) (?:keep|sav|stor|remember)(?:e|ing)? (?:anything|any data))\b(?! (?:on|to|in|at|online|about|from|except|but)\b)/i.test(s.words);
/** Each thing they picked to try first stands on a line of its own in the answer. */
export const firstsSaid = (all: string[]) => all.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
export const firstsOf = (s: Start): string[] => { const a = s.answers.first; return a === undefined ? [] : a === UNSURE ? [s.wishes?.[0]?.label ?? 'The first screen'] : a.split('\n').filter(Boolean); };
export const firstOf = (s: Start) => (s.answers.first === undefined ? undefined : firstsOf(s).join(', '));
/** What they could have picked and didn't. */
export const laterOf = (s: Start) => (s.wishes ?? []).filter((w) => !firstsOf(s).includes(w.label));
export const nextQuestion = (s: Start) => QUESTIONS.find((q) => s.answers[q.id] === undefined);
export function said(s: Start, q: About): string {
  const a = s.answers[q];
  return a === UNSURE ? 'Not sure yet' : QUESTIONS.find((x) => x.id === q)!.choices.find(([key]) => key === a)?.[1] ?? a?.replaceAll('\n', ', ') ?? '';
}

export type Place = 'screens' | 'rules' | 'data' | 'people' | 'copy';
export interface Piece { id: Place; name: string; does: string; /** The parts it uses. */ uses: Place[] }

/** As much as fits in a box of the picture. */
const short = (t: string) => (t.length > 28 ? `${t.slice(0, 27).replace(/[\s,]+\S*$/, '')} …` : t);
/** How the app fits together, as far as the answers tell. The picture and the page about it are both made from this. */
export function piecesOf(s: Start): Piece[] {
  const [who, where] = [answerOf(s, 'who'), answerOf(s, 'where')];
  const first = firstOf(s);
  const wishes = (s.wishes ?? []).filter((w) => firstsOf(s).includes(w.label)), wish = wishes[0];
  // a larger idea has parts of its own (engine/areas.ts), and more than one thing to try first is more than one part
  const areas = s.weighed?.areas;
  const parts = areas?.length ? areas.map((a) => a.name) : wishes.length > 1 ? wishes.map((w) => w.part) : [];
  const alone = who === 'me';
  // a game keeps its own things on each device, but what somebody writes down on one is wanted on the other
  // then there is no place where things stay, and nobody has to say who they are for it
  const keeps = !keepsNothing(s);
  const onDevice = alone && (where !== 'both' || isGameIdea(s.words));
  const all: (Piece | false | undefined | '')[] = [
    where && { id: 'screens', name: { phone: 'Phone screens', computer: 'Computer screens', both: 'Phone and computer' }[where]!, does: 'what you see', uses: ['rules', 'copy'] },
    first && { id: 'rules', name: parts.length ? `${parts.length} parts` : wish?.part ?? 'The rules', does: parts.length ? short(parts.join(', ')) : wish?.does ?? 'what the app decides', uses: ['data'] },
    // whether something also comes from or goes to another program isn't known here, so it isn't promised either
    who && keeps && { id: 'data', name: !alone ? 'Shared storage' : onDevice ? 'On your device' : 'Your own storage', does: !alone ? 'the same for everyone' : onDevice ? 'keeps what you put in' : 'the same on both', uses: [] },
    who && !alone && (keeps || who === 'anyone') && { id: 'people', name: who === 'anyone' ? 'Accounts' : 'House code', does: 'who is who', uses: ['data'] },
    // what is kept on the device already works without internet
    answerOf(s, 'offline') === 'yes' && !onDevice && keeps && { id: 'copy', name: 'Offline copy', does: 'catches up later', uses: ['data'] },
  ];
  const here = all.filter((p): p is Piece => !!p);
  return here.map((p) => ({ ...p, uses: p.uses.filter((u) => here.some((x) => x.id === u)) }));
}

/** A folder name from the name of the app. */
export const folderFor = (name: string) => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

/** The drawn rounds that were made from a version, and from what came of those, oldest first: one version for a change, or three others. */
export function madeFrom(d: Drawing, id: string): Round[] {
  const line = new Set([id]), out: Round[] = [];
  for (const r of d.rounds) {
    if (!r.from || !line.has(r.from) || !r.versions.length) continue;
    for (const v of r.versions) line.add(v.id);
    out.push(r);
  }
  return out;
}
/** Only the changes of those. */
export const changesOf = (d: Drawing, id: string): Round[] => madeFrom(d, id).filter((r) => !r.three);
/** The version the project gets: the one the person picked, with what they asked to change on the page it stands on. A change that was tried up close only counts once it is picked. */
export function chosen(s: Start, d: Drawing): Version | undefined {
  let now = d.rounds.flatMap((r) => r.versions).find((v) => v.id === s.picked?.version);
  for (const r of d.rounds) if (now && r.versions[0] && r.from === now.id && s.picked?.asked?.includes(r.id)) now = r.versions[0];
  return now;
}
/** The starts, where one whose project had work saved is done: its first cards are no news anymore, whichever talk that work came from. */
export const pastStart = (starts: Start[], all: SessionInfo[]): Start[] => starts.map((s) => (!s.done && s.path && all.some((x) => x.project === s.path && !x.first && !x.spike && x.stages.includes('commit')) ? { ...s, done: true } : s));
