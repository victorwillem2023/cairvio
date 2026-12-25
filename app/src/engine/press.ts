import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const MOST_PARTS = 8;
/** `wrong`: what the page itself said went wrong, and what could not be found. */
export interface Pressed { shot: { data: string; mimeType: string }; wrong: string[] }
export const FILMS = ['opening', 'pointer', 'scroll'] as const;
export type Film = (typeof FILMS)[number];
/** Opens a version, presses parts of it one after the other, and gives back how it looks then. With `film`: nine moments while it moves. */
export type Press = (letter: string, parts: string[], phone: boolean, film?: Film) => Promise<Pressed>;

/** Lets the agent press parts of its own drawing, to see that they answer. The page runs out of sight, in a place that reaches nothing. */
export const pressing = (press: Press, there: (letter: string) => void, doing: (what: string) => void) => tool('press', 'Opens a drawing that is on the easel with its script running, presses parts of it one after the other, and shows how it looks then. With "film" you see it move: nine moments in one picture, the first at the top left.', {
  letter: z.string(),
  parts: z.array(z.string()).max(MOST_PARTS).describe('What to press, in order: the words on a button, or the name in data-part. Leave it empty to see the page as it opens'),
  phone: z.boolean().optional().describe('On the phone instead of the computer'),
  film: z.enum(FILMS).optional().describe('See it move: "opening" is the first seconds, "pointer" is a mouse that crosses the screen, "scroll" goes from top to bottom'),
}, async (a) => {
  try {
    there(a.letter);
    doing(a.film ? 'Watching it move' : 'Pressing its buttons');
    const { shot, wrong } = await press(a.letter, a.parts, a.phone === true, a.film);
    return { content: [{ type: 'text' as const, text: `${a.parts.length ? `This is how it looks after ${a.parts.map((p) => `“${p}”`).join(', then ')}.` : 'This is how it looks when it opens.'}${a.film ? ` These are nine moments of it, ${{ opening: 'while it opens', pointer: 'while a mouse crosses it', scroll: 'from top to bottom' }[a.film]}.` : ''}${wrong.length ? `\nThis went wrong:\n${wrong.map((x) => `- ${x}`).join('\n')}` : ''}` }, { type: 'image' as const, ...shot }] };
  } catch (e) { return { isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : 'That did not work.' }] }; }
});
