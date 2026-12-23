import { HOOK } from './inside';
import { withBrief } from './pointed';

/** Where a game keeps the numbers that decide how it feels. */
export const FEEL_FILE = 'feel.json';

/** What the button says to the agent when a game has no sliders yet. */
export const MAKE_FEEL = withBrief('Give my game sliders for how it feels, so I can change speed, gravity, jump height and the like while I play.', `- Look for the numbers in the code that decide how it feels to play: how fast things move, speed up and stop, how high and long a jump is, how much time there is to react, how often something comes, how hard a hit is, how much the camera follows or shakes. Take the 5 to 12 that a player would notice most.
- Move them to one file called ${FEEL_FILE}, beside the code that uses them, in exactly this shape: { "gravity": { "name": "Gravity", "value": 32, "min": 5, "max": 80, "step": 1, "unit": "", "under": "Jumping" } }. "name" and "under" are short everyday words, because I read them. Choose "min" and "max" so that both ends are clearly too much and nothing breaks. The values stay what they are now, so the game plays the same as before.
- The game uses that object itself, and reads ".value" at the moment it needs it, every frame. Copy no number to a constant, because then a slider does nothing. What an engine only takes in once, like the gravity of a world, is set again in a function "felt".
- While it is being built, put the same object on the window: window.${HOOK} = { ...window.${HOOK}, feel, felt }. Leave "felt" out when nothing needs it. Keep ${HOOK} out of the release build; ${FEEL_FILE} itself stays in it, because the game runs on it.
- In a game made with an engine like Godot, the page is its web export: send the numbers to the window when it starts, take a new one in through "felt", and see to it that ${FEEL_FILE} is in the export.
- When the build tool reloads the page for a changed ${FEEL_FILE}, let the game take the new values in without starting over, for example with import.meta.hot.accept in Vite: Cairvio writes that file when I press Keep, and I am in the middle of a level then.
- Try each slider at both ends before you say it is done.`);
