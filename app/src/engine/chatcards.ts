import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { ChatBlock, ChatCard, ChatOption } from '../shared/types';
import { words } from './reader';
import { holdsHome, holdsKey } from './scripts';
import { alikeName } from './wanted';

// An agent builds a card for the chat out of Cairvio's own blocks, and Cairvio draws it. It writes the card in a file of its session,
// so every agent can. The file holds words and names of files beside it: pictures, and small working versions that run closed off (piece-page.ts). What the button does is Cairvio's own, from a list of
// two: it puts the card on the board, or it sends what the person picked and typed. Neither can stand for a yes to a commit or a push.

/** The file an agent writes them in, in the folder of its session. */
export const CARDS_FILE = 'cards.json';
/** More than this at once is a page, not a card. */
const MOST_CARDS = 3, MOST_BLOCKS = 8, MOST_OPTIONS = 6, MOST_POINTS = 6;
const LARGE = 40_000, LARGE_PICTURE = 5_000_000;
const PICTURE = /^[\w][\w.-]{0,80}\.(png|jpe?g|webp)$/i, PIECE = /^[\w][\w.-]{0,80}\.[jt]sx?$/i;

/** Whether an agent may write this one down without a question: it only ever runs closed off. */
export const isPiece = (name: string) => PIECE.test(name);
/** The command an agent tries a working version with. Without one it isn't told that it can make them. */
let tryPiece = '';
export const piecesWith = (command: string) => { tryPiece = command; };
const piecesHint = () => `
- An option can hold a small working version instead of a picture: "try": "hold.tsx", a file you put in that same folder. Use it only when they have to feel the difference, such as a movement, a slider or how a menu opens; for colours or a layout a picture is enough. Give every option of that question one, at most 3, that differ only in what you ask.
  - The file exports a default function that gets an empty element and shows it there: import { createRoot } from 'react-dom/client'; import { StartButton } from 'part/src/StartButton'; import 'part/src/app.css'; export default (el: HTMLElement) => createRoot(el).render(<StartButton hold />);
  - Take the real parts and styles of this project, by their path with part/ in front, so it looks like their app. Styles that a tool still has to make, like Tailwind, come from the built file. Change nothing in the project for it.
  - It fits in 320 by 240 pixels, and works with a finger, a mouse and the keys. It has no web, no files and none of their data, so make up what it shows.
  - A game engine can't run there: take pictures from the engine itself, or a small version that only shows the idea.
  - Try each one with: ${tryPiece}
    When it fails and you can't repair it, use a picture.`;

/** For an agent that starts. `board`: whether this project has one to add to. */
export const cardsHint = (file: string, board: boolean): string => `You can show the person a card in the chat, made of Cairvio's own blocks. Write ${JSON.stringify(file)} at the end of your turn, JSON, a list of at most ${MOST_CARDS} cards with at most ${MOST_BLOCKS} blocks each:
[{ "title": "Which list do you like?", "show": [{ "text": "Both hold the same routes." }, { "choose": "The list", "from": [{ "name": "With a map", "says": "You see the shape at once.", "picture": "map.png" }, { "name": "Only words", "says": "More routes fit on a phone." }], "advise": "With a map" }, { "choose": "May a fresh reviewer look at it?", "says": "The other one keeps failing.", "from": ["Yes", "No"], "advise": "Yes" }, { "ask": "What is missing?" }], "button": "answer" }]
- Blocks: "text"; "points" (at most ${MOST_POINTS} short lines); "picture" with "says"; "choose" with 2 to ${MOST_OPTIONS} different options in "from" ("advise" is the one you would take, picked already; "many": true for more than one); "ask" (they type the answer). A picture is a png, jpg or webp that you put in the folder of that file.${tryPiece && piecesHint()}
- "button": "answer" sends you what they picked and typed. Use it for two or more questions at once, and for ways that differ. One plain question stays in your text. A yes to a plan, a commit or a push you always ask in your text, after "Needed from you:": an answer on a card never counts for those.${board ? `
- "button": "board" puts the card on their board. Use it when they bring up something new that isn't part of the work of this talk (another feature, a much bigger version, something broken elsewhere): answer them, don't build it here, and offer it: [{ "title": "Stack the floors into one house", "show": [{ "text": "You see your whole house, and pick a floor to look inside." }], "button": "board", "kind": "feature" }]. "kind" is "feature" or "bug". One card for each separate thing. None for a change to what you are making now, for an idea of your own, for what is on the board already, or when in doubt. Put it there yourself only when they tell you to.` : ''}
- They see the card under your text, so don't say the same there or under "Needed from you". Short plain words in their language, without file names.`;

// quotes go out, so what an agent wrote always stays inside the ones Cairvio puts around it
const line = (v: unknown, most: number) => words(typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').replace(/["“”]/g, '') : v, most);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A picture or a working version beside the file, by its name alone. */
function fileIn(v: unknown, folder: string, kind = PICTURE): string | undefined {
  if (typeof v !== 'string') return undefined;
  const name = basename(v.replaceAll('\\', '/'));
  return kind.test(name) && resolve(folder, v) === join(resolve(folder), name) ? name : undefined;
}

function toBlock(raw: unknown, folder: string): ChatBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if ('choose' in r) {
    const say = line(r.choose, 160), from = list(r.from).flatMap((o): ChatOption[] => {
      const x = (typeof o === 'string' ? { name: o } : o ?? {}) as Record<string, unknown>, name = line(x.name, 60), says = line(x.says, 160), picture = fileIn(x.picture, folder), piece = fileIn(x.try, folder, PIECE);
      // one that can't be tried would ask them to judge what they can't see
      return name && (x.try === undefined || piece) ? [{ name, ...(says ? { says } : {}), ...(picture ? { picture } : {}), ...(piece ? { piece } : {}) }] : [];
    }).filter((o, i, all) => all.findIndex((x) => x.name === o.name) === i);
    const why = line(r.says, 200), advise = from.find((o) => o.name === line(r.advise, 60))?.name;
    return say && from.length > 1 && from.length === list(r.from).length && from.length <= MOST_OPTIONS ? { is: 'choose', say, from, ...(r.many === true ? { many: true } : {}), ...(why ? { why } : {}), ...(advise ? { advise } : {}) } : null;
  }
  if ('ask' in r) { const say = line(r.ask, 160); return say ? { is: 'ask', say } : null; }
  if ('picture' in r) { const picture = fileIn(r.picture, folder), say = line(r.says, 160); return picture ? { is: 'picture', picture, say } : null; }
  if ('points' in r) { const points = list(r.points).map((p) => line(p, 160)).filter(Boolean); return points.length && points.length <= MOST_POINTS ? { is: 'points', points } : null; }
  const say = line(r.text, 400);
  return say ? { is: 'text', say } : null;
}
const answered = (b: ChatBlock) => b.is === 'choose' || b.is === 'ask';
const saidIn = (b: ChatBlock): string[] => (b.is === 'points' ? b.points : b.is === 'choose' ? [b.say, b.why ?? '', ...b.from.flatMap((o) => [o.name, o.says ?? ''])] : [b.say]);

/** A whole card, or null: one that lost a question on the way would ask something else than the agent meant. `no`: hears why, in words of Cairvio alone. */
export function toCard(raw: unknown, folder: string, no: (why: string) => void = () => {}): ChatCard | null {
  const not = (why: string) => { no(why); return null; };
  if (!raw || typeof raw !== 'object') return not('it is no card');
  const r = raw as Record<string, unknown>, title = line(r.title, 80).replace(/^[-\s]+/, '');
  const given = list(r.show), show = given.map((b) => toBlock(b, folder));
  if (!title || !given.length || given.length > MOST_BLOCKS) return not(`it needs a title and 1 to ${MOST_BLOCKS} blocks`);
  const blocks = show.filter((b) => b !== null);
  if (blocks.length < show.length) return not(`block ${show.indexOf(null) + 1} is none of Cairvio's blocks, is empty, or holds too few or too many options or lines`);
  const said = [title, ...blocks.flatMap(saidIn)].join('\n');
  // a board on GitHub is read by others
  if (holdsKey(said) || holdsHome(said)) return not('it holds a key or the path of a personal folder');
  const card = { id: createHash('sha256').update(JSON.stringify([title, blocks])).digest('hex').slice(0, 12), title, blocks };
  if (r.button === 'answer') return blocks.some(answered) ? { ...card, button: 'answer' } : not('it has nothing to answer');
  if (r.button === 'board') return blocks.some((b) => b.is === 'text' || b.is === 'points') && !blocks.some(answered) ? { ...card, button: 'board', kind: r.kind === 'bug' ? 'bug' : 'feature' } : not('a card for the board needs words, and no questions');
  return not('its button is not "answer" or "board"');
}

/** Reads the cards of a session and takes the file away, so each comes by once. The same thing for the board isn't offered twice in one talk. `no`: hears why one can't be shown. */
export function takeCards(file: string, before: ChatCard[], board: boolean, no: (why: string) => void = () => {}): ChatCard[] {
  try {
    const at = lstatSync(file, { throwIfNoEntry: false });
    if (!at?.isFile()) return [];
    const text = at.size <= LARGE ? readFileSync(file, 'utf8') : '';
    rmSync(file, { force: true });
    if (!text) { no(`the file is empty or larger than ${LARGE / 1000} kB`); return []; }
    // PowerShell puts a mark in front that JSON doesn't know
    const all: unknown = JSON.parse(text.replace(/^\uFEFF/, '')), out: ChatCard[] = [];
    for (const raw of Array.isArray(all) ? all : [all]) {
      const c = toCard(raw, dirname(file), no);
      if (!c || (c.button === 'board' && (!board || [...before, ...out].some((b) => b.button === 'board' && alikeName(b.title, c.title))))) continue;
      if (out.length >= MOST_CARDS) { no(`there were more than ${MOST_CARDS}`); break; }
      // the same question can come back after an answer
      out.push(before.some((b) => b.id === c.id) ? { ...c, id: `${c.id}-${before.length}` } : c);
    }
    return out;
  } catch { no('the file is no valid JSON'); return []; }
}

/** One of its pictures, for the window. */
export function cardPicture(folder: string, card: ChatCard, name: string): string | null {
  if (!card.blocks.some((b) => (b.is === 'picture' && b.picture === name) || (b.is === 'choose' && b.from.some((o) => o.picture === name)))) return null;
  try {
    const file = join(folder, name), at = lstatSync(file);
    if (!at.isFile() || at.size > LARGE_PICTURE) return null;
    const type = name.toLowerCase().endsWith('png') ? 'png' : name.toLowerCase().endsWith('webp') ? 'webp' : 'jpeg';
    return `data:image/${type};base64,${readFileSync(file).toString('base64')}`;
  } catch { return null; }
}

/** On GitHub these words would call a person, load a picture, hide what follows or name another card. A space without width, or a stroke, keeps them words. */
const onlyWords = (s: string) => s.replace(/[<[]/g, '\\$&').replace(/@(?=\w)/g, '@\u200b').replace(/#(?=\d)/g, '#\u200b').replace(/\b(GH-)(?=\d)/gi, '$1\u200b').replace(/\b(github\.com)(?=\/)/gi, '$1\u200b').replace(/\b(depends on)(?=\s*:)/gi, '$1\u200b');
/** The folder and file of a working version on this card, or null when it isn't on it, or is a link. */
export function pieceOf(folder: string, card: ChatCard, name: string): string | null {
  if (!card.blocks.some((b) => b.is === 'choose' && b.from.some((o) => o.piece === name))) return null;
  return lstatSync(join(folder, name), { throwIfNoEntry: false })?.isFile() ? name : null;
}

/** What stands in the card on the board, in the shape of the other cards. */
export function cardText({ blocks }: ChatCard): string {
  const [first, ...rest] = blocks.flatMap((b) => (b.is === 'text' ? [onlyWords(b.say)] : b.is === 'points' ? [b.points.map((p) => `- ${onlyWords(p)}`).join('\n')] : []));
  return `**What it would do.**${first!.startsWith('- ') ? '\n\n' : ' '}${[first, ...rest].join('\n\n')}\n`;
}

/**
 * What the person picked and typed, by the place of the block. All of it stands between quotes: the names on a card are an agent's
 * words, and the stop points never take quoted words for a yes.
 */
export function cardAnswer({ title, blocks }: ChatCard, given: unknown): string {
  const all = (given && typeof given === 'object' ? given : {}) as Record<string, unknown>;
  const lines = blocks.flatMap((b, i) => {
    const got = all[i];
    if (b.is === 'ask') { const said = line(got, 2000); return said ? [`- “${b.say}”: “${said}”`] : []; }
    if (b.is !== 'choose') return [];
    const picked = b.from.filter((o) => list(got).includes(o.name)).slice(0, b.many ? undefined : 1);
    return picked.length ? [`- “${b.say}”: ${picked.map((o) => `“${o.name}”`).join(', ')}`] : [];
  });
  return lines.length ? `On your card “${title}” I answered:\n${lines.join('\n')}` : '';
}
/** How the words begin that ask for a card in words instead. */
export const LOST = "Your card couldn't be shown: ";
/** Whether these words came from a card. They answer its questions, and nothing that stands above it. */
export const onCard = (text: string) => text.startsWith('On your card “') || text.startsWith(LOST);
