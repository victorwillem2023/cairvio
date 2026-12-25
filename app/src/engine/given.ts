import type { Start } from '../shared/types';
import { givenText } from '../shared/storm';
import { CONCEPT_RULES } from './concept';
import { onlyShapes } from './shapes';
import { isPhoto } from './storm';

/** Where what came from the ideas board stands in the new project. */
const FOLDER = 'docs/ideas';
const cell = (t: string) => t.replace(/\s+/g, ' ').trim();
const slug = (t: string, i: number) => `${i + 1}-${t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'idea'}`;
type Board = NonNullable<Start['board']>;
const files = (b: Board) => b.kept.map((k, i) => ({ ...k, file: k.art ? `${slug(k.text, i)}.${isPhoto(k.art) ? 'jpg' : 'svg'}` : '' }));

/** A part of the page every plan starts from. */
export function boardPart(s: Pick<Start, 'board' | 'words'>): string {
  const b = s.board;
  if (!b) return '';
  const said = b.said.filter((t) => !s.words.includes(t)), list = (all: string[]) => all.map((x) => `- ${x}`).join('\n');
  const parts = [
    b.kept.length ? `The owner brainstormed first and kept these. A sketch is quick work, not a design, and a picture is something the owner likes: take the feeling, not the picture itself.\n${list(files(b).map((k) => `**${cell(k.text)}.** ${cell(k.more)}${k.file ? ` ([${isPhoto(k.art) ? 'picture' : 'sketch'}](ideas/${k.file}))` : ''}${k.source ? ` It answers what players ${k.source.side === 'praise' ? 'like about' : 'complain about in'} [${cell(k.source.name)}](${k.source.link}).` : ''}`))}` : '',
    b.concept ? `One small thing to try came out of it: **${cell(b.concept.name)}**, [concept.html](ideas/concept.html). ${cell(b.concept.say)} It shows the feeling; no code comes from it.` : '',
    said.length ? `Also thrown in by the owner:\n${list(said.map(cell))}` : '',
    b.gone.length ? `Dropped by the owner, so leave these out:\n${list(b.gone.map(cell))}` : '',
  ].filter(Boolean);
  return parts.length ? `\n## From the ideas board\n${parts.join('\n\n')}\n` : '';
}
/** Opened by itself the page still can't reach the web. */
const alone = (html: string) => html.replace(/^\s*(<!doctype[^>]*>)?/i, (top) => `${top}<meta http-equiv="Content-Security-Policy" content="${CONCEPT_RULES.replace('; sandbox allow-scripts', '')}">`);
/** The sketches and the concept as files, for whoever builds it. */
export function boardFiles(s: Pick<Start, 'board'>): Record<string, string | Buffer> {
  const { board: b } = s;
  if (!b) return {};
  return Object.fromEntries([
    ...files(b).flatMap((k): [string, string | Buffer][] => (k.art ? [[`${FOLDER}/${k.file}`, isPhoto(k.art) ? Buffer.from(k.art.slice(k.art.indexOf(',') + 1), 'base64') : onlyShapes(k.art)]] : [])),
    ...(b.concept ? [[`${FOLDER}/concept.html`, alone(b.concept.html)] as [string, string]] : []),
  ]);
}
/** The wish for a first version in one go, with everything from the board. */
export const wantedOf = (s: Pick<Start, 'board' | 'words'>): string => {
  const text = s.board && givenText(s.board, s.words), any = Object.keys(boardFiles(s)).length > 0;
  return text ? `${s.words}\n\n${text}${any ? `\n\nThe sketches${s.board!.concept ? ' and the one I could try' : ''} are in ${FOLDER}. Look at them for the feeling, and make something better than a sketch.` : ''}` : s.words;
};
