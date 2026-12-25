import { withBrief } from './pointed';

// One idea, made three times in small, so the person feels which one is right before anything is built. The three are working versions on a
// card (chatcards.ts), so they are never a part of the project and nothing has to be taken out again.

const BRIEF = `- Make three small working versions of this one idea and show them on one card, as options with "try". Build nothing in the project yet, and make no card for the board.
- They differ in how it feels to use or play, and in nothing else: the same look, the same place, the same goal. Not one good one and two weak ones: each has to be a way that somebody could love.
- In a game: what you do with your hands differs, such as steering with the keys, by pulling or by holding. Each has one small goal that you reach or miss within a minute, and can be started again at once. Take the numbers and pictures of the game when it has them. Is the game made in an engine like Godot, then these are sketches of the feeling: say that once.
- Make it one world in one file with three ways in it, so they can switch in the middle of a turn and feel only that difference. It waits for the first press, and says in a few words what to press.
- It is the first look at something that could be great, so make it beautiful: the colours, light and pictures of this project fill the screen to its edges, with movement in what surrounds you. No bare shapes on a white page.
- Start with the way that stays closest to what is there now, and end with the boldest. "name" says what you do in 1 to 4 words, "says" what it gives you. Give no "advise": they have to feel it first.
- Give each way 2 "likes" that are true for that way alone. That choice is the only question on the card, and the button is "answer".
- Before you show them, try each one the way your cards explain, and go through it by hand in your head: can it be won, can it be lost, does it work with a finger as well as with the keys?
- When I pick one, that is what gets built, the usual way in this project, with its own plan and tests. The other two are gone: keep nothing of them, except what I asked to take along. When none is right, ask what was missing and make three others.`;

/** Said by "Feel it in three ways". The person reads back only their own words. */
export const threeWays = (words: string): string => withBrief(`Let me feel this in three ways: ${words.trim()}`, BRIEF);
