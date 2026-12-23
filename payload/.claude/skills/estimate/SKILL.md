---
name: estimate
description: What a change would really take before deciding ("/estimate 23", "/estimate <idea>"): the work, the costs now and at 10 times the users. Read-only.
tier: build
---

# /estimate <card number>  or  /estimate <a change in a sentence>

**Which command**: `/estimate` says what one change costs in work and money; `/advise` helps choose between options.
- A question that is really "which should we pick?" goes to `/advise`.
- When the estimate turns up a real choice (paid or self-hosted, this platform or that), say so, and offer `/advise` with the
  options and the numbers found here.

## 1. What it is

The card (`npm run board -- --show <n>`) or the sentence, used to establish what the user will get, and the smallest
version of it. Ask one question when the size depends on it ("live for all coaches, or one at a time?").

## 2. What it touches

From the map, not by reading code whole: `npm run map -- --find <word>`, the rules in `docs/ARCHITECTURE.md` (by `grep -n`),
`launch` in the config, and `docs/run/ENVIRONMENTS.md`. List the parts: screens, server, data (a new table, a migration),
outside services, infrastructure (new resources under `infra/`), the AI wrapper.

## 3. The work

- The cards it becomes, each with `effort: small | medium | large` and why.
- What must come first: a migration, or a spike for the unknown part.
- The hours you would plan for it, as a range, and what makes it the high end.

## 4. The money

A table, one row per new or changed cost: what, the provider, now a month, at 10 times the users, one-off, the source (the
price page, read now: `CLAUDE.md`, *Docs before memory*), and the date. Start from `npm run costs`, the real bill today, so the
answer is "from €38 to €61 a month", not a number in the air. Count:

- servers, storage, data transfer out, a bigger database plan, a new managed service;
- outside APIs per use (maps, routing, email, SMS, payments' fees), with today's use from the analytics or the logs;
- AI calls: tokens per use times uses, at the prices in the settings (`AI_PRICE_INPUT_USD_PER_MTOK`,
  `AI_PRICE_OUTPUT_USD_PER_MTOK`; checked against the price page), against the cap (`AI_MONTHLY_BUDGET_USD`);
- your hours each month to run it (updates, data refreshes, the support questions it will bring), at the rate in
  `docs/company/COSTS.md`.

Where options differ (paid or self-hosted), write them as JSON and run `npm run costs -- --compare <file>`
(`docs/run/BUY-OR-HOST.md`).

## 5. What else it brings

Only what applies, one line each. For `project.audience: me`, leave out what only matters for other people.
- Personal or sensitive data (`workflow/guides/SENSITIVE.md`, a sign-off).
- A new outside service to list (`security.egress`, the privacy record).
- A new attack surface: an upload, a public endpoint.
- Email, payments, uploads, scheduled jobs or time zones: what each needs built (`workflow/guides/COMMON.md`).
- Load and performance (a load test before release), monitoring and alerts, backups of new data.
- A migration that cannot be undone.
- Support and docs, a price change for users, lock-in to one provider, and the law (a medical claim, payments).

## 6. The verdict

The cheapest way to get most of the value, the full version, and what you would do; whether it is worth it at this stage
(`docs/company/ROADMAP.md`). Keep the tables. Give the consequence for the decision without quoting the same figures again.

> Sharing a finished ride lets coaches review it without paying for live map updates. I'd start there unless they need to intervene during the ride.
> Needed from you: shape the cheap version first (my pick), or plan the full one?

Use the relevant next step in that question. Skip a second menu.
- `/shape` it;
- a `/spike` for the unknown part;
- `/advise` for a choice with real trade-offs (the panel gets this estimate's numbers);
- `/spec` when it is clear.

On the owner's yes, put the estimate on the card as a comment headed **Estimate**, with the date:
`npm run board -- --comment <n> --body-file <file>`.

**This project's own**: when `.claude/project/estimate.md` exists, read it before you start: it holds this project's own steps and rules for /estimate, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner. The kit's updates never write that file (`.claude/project/README.md`).
