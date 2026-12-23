---
name: tidy
description: Keep the board from piling up and the focus clear ("/tidy", "what should I focus on", "the board is a mess"): one batch of tidy-ups for a yes.
tier: fast
---

# /tidy

Run for board decisions, weekly upkeep or when the owner feels lost. Propose a batch and apply only approved changes.

**`/tidy focus`**: only step 4.
**`/tidy sweep [theme]`**: full clean-up, 25 cards at a time. Run `npm run board -- --sweep` (or `--sweep "<theme>" [--from 25]`). Judge each card from its line (read at most 5 with `--show <n>`), group into **Close**, **Merge**, **Split**, **Complete** (area/value/effort/type guesses) or **Fine**, ask once per page, apply approved commands, then offer the next page or `/tidy focus`.

## 1. Read the triage

- `npm run board -- --triage` (lib/triage.mjs): the counts, the focus, and each finding with its cards.
- With the app map: `npm run board -- --gaps`, its `gap` and `weak` ends that no open card is on.
- Read a single card only when a proposal needs its text (`npm run board -- --show <n>`). Never read the whole board.

## 2. One batch of proposals

First the cards made along the way: `npm run board -- --unsorted` lists the cards agents made on their own outside a
hand-over (a build's open points are made sorted: in the goal, noted or in the backlog, `try-it.md`). Offer them as one choice each, ticked: let in (`--accept <n,m>`) or drop (`--close <n> "<reason>"`). Then
`npm run board -- --expire`: the cards nobody touched for eight weeks that are not of high value; offer closing them all
(`--expire --yes`, each can be reopened), unticked.

At most eight, the most blocking first, each one line in plain words (the commands below are yours to run on the yes):

- **Too much in progress**: which card to finish first, and which to move back (`--move <n> "Ready"`).
- **Waiting for your check**: "try #12 the way it was handed over (its link for a screen, its try command otherwise), then say
  done or what is wrong". Nothing to run: it is the owner's turn.
- Run `node workflow/scripts/session.mjs --resume`. Offer to resume stalled work first, else park or split. Age never authorises deletion.
- For merged sessions offer a `--clean` preview. Show its scope. Only separate, explicit cleanup approval permits `--clean --yes`.
- **Blocked for long**: unblock it (`--move <n> "Ready"`), or close it with why (`--close <n> "<reason>"`).
- **The inbox**: adopt each with a type (`--adopt <n> --label <type>`), or close it with a reply.
- **The map's gaps**:
  - an end a card already covers gets that card on it (`card: [<n>]` on the end in `docs/flow/map.js`; `grep -n` the end's words);
  - a real gap gets a card (`/idea` with the end's words), or stays a gap on purpose (its note says why).
- **No area**: `npm run board -- --focus` says how many cards have no area label; without one a card is in no block. Propose
  an existing area for up to ten of them, from their titles (`npm run board -- --tag <n> "<area>"`);
  performance, refactoring and test work goes under `area: Code health` when the config has it.
- **Unranked**: a value guess per card for the owner to confirm (`npm run board -- --rate <n> value medium`), or `/shape`.
- **A tie at the top of `npm run board -- --next`** ("#a, #b are equal"):
  1. first estimate a missing effort from the code (`npm run map -- --find <word>`, then
     `--rate <n> effort <small|medium|large>`), which may settle it;
  2. still tied: ask which comes first (`docs/PRODUCT.md` recommends a card for the first users before one outside them), and
     keep the answer as value labels: the first gets `--rate <n> value high`, then `medium`, then `low`, only on cards with no
     value yet.
- **Duplicates**: merge into the older card. Copy what the newer one adds as a comment, then
  `--close <newer> "duplicate of #<older>"`.
- **Prune**: close the listed old low-value cards with "closed in a backlog tidy-up; reopen if it matters again".

Ask with AskUserQuestion (multiSelect), every proposal ticked except the closing ones; the owner unticks what they disagree
with.

## 3. Do the approved ones

Run each approved board command. Confirm totals once and identify new cards, failures or exceptions by number.
Apply only approved labels and splits. Keep the full list available on request.

## 4. The focus: one goal at a time

One goal for the coming days, with a finish line, and the rest waits: the owner always knows what they are working towards.

1. Run `npm run board -- --focus`.
   - **A goal or block is picked and not done**: say where it is and what is left, then the owner's choices, as the example
     below. Things "left with no card yet": go to step 3 to make them. It prints `gather:` or `split:`: do those (step 3),
     (the sorting is done, not written). Else stop.

     > **Goal: fix the open booking bugs. 9 of 10 are fixed.**
     > The one left is #269: a booking "near the station" finds no room, and it can't move because the station list is
     > switched off.
     > Needed from you: 1. #269: switch the station list on and build it (my pick), or close it and tell users it is not
     > there yet? 2. The goal is done when every booking bug is fixed or written down as a known limit: yes?
   - **Otherwise** it prints the goals to pick from (with the app map), each with its count and what is left. Without the app
     map it prints blocks of one area label instead.
2. Ask with AskUserQuestion, one choice per goal (at most four), each in plain words: what it makes better for the person
   using the app, how far it is, how much is left. For example "Hikes to a top really good: 14 of 26 cases work; 8 cards and
   3 things with no card yet". Where goals come from follows the phase (`DIRECTION` in `workflow/tools/lib/focus.mjs`;
   `direction.goals` in `workflow/levels.json` is the owner's own list): in a prototype the product itself, once people use
   it what they report first.
   - **A goal is due** (code health with a number that got worse, or many cards shipped without such work): recommend it,
     with the script's reason.
   - Otherwise recommend the one closest to its finish line, unless more than `board.wip` cards are in progress: then the one
     that holds most of those, so they get finished.
3. On the answer: `npm run board -- --focus "<goal id>"` (the id the script printed; the owner named cards:
   `--focus "<goal id>" <n,m>`; one more card later: `--focus --add <n>`; none: `--focus --clear`).
   - **Things left with no card yet**: propose a card for each (at most eight), from the goal's notes and the app map
     (`npm run board -- --gaps` names the weak and missing ends). A kind of request **with no page yet** gets one card first:
     "write the page for <kind>: what someone asks, what the app does" (a `workflow` card; the page is drafted from the code
     and the app map, and the owner decides each row). Code health with no card: propose at most five from `npm run health`
     (the biggest files, the longest functions, the flaky tests), labelled `area: Code health`. Make the approved ones with
     `/idea` (they are the owner's, so no `--unsorted`) and add each to the goal: `--focus --add <n>`.
   - **Gather** (the pick prints `gather:`, or `--focus --gather`): cards that look like they belong, with why. Read the doubtful
     ones (`--show <n>`); add those that belong (`--focus --add <n,m>`), each on its closest end in `docs/flow/map.js`
     (`card: [<n>]`); the others `--focus --not <n,m>`. Sorting: do it; it is not written.
   - **Too big** (`split:`): `--focus --split --yes`, or better parts (`--focus --split "<name>: <n,m>" ...`); say them.
   - **The plan, for one yes**: read each goal card (`--show <n>`); write what it needs first (`--depends <n> <m>`; a card
     it needs outside the goal is in the plan and joins on the yes: `--focus --add <m>`) and the files it will change (`--touches <n> "<paths>"`, your guess from the
     map and code). Write your finish line, what must work when it is done (`npm run board -- --plan --finish "<what>"`).
     The rest is yours: done, never handed over as gaps.
4. End with the plan as the owner reads it, its order from `npm run board -- --plan` (cards side by side never share a
   file): groups by what they make better, never a list of numbers; the cards in progress
   to finish first; what can start now, side by side (`npm run board -- --today`, and its command); the finish line; one ask.

   > **The coming days: tidier code, 18 cards.** Done when no file is over its size limit and no new import loop appears.
   > First, finish #702 (in progress). Start now, side by side, they share no file: the flaky "hill repeats" test (#768),
   > the compass words in one place (#751), the stress panels' errors (#771). The rest follows in the order the cards need
   > each other; everything else waits.
   > Needed from you: a yes to this plan and its finish line; then `/work 768 751 771` in a new
   > chat.

For `project.audience: me`, keep it light: lecture no limits; a hobby board may be messy.

**This project's own**: when `.claude/project/tidy.md` exists, read it before you start: it holds this project's own steps and rules for /tidy, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner. The kit's updates never write that file (`.claude/project/README.md`).
