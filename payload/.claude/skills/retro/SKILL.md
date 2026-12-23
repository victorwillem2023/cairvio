---
name: retro
description: The weekly look back ("/retro", "how did the week go?"): the week's numbers, what went well and what got in the way, each lesson a check or a rule.
tier: build
---

# /retro

Weekly, in a fresh main-folder chat. Read the numbers and ask.

## 1. The numbers

- `npm run retro`: what shipped each week for 8 weeks and the streak, the health moves since a week ago, what the shipped
  cards took against their effort labels, the next cards; "the tests grew faster than the app": pass health/duplication/timing/coverage
  evidence and offer a single-feature clean-up pilot (`workflow/guides/TESTS-CLEANUP.md`; similarity alone never authorizes deletion) unless `--search clean-up` finds one.
- `npm run health`: the code-health numbers.
- `npm run cost`: give this week's total AI use and costliest command in one line.
- `npm run cost -- --by-kit`: pass on a line only when it ends in "% more" or "% less" (a kit update changed a command's cost).
  The same for *The last 14 days against the 14 before* in `npm run retro`: only the lines that end in "(moved)".
- **Monthly** run `npm run coverage`. Give the figure and offer a card for the top untested rule.
  Run `node workflow/tools/usage.mjs`. Offer one unobserved module for review if data exists. Mention the Claude-only coverage.

Use up to four lines for trends. Leave numbers in the figure or cost line. Explain what changed and why it matters once. No praise, no blame.

**What the cards took** (the lines under that heading in `npm run retro`; "no record yet" is nothing to say). Each line
that names something is one thing to pass on, in plain words, with what to do about it:
- *bigger than they looked*: name the card and ask, in step 2, what made it bigger. The answer is a lesson (step 3).
- *an area's cards run about n times their label*: setting an effort there sizes the card by itself, so rate a card with
  its size as estimated, never a size up by hand (`npm run board -- --rate <n> effort <size>`). A large one there: offer to split it.
- *the review found ... on n of the last m reviewed cards*: the plan is not catching it. Propose where it gets caught
  earlier: a line in the spec's template or in this project's own spec rules (`.claude/project/spec.md`), or a check
  (step 3, through `/lesson`).
- *got in the way more than once*: offer one card to clean that file up, with the builders' words as its text
  (`npm run board -- --add ... --label "area: Code health" --unsorted`), unless `npm run board -- --search "<file>"` finds one.

A project that started with debt (an older codebase): say how the baseline moved; offer a card for the riskiest untested
file when it has not shrunk for a month (`workflow/guides/TAKEOVER.md`, *3. Work the baseline down*).

## 2. Ask the owner

In one AskUserQuestion:
- what went well;
- what got in the way: a check that failed for no reason, a rework, a slow step, a card that was bigger than it looked (name
  the ones the numbers showed);
- for each card on the script's *Did it work, due a look* line: what they saw for its sign.

For each of those signs:
- write the answer on its card: `npm run board -- --comment <n> "Looked: <what they saw>"`;
- add "Looked: <what they saw>" to its line under *Signs to look at* in `docs/PRODUCT.md` (either one closes it on the list);
- the lesson goes in `docs/PRODUCT.md`, *What we learned*;
- a sign that did not come true becomes a card to rethink the feature (`/idea`), never left unsaid.

## 3. A fix for each thing that got in the way

Propose one fix in one line, the cheapest that lasts: a script or a check when it can be checked, otherwise a line in a skill
or a doc:

> 1. Mark the “hill repeats” test flaky and create a card to fix it.
> 2. After #42, have each plan name every page the change reaches.
> Needed from you: a yes to 1, 2 or both.

 On a yes, run `/lesson <it>` for it, one at a time.

## 4. Once a month, for a project that runs for others

Only for `project.audience` team or customers:
- `npm run costs`: prices older than 3 months, to check again;
- one suggestion from the platform panel (`/advise platform`: the single most useful change, with its source and cost),
  offered, never pushed;
- whether the sign in `docs/company/ROADMAP.md` for the next stage shows.

## 5. What the week taught about the product

Write three lines at the top of `docs/PRODUCT.md`, *What we learned*, when the week taught something about the product. A
lesson about the workflow goes through `/lesson` instead. Commit only when the owner says so ("Docs: the retro of week <n>").

**This project's own**: when `.claude/project/retro.md` exists, read it before you start: it holds this project's own steps and rules for /retro, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner. The kit's updates never write that file (`.claude/project/README.md`).
