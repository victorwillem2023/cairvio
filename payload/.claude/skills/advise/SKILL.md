---
name: advise
description: The advisory board on a big question ("/advise <question>", "/advise roadmap", "/advise ai"): advisors apart, then a recommendation. Read-only.
tier: build
disable-model-invocation: true
---

# /advise [panel] [question]

**Which command**: `/advise` helps choose between options; `/estimate` says what one chosen change costs in work and money.
A question that is really "what would X cost?" goes to `/estimate`; an estimate that turns up a real choice comes back here.

- **The panels**: `platform`, `architecture` (also `/arch`), `buy or host`, `roadmap`, `growth`, `ai`. Their roles and the
  docs servers: `docs/company/ADVISORS.md`. The docs rule: `CLAUDE.md`, *Docs before memory*.
- **No panel named**: pick the one the question needs, and say which.
- **No question**: the platform panel looks at the project as it is and names the three changes it would make first.

## 1. The brief

Once, short, with file paths:
- the question and the options on the table (add "do nothing yet" when it is a real option);
- `docs/PRODUCT.md`; `docs/company/ROADMAP.md` (the stage; for the `roadmap` panel also `docs/company/STAGES.md`, what each
  stage needs and its sign); `project.audience` and `launch` in the config; `docs/company/COSTS.md` (via `npm run costs`);
  `docs/STACK.md`; earlier records in `docs/decisions/`; the last load test and SecOps numbers when they bear on it.

Never secrets, `.env`, or personal or health data in the brief.

**The kit's library**: `npm run library -- --list` says which guides a project takes only when it needs them, and when each
helps. A question that touches one (a service mesh, ads, agents of other makers) brings its guide into the brief:
`--show <name>` reads it from the kit to weigh it here; `--add <name>` brings it into the project, only on the owner's yes.

**For the `ai` panel**, also `workflow/guides/AI-AGENTS.md` (*Where AI could make the app better*), `security.egress`,
`sensitive.paths`, and every line in `CLAUDE.md`, the folder notes and `docs/PRODUCT.md` about data that never goes to a model
or leaves the app.
- The brief starts with those rules; an idea that needs such data is out before it is weighed.
- Each advisor names, for each use it proposes: what the person gets, in plain words ("a three-line summary of the week"); the
  cost per use and a month, from the price page; and why code alone would not do.
- "none for now" is a full answer.

## 2. The advisors, apart

At most three, chosen from the panel's roles (`docs/company/ADVISORS.md`) for what this question needs most; say which and
why in one line. More only when the owner asks for them or names them.

Each view is written apart, so no advisor leans on another's. Advisors with reading to do (docs, price pages) each get a
subagent, all in one message, on Sonnet, with the brief and its role; when the brief holds all they need, write the views
yourself, one at a time. Each one:
- before answering, looks up every platform or product fact it relies on in the official docs (a docs MCP server when the
  project has one, otherwise the docs pages) and cites the link; a fact it could not check is marked "not checked";
- answers in 25 lines at most: what it recommends and why; the two biggest risks of each option; the cost a month now and at
  10 times (from the price page); what would change its mind;
- where useful, adds **a pilot** (the smallest real try: what, for how long, the success measure, the cost cap, how to undo
  it) and **two or three official pages** worth reading first;
- may read files and docs, and writes nothing.

## 3. The board's view

- The options against the advisors, a few words each: with cards in the chat that can hold "views", as
  `.claude/skills/advise/shown.md` says; else a table, the options down and the advisors across.
- Explain the trade-off behind a disagreement or a shared constraint. Leave individual positions there.
- The unknowns, and the cheapest way to settle each (often the pilot).
- Your recommendation as the chair, its cost from the advisors' sources, and the links.

Never hide a dissent; never present an unchecked fact as checked.

## 4. Offer the next step

The owner picks:
- discuss: answer their questions, with the advisors' sources at hand;
- read first: the pages;
- a pilot: a `/spike` card with the pilot's measure and cost cap;
- an estimate: `/estimate`;
- or a decision.

## 5. The record, on a decision

`docs/decisions/<date>-<topic>.md`, status **proposed**, then **accepted** or **rejected** with why, on the owner's word. It
holds the question, the options, the board's table, the sources, the cost, the consequences, and *Reopen when*.

- An `ai` decision is `docs/decisions/<date>-ai.md` even when the answer is "none for now" (then `/next` stops asking); each
  use taken becomes a card through `/idea`.
- A roadmap decision also updates `docs/company/ROADMAP.md`; a buy-or-host one adds its line to `docs/company/COSTS.md`.
- The cards it needs come from `/idea`.

No commit from this skill: the record goes in with the first card that builds it.
