import { join } from 'node:path';
import { helperDoes, helperIn, helperName, isKnown, type Helper, type Known, type Member, type Team } from '../shared/roles';
import { isMine, MAKER, markSays, MOST_WORDS, type MapMark, type Suggested, type Word } from '../shared/mapink';
import { kindName } from '../shared/partmap';
import type { Piece } from '../shared/rounds';
import { besidePicture, PICTURE } from './picture';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { flat, pageOfPiece, readMore } from './rounds';
import { aboutApp } from './storm';

// The agents that answer on the map of a project, on the spot that was marked. One mark is one short question to one of them.

export interface MapAsked { project: string; by: Helper; /** The agents of this project. */ team: Team; pieces: Piece[]; kinds: readonly [string, string][]; game: boolean; mark: MapMark; /** The other marks on the map. */ others: MapMark[]; /** The drawing on the map, as the person sees it. */ jpg?: Uint8Array }
export interface MapAnswer { said: Word[]; offer?: Omit<Suggested, 'by'> }
export interface MapHelpers {
  answer(asked: MapAsked, signal: AbortSignal): Promise<MapAnswer>;
  /** The maker finds a few places itself. */
  look(asked: Omit<MapAsked, 'mark' | 'by' | 'team'>, signal: AbortSignal): Promise<(MapAnswer & { on: string[] })[]>;
}

const ROLE: Record<Known, string> = {
  maker: 'You know how things get made. Read the page of each marked part first, and its code where there is any. Say what it takes, which other parts it touches, and what is smart to do first. Say it when something is much more work than it looks, or much less.',
  dreamer: 'You take it somewhere nobody expects: another rule, another feeling, a place that surprises. Be concrete, never vague, and stay inside what this project is.',
  user: 'You are the one who will use this. Say what you would do there, what is unclear, and what would make you come back to it.',
  doubter: 'You see what will be boring, unclear or too much work. Never only complain: name the weak spot, then the way out.',
  seller: 'You think about the people who don’t know this yet: who wants it, what makes them stop and look, and what you show them first. Promise only what is in the project now; what is still a plan you call a plan. Never make up numbers, reviews or users.',
};
const text = { type: 'string' } as const, many = { type: 'array', items: text } as const;
const ANSWER = { say: text, question: text, answers: many, kind: text, name: text, is: text, uses: many };
const ONE = list(ANSWER, ['say']), SOME = list({ on: many, ...ANSWER }, ['on', 'say']);

const texts = (v: unknown) => (Array.isArray(v) ? v : []).flatMap((x) => flat(words(x, 80)) || []);
/** Agents name a part by its name; here it is found by its key. */
const keysIn = (v: unknown, pieces: Piece[]) => [...new Set(texts(v).flatMap((n) => pieces.find((p) => p.key === n || p.name.toLowerCase() === n.toLowerCase())?.key ?? []))];
/** What came back, as far as it can stand on the map. A question and a new part never come together: the answer can change the part. */
export function mapAnswer(r: Record<string, unknown>, by: Helper, { pieces, kinds }: Pick<MapAsked, 'pieces' | 'kinds'>, no: readonly string[] = []): MapAnswer | null {
  const say = flat(words(r.say, MOST_WORDS)), question = flat(words(r.question, 200)), answers = texts(r.answers).slice(0, 3);
  const said: Word[] = [...(say ? [{ by, text: say }] : []), ...(question && answers.length > 1 ? [{ by, text: question, ask: answers }] : [])];
  const name = flat(words(r.name, 60)), is = flat(words(r.is, 300)), kind = words(r.kind), had = [...pieces.map((p) => p.name), ...no].some((n) => n.toLowerCase() === name.toLowerCase());
  const offer = name && is && !had && !said.some((w) => w.ask) && kinds.some(([k]) => k === kind) ? { kind, name, is, uses: keysIn(r.uses, pieces) } : undefined;
  return said.length || offer ? { said, ...(offer ? { offer } : {}) } : null;
}

const known = (project: string, p: Piece, pieces: Piece[]) => {
  const more = readMore(project, p.key), open = more.questions.filter((q) => !q.done).map((q) => q.text), uses = p.uses.flatMap((u) => pieces.find((x) => x.key === u)?.name ?? []);
  return [`## ${p.name}`, `Its page: ${pageOfPiece(project, p.key).path}`, more.is && `What it is: ${more.is}`, more.not && `Must not become: ${more.not}`, p.step && `Stage: ${p.step}`, uses.length && `Uses: ${uses.join(', ')}`, open.length && `Open questions: ${open.join(' ')}`].filter(Boolean).join('\n');
};
const theMap = ({ pieces, kinds }: Pick<MapAsked, 'pieces' | 'kinds'>) => fence('map', pieces.slice(0, 300).map((p) => `- ${p.name} (${kindName(p.kind, kinds)})${isMine(p) ? ` [${MAKER} makes this one alone]` : ''}`).join('\n') || 'Empty.');
const talk = (m: MapMark, game: boolean, team: Team) => m.said.map((w) => `${w.by === 'you' ? 'The person' : helperName(w.by, game, team)}: ${w.text}${w.ask ? ` (${w.ask.join(' / ')})` : ''}`).join('\n');
const FORM = (kinds: MapAsked['kinds']) => `- "say": what you have to say, in one to three short sentences. When they ask you to write something, such as a pitch, give that text itself.
- "question" with two or three short "answers": only when you can't go on without a choice of the person.
- Or one new part, only when something is missing that this needs: "name" (two or three plain words), "kind" (one of ${kinds.map(([k, n]) => `"${k}" (${n})`).join(', ')}), "is" (what it is, in one short sentence) and "uses" (the names of the parts it needs, exactly as they stand on the map).
Never a question and a new part together. Leave out what you don't need.`;
const MANNER = `Write in the language the person uses, in plain words for somebody who doesn't read code. Say only what you know from the project; when you guess, say that you guess. You change nothing yourself. A part that ${MAKER} makes alone you leave as it is.`;

/** What was done with the pen, so the agent knows what it can't see. */
const did = (m: MapMark, what: string) => (m.whole ? 'This is about the whole map.' : !m.on.length ? `They marked an empty spot on the map: ${what}. Something may be missing there.` : m.ring ? `They drew a circle round: ${what}.` : m.on.length === 2 && !m.line ? `They drew a line from one part to another: ${what}. Think about how the two work together.` : m.line ? `They drew something on: ${what}. When neither the drawing nor their words tell what they mean, ask.` : `They left a note on: ${what}.`);
/** `at`: the folder the picture lies in. */
export function mapPrompt({ project, by, team, pieces, kinds, game, mark, others }: MapAsked, about: string, at?: string): string {
  const of = new Map(pieces.map((p) => [p.key, p])), name = (k: string) => of.get(k)?.name, mine = (team.find((m) => m.id === by)?.after ?? []).flatMap((k) => name(k) ?? []).slice(0, 40);
  const around = others.filter((o) => o.said.some((w) => w.by === 'you')).slice(-12);
  return `You and the owner of ${game ? 'a game' : 'an app'} look at the same map of all its parts. They marked a spot, and you answer on that spot. Here you are ${helperIn(by, game, team)}. ${isKnown(by) ? ROLE[by] : `The person made up this role. What you do: ${helperDoes(by, team).replace(/[.!?]?$/, '.')}`}${mine.length ? ` You look after these parts: ${mine.join(', ')}.` : ''}
${DATA} ${by === 'maker' ? '' : 'What you need mostly stands here. '}${MANNER}

${did(mark, markSays(mark, name))}${at ? ` Read ${join(at, PICTURE)} first: it shows that piece of the map, with what they drew by hand in amber. A circle points at something, a cross takes it out, an arrow leads somewhere, and words are what they wrote.` : ''}

${[fence('said', talk(mark, game, team) || 'Nothing yet. Say what stands out about it.'), fence('marked', [...mark.on, ...mark.near].flatMap((k) => { const p = of.get(k); return p ? [known(project, p, pieces)] : []; }).join('\n\n') || 'Nothing.'), theMap({ pieces, kinds }), around.length ? fence('other_marks', around.map((o) => `- ${markSays(o, name)}: ${o.said.filter((w) => w.by === 'you').map((w) => w.text).join(' ')}`).join('\n')) : '', mark.no.length ? fence('refused', mark.no.map((n) => `- ${n}`).join('\n')) : '', fence('about', about)].filter(Boolean).join('\n\n')}
${mark.no.length ? 'The person didn’t want what was refused, so nothing like it.\n' : ''}
Give one answer:
${FORM(kinds)}`;
}
export const lookPrompt = ({ pieces, kinds, game, others }: Omit<MapAsked, 'mark' | 'by' | 'team'>, about: string) => `You and the owner of ${game ? 'a game' : 'an app'} look at the same map of all its parts. You are the maker: you know how things get made. Look over the whole map, read the pages of the parts in world/ and characters/, and leave one to three marks where it helps most: two parts that don't fit together yet, a part that others need and nobody described, or something that is clearly missing. Fewer is better, and none is fine.
${DATA} ${MANNER}

${theMap({ pieces, kinds })}

${others.length ? `${fence('marks', others.map((o) => `- ${markSays(o, (k) => pieces.find((p) => p.key === k)?.name)}: ${o.said.map((w) => w.text).join(' ')}`).join('\n'))}\nLeave out what these marks say already.\n\n` : ''}${fence('about', about)}

For each mark:
- "on": the names of the one to three parts it is about, exactly as they stand on the map.
${FORM(kinds)}`;

const MOST_LEFT = 3;
export const mapHelpers = (query: OneShot, env?: Record<string, string | undefined>): MapHelpers => {
  const how = (maxTurns: number, m?: Member['how']) => ({ model: m === 'deep' ? 'opus' : m === 'quick' ? 'haiku' : 'sonnet', ...(m === 'deep' ? { fallbackModel: 'sonnet' } : {}), maxTurns, ...(env ? { env } : {}) });
  return {
    async answer(asked, signal) {
      const about = await aboutApp(asked.project), ask = (at?: string) => readOnce(query, asked.project, mapPrompt(asked, about, at), ONE, { ...how(asked.by === 'maker' ? 20 : 8, asked.team.find((m) => m.id === asked.by)?.how), ...(at ? { additionalDirectories: [at] } : {}) }, 4, signal);
      const out = rows(await (asked.jpg ? besidePicture(asked.jpg, ask) : ask()));
      const answer = out[0] && mapAnswer(out[0], asked.by, asked, asked.mark.no);
      if (!answer) throw Error('No answer came this time. Try it again.');
      return answer;
    },
    async look(asked, signal) {
      const out = rows(await readOnce(query, asked.project, lookPrompt(asked, await aboutApp(asked.project)), SOME, how(30), 5, signal));
      return out.flatMap((r) => { const on = keysIn(r.on, asked.pieces).filter((k) => !isMine(asked.pieces.find((p) => p.key === k))).slice(0, 3), a = mapAnswer(r, 'maker', asked); return on.length && a ? [{ ...a, on }] : []; }).slice(0, MOST_LEFT);
    },
  };
};

/** Stands in for them in practice, and says that it is practice. */
export function practiceMapHelpers(pace = 1400): MapHelpers {
  const rest = (signal: AbortSignal) => new Promise<void>((ok, no) => { const t = setTimeout(ok, pace); signal.addEventListener('abort', () => { clearTimeout(t); no(Error('Stopped.')); }); });
  const says: Record<Known, string> = { maker: 'the maker says here what it takes, and which parts it touches.', dreamer: 'the dreamer says here where else this could go.', user: 'here you read how it feels to use this.', doubter: 'the doubter says here what goes wrong, and a way out.', seller: 'the salesperson says here who wants this, and why.' };
  return {
    async answer({ by, team, mark, pieces, kinds }, signal) {
      await rest(signal);
      const say = { by, text: `This is practice: ${isKnown(by) ? says[by] : `${helperName(by, false, team)} answers here, by what you wrote that it does.`}` }, asked = mark.said.some((w) => w.ask), name = 'A practice part';
      if (by !== 'maker') return { said: [say] };
      if (!asked && mark.on.length) return { said: [say, { by, text: 'How big should it be for now?', ask: ['As small as possible', 'The whole thing'] }] };
      const free = ![...pieces.map((p) => p.name), ...mark.no].includes(name);
      return { said: [say], ...(free ? { offer: { kind: kinds[0]![0], name, is: 'It shows how a suggested part looks.', uses: mark.on.slice(0, 1) } } : {}) };
    },
    async look({ pieces }, signal) { await rest(signal); const p = pieces.find((x) => !isMine(x)); return p ? [{ on: [p.key], said: [{ by: 'maker', text: 'This is practice: the maker leaves a mark where it sees something.' }] }] : []; },
  };
}
