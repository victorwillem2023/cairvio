---
name: docs
description: A small edit to the hand-written docs ("/docs <what>"), one "/docs catch-up" pass after shipped features, or "/docs names". Never touches code.
tier: fast
---

# /docs <what to change>  or  /docs catch-up  or  /docs names

The change is text and easy to check, so keep it cheap: read by the section, never a doc whole.

**Only these files**: `README.md`, `docs/*.md`, `docs/guide/*.md`, the `CLAUDE.md` files and `workflow/names.json`.
- Not `docs/MAP.md` (it is generated), `docs/media/` or `docs/design/`.
- Never `src/`, `tests/`, `config/`, `scripts/`, `tools/` or `package.json`.
- When the request needs code, or a decision about what the app does: stop, and say it belongs in `/work`.

## A small edit

1. **Find the place**: `grep -n` for the words (in the guide: `grep -rn <word> docs/guide/`), and read only that section.
2. **Edit** in the docs' own style (CLAUDE.md, *Writing style*: short, plain English, built from facts, no jargon). Change
   only what was asked; mention anything else you noticed instead of fixing it. Keep each file's line endings.
3. **Check**: every file path and npm script a doc names must exist. Run `npm run gate` (it checks doc references) and fix
   what it says about your edit.

## `/docs catch-up`

In a phase where the guide and the app map wait (`npm run levels` says so), this one pass brings them up for every feature
since the last pass, instead of a little in every card. `/next` offers it once five features wait.

- **What changed since the last pass.** `docs/.caught-up` holds the last commit the previous pass covered. A card that updated
  the guide itself does not move it, so no feature before it is skipped.
  - The list: `git log --format='%h %s' <that hash>..HEAD`.
  - No file yet, or its commit is no longer on main (`git merge-base --is-ancestor <hash> HEAD` fails: the owner's squash
    rewrote it): the commits since its date (`git log --since=<its date>`), or the last 20 when there is no date either. Say
    which in the report.
  - For each feature, only `git show --stat <hash>`. Read its code only where the subject leaves a doubt.
- **The guide**: for each feature, the part of `docs/guide/` it changed (`docs/GUIDE.md` lists the parts): what a person can
  now do, in the guide's words.
- **The app map** (`docs/flow/map.js`, when the project has it; an allowed file in this pass): the ends each feature moved,
  and each touched decision's file (`f: 'src/...'`). `npm run gate`'s map lines name the stale ones.
- **The names** (`workflow/names.json`, an allowed file in this pass): `npm run names` lists each part and file of the app
  with no plain name yet, with its opening comment as a hint. Name each as the next section says.
- **Last, write `docs/.caught-up`**: one line, `<the full hash of HEAD> <today>`.
- One report, one line per feature, then step 4. The changes go in as the project chose, like every note: on their own, or
  with the next feature's commit.

## `/docs names`

Names a whole app at once (an app that had the kit before the names, or never got them): the figures of a change, a plan
and a card's trouble spots say each part and file by its name instead of a path or a long comment.
- `npm run names` (`--all` for the full list) lists each part, folder and file with no name, parts first, each with the first
  sentence of its opening comment, then the settings and functions five files or more use, with the comment over each.
  No hint: read the file's first lines. It nests the file by folder, so a flat `"src/web/a.ts": "..."` line anywhere is fine.
- Write the names into `workflow/names.json`, about 200 at a time, then run it again until it lists none. A name is at most
  four words, said like a noun that can start a sentence ("The results panel", "Route scoring", "The phone deck"), in the
  owner's words, not the code's; no two alike. A name it says is gone: take it out.
- From then on each hand-over asks for the names of the new files it makes, so the list grows with the app.

## 4. Don't commit

Report the files changed and the changed lines (`git diff`), and that the next `/ship` puts them in, as the project chose
(`commits.notes`):
- as their own commit, after the quick gate (`node workflow/scripts/session.mjs --commit-notes`, which the owner can also run now);
- or with the feature's commit.
