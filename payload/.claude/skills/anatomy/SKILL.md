---
name: anatomy
description: How a part of the code is built, its clean-up planned as cards ("/anatomy", "/anatomy <part> short", "the code feels taped together"). Read-only.
tier: build
---

# /anatomy  or  /anatomy <flow>  or  /anatomy <part> short

The kit's checks stop new duplication; this goes back over code written before them, one flow at a time. A flow is one path
through the app from what someone asks to what they get (a hike to a top, a checkout). Its **jobs** are the steps it takes in
order, and each job should have **one home**: one file and function. The script finds where that is not so; you read the flow
and say what it should be; the owner decides; the cards do it. Nothing in the code changes in this skill.

## 0. The short round (`short`: the step back in a prototype)

`npm run anatomy -- --short <part>` (the part the `step back:` line named): the flow's page, the files that keep
coming back, the last five ships. Read nothing more. Answer in at most ten lines, in the words of the round's chat (step 4): what keeps
breaking, with one example; which job has no home or two, in a sentence (its files on one line); A keep the shape, and what it keeps costing
(the repairs printed); B reshape first, and what that takes (about how many cards). Ask which (AskUserQuestion). Make one card only for the reshape picked (step 4's way); keep: `npm run anatomy -- --kept <part>`.
Then stop: the full round below only when asked.

## 1. Which flow

`npm run anatomy`: the flows, worst first (from the `seams` in `workflow/config/code.json`, the app map's kinds, or a kind the
code asks about in several shared steps), each with its files, the shared steps that ask about it, rules written twice,
look-alike functions, fixes in four weeks and its page (`docs/anatomy/<flow>.md`).

- **A flow was named**: take it. Otherwise say the first three in plain words ("Hikes to a top: asked about in 14 shared steps,
  10 fixes in four weeks") and ask which (AskUserQuestion; the worst recommended). The numbers are leads; your reading decides.

## 2. Read the flow, write its shape today

`npm run anatomy -- --flow <name>`: its files, each finding with its file and line. Then read only what the flow runs: start at
its entry (the route, command or screen), follow the calls, `head -5` each file and `grep -n` the functions. Never whole folders.

Write the jobs in order (five to twelve), each with where it lives now (file, function). Mark each job that has:

- **two homes**: the same job done in two places (two ways to route the way up, a rule in two files: the script's repeated
  rules and look-alikes point there);
- **a flag in a shared step**: a step every flow runs that asks whether this is that flow (`if (run.wayUp)` in `select.ts`);
- **no clear home**: the job is done in bits across files that are named for other jobs;
- **a name that says another job**: a file whose name says one job while it does another.

Flags the script does not know yet (properties its shared steps branch on): propose them for the flow's seam
(`"flags": ["wayUp"]`, in `seams`), so the next round counts them with no AI.

## 3. The end state

One sentence: how this flow should be built ("one small pipeline in one folder: the top, the ways up, the climb, fitted to one day or several"), then each
job's target home. A job two flows both do is one home both use. It follows the root `CLAUDE.md` rules 13 to 15; name what
has to move or be split first, and what it costs. A part another app could use (the signs: `npm run library -- --show split`)
may become its own package: offer it beside the end state, with its cost, never as the default.

## 4. The move plan, as cards

Propose, in this order, each with a title, what it changes, and `Depends on: #<n>` where it needs another:

1. **A before-and-after check first**, when the flow has none: a script that runs the flow's real cases and records their
   results (the project's own `measure:<flow>`, writing `results.json`), so `npm run measure -- --compare` shows each refactor
   moved nothing.
2. **Refactor cards**, in dependency order: each moves code toward its home with no change to what anyone sees (root
   `CLAUDE.md` rule 6).
3. **The behaviour cards those refactors unlock**: the fixes that were hard while a job had two homes.

**The round's chat**: the owner decides from it, so it reads in a minute. The jobs, their homes and marks come with the "show the
shape first" choice, and go on the page afterwards (step 5); the chat says:

> **Bookings keep breaking: 9 fixes in four weeks.**
> The booking page can say a room is free on Friday while the confirmation then says it is taken, and a fix to one keeps
> missing the other. That's because "is the room free?" is decided in two places. I'd move it to one place,
> Room availability, that both pages ask, in three cards: first a check that records today's answers, then the move
> itself with the same answers, then group bookings priced there too. Nobody sees a change until the third card.
> Needed from you: make the three cards, see the shape first, change something, or stop?

Use the last line as the picker (AskUserQuestion) with making the cards recommended. Only print that line in chat when no picker is available. The shape first: the
jobs, their homes and marks as `.claude/skills/anatomy/shown.md` says when cards in the chat can hold "jobs", else as a table, then ask again without that choice (in your text after a drawing: it only appears when your turn ends). Only
on yes: each card with `npm run board -- --add "<title>" --label refactor --body-file <file>` (never `--unsorted`:
the owner said yes; `workflow` if `--labels` lacks `refactor`; code health area if there), and the dependencies with
`npm run board -- --depends <n> <m>`, so the order lives on the board, not in a chat.

## 5. Write the page

`docs/anatomy/<flow>.md` (the shape: `docs/anatomy/README.md`; with none yet, `npm run anatomy -- --flow <name> --page` writes its skeleton): the jobs in order, each one's home today and in the end state,
the marks, the end state and the cards in their order on its "Cards:" line (a goal on this kind takes them in first, so the
reshaping is offered before fixes on the old shape), with today's date on "Looked at". Add its row to `docs/ARCHITECTURE.md`, *Flows and
their jobs*. The page is the owner's doc; commit it with `node workflow/scripts/session.mjs --commit-notes "Anatomy: <flow>"`
when the owner says so. From then on `/spec`, `/review` and the
next round of `/anatomy <flow>` work from it.

A worked example, the first round done by hand on a real project: `.claude/skills/anatomy/example.md`. Read it on a project's
first round.
