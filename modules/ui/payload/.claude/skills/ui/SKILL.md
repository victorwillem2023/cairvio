---
name: ui
description: Work one ui card. Choose the first Look, then use a live draft or three mockups and feedback rounds. /ui look explores the design language.
---

# /ui <card number>

`/work <n>` sends ui cards here. Wait for the owner's pick on boards and their check on every build. Never commit before done.

**`/ui look`** (no card): find the project's Look with the owner in rounds; read `look.md` (next to this file) and follow it.

## 0. Is this a ui card?

`npm run board -- --show <n>`: one card, never the whole board. Closed, *Done* or *Blocked*: as `/work` step 1. A `feel:`
line under it: prove that part on the phone first (`/spike`, SCREENS.md *Feel*), before stage 1; the owner may still say build.

- **Already picked**: `grep -l "Card: #<n>" workflow/specs/*.md` finds a spec with "Owner approval: approved on ...". The board is
  drawn and picked, and this new chat is stage 2: go straight to *Stage 2*.
- **No `ui` label** (another type, or none): stop. Say "Card #n is labelled `<type>`, not `ui`, so /ui does not run on it", and
  ask which type it is, with a recommendation. Relabel only on the owner's yes:
  `npm run board -- --tag <n> ui`.
  A `feature` card that turns out to need a new screen is relabelled `ui`, or split, with the owner's yes.
- **Read only this** for UI work:
  - `src/web/CLAUDE.md`: the rules and the done checklist;
  - the core of `docs/STYLE.md`: the Look, tokens, components and rules; stop at *Board notes*;
  - the one notes file in `docs/design/notes/` for the board this card is about. The *Board notes* index in
    `docs/STYLE.md` says which; for a board with no notes file, `grep -n` its number in `docs/design/README.md`, and never read
    that whole. Not the other notes files.

**Before either route**, run `node workflow/scripts/look.mjs --plan <small|medium|large>` (estimate missing effort).
Read `.claude/skills/ui/first-look.md` for **choose once**. Wait for that choice before starting. **defer** skips the Look
for small work. Otherwise follow **Card**, from `uiBoard` in the project levels. A prior pick goes to stage 2.

## Short path: live draft

Explain the change in two lines and wait for plan approval unless already given. Run `node workflow/scripts/session.mjs <topic> --card <n>`.
In its folder follow stage 2 from step 2 using the agreed draft direction. Skip board-only records.
Use the project's tokens and the same checks, pictures and owner feedback as a board build.

## Stage 1: design (no app code)

1. **Start the session now**, from the main folder: `node workflow/scripts/session.mjs <topic> --card <n>`. The board is committed
   with the feature. Work only in `../{{PREFIX}}-<topic>`, with absolute paths, every Bash command starting `cd <folder> &&`.
2. **Draw one HTML board** in `docs/design/<Name>.html`, with the next board number (`tail -5 docs/design/README.md`). Start from
   `docs/design/board-template.html`: copy it; it already has the variants A, B, C, the phone width and the states.
   - **On the real tokens**: `<link rel="stylesheet" href="../../<the tokens file>">` for the variables (light on `:root`, dark on
     `data-theme='dark'`). The tokens file is `ui.tokens` in `workflow/config/code.json`, or `src/web/styles.css` when that is not set
     (a project whose tokens live elsewhere sets it). The board's own layout: a short `<style>` from those variables only.
   - **How to draw it**: read `drawing.md` (next to this file) now: the Look, the plan in the header, variants that differ
     in idea, full content, the states, and the machine look to check the pictures against.
   - **Variants A, B, C** side by side, each with a letter, a one-line name, and what it costs. Mark the one you recommend,
     and why in one sentence. Draw each width of `npm run surfaces -- --widths` at least for the recommended one.
3. **Pictures** with the T1 script, in `docs/design/png/`: light and dark at each width the surfaces have
   (`npm run surfaces -- --widths`). The computer width is 1320; the phone pictures only when there is a phone width, so four
   for `web-phone`:
   ```sh
   node workflow/scripts/shots.mjs docs/design/<Name>.html --width 1320 --theme light --full --out docs/design/png/<n>-<Name>.png
   node workflow/scripts/shots.mjs docs/design/<Name>.html --width 1320 --theme dark --full --out docs/design/png/<n>-<Name>-dark.png
   node workflow/scripts/shots.mjs docs/design/<Name>.html --width 400 --phone --theme light --full --out docs/design/png/<n>-<Name>-phone.png
   node workflow/scripts/shots.mjs docs/design/<Name>.html --width 400 --phone --theme dark --full --out docs/design/png/<n>-<Name>-phone-dark.png
   ```
   Look at each picture (Read the png) before showing it: text cut off, overlaps, a variant that reads wrong in dark.
4. **The record**:
   - the board's row in `docs/design/README.md` ("proposed <date>"), with its notes link;
   - its notes file, `docs/design/notes/<n>-<topic>.md`: the title, what the board asks, the variants in one line each;
   - its link in the *Board notes* index of `docs/STYLE.md`.
5. **Stop.** Show the pictures' paths and the recommendation, and ask for the pick in the owner's words ("B, with A's header").
   Move the card to *Needs a board or decision* while waiting.
6. **On the pick**, in the same chat: write `workflow/specs/<topic>.md` in the main folder from `workflow/tools/templates/spec.md`,
   short:
   - the board file, its picture paths, and the pick in the owner's words;
   - "Owner approval: approved on <date>";
   - the files, all in `src/web`. Anything outside it is said out loud, and then it needs a test, as for a feature;
   - the docs: `docs/STYLE.md` only for a new token, component or rule; the notes file; the README row; the guide part in
     `docs/guide/` and README when what the user can do changes.

   Write the pick and the date into the notes file, and its taste line into the Look (`drawing.md` 6). Then **stop**: tell the owner to open a new chat in the main folder and run
   `/ui <n>` again. The build starts from the spec and the pictures, so the board's HTML (often 35 to 100 KB) is not sent again
   on every build and feedback round.

### Stage 1 with a UI framework

With `"ui": { "boards": "components" }` in `workflow/config/code.json`: the same stops and the same record, but the variants are real
components, so the pick is already half built, and no HTML board is written.

- **Steps 1 and 4 to 6** as above.
- **Instead of step 2**: write A, B and C as components in `src/variants/<topic>/` (the folder is `ui.variants` in the config),
  from the project's own tokens and parts, with made-up data. Show them side by side, each with its letter, name, cost and
  states, on a page that exists only while developing (the dev server's `/variants`; it must not be in the built app).
  - The page is `src/variants/index.tsx` (or the framework's equivalent), inside the variants folder.
  - Only the app's start file loads it, behind the framework's development switch (with Vite:
    `if (import.meta.env.DEV) import('./variants')`).
  - Never put the page in `src/web`: the app may not import a variant. The start file is the one stated exception (`except`
    on that import rule), so keep the line there and nowhere else.
- **Step 3's pictures** are taken of that page (`node workflow/scripts/shots.mjs http://127.0.0.1:<port>/variants ...`). The
  pictures and the notes file are the record: the README row links the pictures, and there is no board file.
- **Stage 2** moves the picked variant into `src/web` and deletes `src/variants/<topic>/`. `npm run gate:all` fails while a
  variant file is left.

**A picture from outside** (a sketch from a chat, a design tool's export, a photo of paper): the owner may bring one to any
stage 1. It is a brief, not the design: redraw it on the project's tokens and parts as variant A, and still offer B and C.

## Stage 2: build (a new chat, in the session folder; no `/build` subagent)

1. **Read and set up**: read the spec, and copy it into `../{{PREFIX}}-<topic>/workflow/specs/` (as `/build` step 3). Then read
   only `src/web/CLAUDE.md`, the core of `docs/STYLE.md`, the board's notes file and its pictures. Open the board's HTML only
   with `grep -n` for the part you are building, never whole. Work only in the session folder, with absolute paths, every Bash
   command starting `cd <folder> &&`. (The session moved the card to *In progress*.)
2. **Before, then build**: take the **before** pictures of the live app at the session's port (only for a part that exists):
   ```sh
   node workflow/scripts/shots.mjs http://127.0.0.1:<port> --width 1400 --theme dark --click "<selector>" --out <scratchpad>/before-1.png
   ```
   Then build the pick in `src/web` from the tokens, with its four states, its data through the app's one fetch helper, its
   form messages, and the keyboard rules of `workflow/guides/SCREENS.md` (read the sections the screen needs). Run
   `npm run gate` until it passes. A *style drift* line names a value the change adds outside the style: use the token it
   names, or ask the owner before adding a new one to the tokens and `docs/STYLE.md`.

   The server runs through `node workflow/scripts/session.mjs --serve <topic>` (in the main folder; it starts the dev server and live UI loop proxy). Never tell the owner to start or rebuild anything.
3. **After, then stop**: take the **after** pictures with the same command (same width, theme and clicks), and look at them.
   Then stop and hand it over as `.claude/skills/build/try-it.md` says: the UI loop link (`Alt+Shift+P` prompt window), what to click with example values, and what differs
   from the board and why, a line; the edge cases (an empty list, a long name) and the before and after paths come on "details". The hand-over
   starts with `--handover <topic>` (try-it.md): main comes in and the card moves to *Waiting for your check*.
4. **Feedback rounds**: the owner can submit UI notes in the in-app prompt window (applied by the UI loop worker, or queued when no CLI is on PATH) or as a numbered list in chat ("1. the chip is too tall 2. ..."); Orca clicks count too (`try-it.md`). One pass per round:
   - answer every number: done, or why not;
   - change only `src/web`. A number that needs core logic is said out loud and becomes its own card (`/idea`);
   - new after pictures from the same commands, then stop again;
   - any repeated failure: investigate before another edit (`try-it.md`, *After the check*).

   No commit between rounds.
5. **Done** only on the owner's word. Record a first approved draft as `first-look.md` says. For a board,
   update its notes with deviations. Update `docs/STYLE.md` for changed tokens, components or rules.
   Then run `/ship <topic>`.

## Done checklist (check at every stop of stage 2)

Run every item in `src/web/CLAUDE.md`, *Done checklist for any UI change*. For a board also show the before and after pictures and keep the notes and README row current. Report failed or unchecked items once in the hand-over. Give the full checklist on request.

**Blocked** (waiting for the pick, an outside service, another card): `npm run board -- --block <n> "waiting for <what>"`. When
the board cannot be reached, say so in one line and carry on.

**This project's own**: when `.claude/project/ui.md` exists, read it before you start: it holds this project's own steps and rules for /ui, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner. The kit's updates never write that file (`.claude/project/README.md`).
