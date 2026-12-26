# {{PROJECT}} UI style

The binding style guide. Every screen follows it; `/ui` boards are drawn on these tokens. Change this page in the same commit as
any new token, component or rule. (Skeleton from Cairvio: fill each section from the first approved Look, board or live draft, keep it short.)

## Look
What the screens are like, in sentences the owner agrees with; the values are in the tokens below. Found with the owner
(`/ui`, `drawing.md`); every pick adds a line to *Taste lines* at the end.

- **Where it comes from.** <the subject's own world in one sentence: "signposts and trail maps">. Its materials, not its clichés.
- **How loud.** <work tool, everyday or playful>, and what that means here.
- **What the colour means.** <one line per colour that carries meaning: "yellow is what you can do next">. The rest is neutral.
- **What the type means.** <one line per voice: "condensed heavy for names and numbers">.
- **The one thing it does that others don't.** <one sentence; empty means the look is not found yet>
- **It never looks like.** <three to six marks of this project's own>
- **Reference pictures.** <two to four paths in docs/design/png/>

## Colour (N tokens, light and dark)
A table: token name, light value, dark value, what it means. Define them as CSS variables on `:root` (light) and
`[data-theme='dark']`. Rule of thumb: ~16 tokens, one brand/primary colour, status colours (ok, warn, alert), neutral surfaces and text.
Say each token's use in plain words: app background,
panels/cards, hover/selected, text, secondary text, captions, dividers, borders of controls, the primary action, text on primary,
links/focus, warning, good news.

## Type (N sizes, 2 voices)
Six sizes at most, named (not pixel values in code). Say which voice is for headings and which for body.

## Shape, space, depth
Three radii, one spacing scale (4, 8, 12, 16, 24...), one shadow.

## Components
One line each: name, anatomy, sizes, states. Buttons (primary / secondary / ghost), chips, cards, rows, inputs, toasts, popups,
sheets, empty / loading / error states.

## Rules for every new feature
1. Only tokens: colours, sizes, radii and gaps come from this page.
2. Reuse these components. For new parts follow `/ui` step 0.
3. One primary button per view.
4. Meaning never rests on colour alone: icon and words too.
5. Works at each width the product has (`npm run surfaces -- --widths`): 44 px taps; when it is used on phones, the panel is a bottom sheet there and the feature is mocked at phone width.
6. No inline styles in the UI code: classes in the style sheet, built from the tokens; check both themes.
7. Text is short, plain and measured: "5.8 km new to you", not "Great news!".
8. <your own rules, added as boards agree them>

## Adding a screen or a part
1. Check this page. Use what is there.
2. For a missing part, follow `/ui` for a live draft or mockups based on the card's size and project levels.
3. Build it in `src/web` from the tokens. No new colours, sizes or radii.
4. Look at it in light and dark, on desktop and phone width.
5. In the same commit: a new token, component or rule goes on this page; what the board agreed and how it was built goes in its notes file (below).

## Board notes (one file per board, in `docs/design/notes/`)
What each board agreed, when, and how it was built differently. Read the one for the screen you work on, not all of them; a new board
gets its own file and a row in `docs/design/README.md`. (The `/ui` skill reads this page only down to this heading.)

## Taste lines
One per pick or nudge, newest last: date · board · the pick in the owner's words · what it teaches. Below *Board notes*,
read by `/ui`, the last ten (`tail`).
