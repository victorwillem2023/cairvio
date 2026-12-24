import { withBrief } from './pointed';

/** What the button says to the agent. */
export const makeLook = (name: string) => withBrief(`Make this the look of my app: ${name}.`, `- The files I point at hold the look I chose, a picture of the app with it as a preview, and one of the app as it is now. The preview was laid over the running app from outside. Build the look properly, and don't paste the preview's rules in.
- Change only how the app looks: colours, corners, edges, shadows, background and letters. What stands where, the words and what the app does stay as they are.
- Put the colours in the list of named colours the app already has. A colour that stands loose in the code and doesn't fit the new look gets its place in that list too. Keep light and dark working when the app has both. Red for wrong and green for right keep their meaning.
- All text can be read: at least 4.5 to 1, and 3 to 1 for large text. Solve what stands under "hardToReadInThePreview". A background that moves or has a pattern stays quiet behind text, and stands still for who asks for less motion.
- Letters come into the project as files with their free licence, never from another site while the app runs. Letters for titles aren't used for long text.
- Maps, photos and drawings weren't in the preview. Say which ones no longer fit, and leave them as they are.
- Write it down so the next screen follows it: one line under "## Taste lines" in docs/STYLE.md, in the shape "- YYYY-MM-DD · the look I picked · what it teaches in one sentence". Make the page or that part when it isn't there, and leave its other lines alone.
- Show me the app before and after, the same screen both times.`);

/** What the button says to the agent when the colours of an app have no names yet. */
export const NAME_COLOURS = withBrief('Give the colours of my app names, in one list, so I can try a style on it.', `- Every colour that is used for the page, panels, text, lines and what stands out goes in one list of CSS custom properties on :root, and the rest of the code uses those names. For light and dark, the same names with other values.
- The app looks exactly the same afterwards. Show me the same screen before and after.`);
