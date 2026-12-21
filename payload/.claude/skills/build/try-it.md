# Handing a build to the owner to try

Used by `/build` step 5, `/work` step 4, `/ui` stage 2, and every feedback round. Give one link or command and concrete steps.

## Independent review

Before every handover, catch up with main (`node workflow/scripts/session.mjs --catch-up <topic>`). In the session run the gate then `node workflow/tools/review.mjs --run [builder]`. It uses the review model and agent from `workflow/config/models.json` (including `overrides.independentReview`); pass the actual writer model or role whenever the reviewer could match a writer (the run fails closed if independence is not established). If the configured agent is unavailable, stop and name it. Never submit your own verdict.
- Ready or skipped: continue. If inputs change, repeat before handover. Include fixes, observed checks and uncertainty in plain words.
- Repair (exit 2): send all evidenced blockers to the builder together. Fix within plan, add regression protection, rerun gate and review. Two repair rounds maximum. Never relax checks, expectations, limits or sign-offs.
- Owner (3), scope change, disputed evidence or unavailable review: stop and explain the decision or blocker (handover prints the decision summary and holds *Waiting for your check* until resolved). Resume with updated requirements. Advice never blocks.

## 1. Make it ready to try

**Link only to a visible change.** For rules, calculations, APIs, data or a placeholder screen, give the try command alone.

- **It shows something new on a screen** (the spec's "What the user sees" names a screen this change adds or changes): run
  `node workflow/scripts/session.mjs --serve <topic>` in the main folder. It starts the session's dev server in the background,
  waits until the link answers, and prints it. When the server does not come up, it stops with the server's last lines: fix
  that first, and never hand over a link that does not open. For a check on the owner's phone add `--lan` (it prints the
  address on the Wi-Fi), and for a check that needs their real data add `--copy-data` (it runs on a copy; the real data is
  never opened). Never edit the session's `.env` for either: both end by themselves when the server is stopped.
  **Reuse existing walks or inspect directly** (the ui module): reuse a matching `tests/smoke/*.json` walk when a user journey changed (write a new walk for a new critical path, `"critical": true`, and run `cd <session folder> && node workflow/scripts/walk.mjs <topic>`). For **visual-only or copy changes**, inspect the rendered result directly with `workflow/scripts/browser.mjs` or `shots.mjs` when a browser is available (state viewport, action, and observed result); if no browser is available, state what remains for the owner. Fix any failed walk or `smooth.mjs` STUTTERS before handover; report timed walk before/after numbers (`npm run speed -- --walks`) when applicable.
- **It has no screen** (rules, a calculation, an API, an import): run an existing project command directly when one covers it (for rewrites, run on the same inputs before and after with `npm run measure` where applicable; parity alone does not prove new requirements). Only write a temporary script, `workflow/specs/<topic>.try.<ext>` (gitignored, cleaned at `/ship` and abandon, preserving owner files), when no existing command fits. Use synthetic data or approved `--copy-data`, run the real code, and print readable results. Give the command with `cd <session folder> &&` in front.
- **Both** (a new screen and rules behind it): the link, and the command for the cases the screen cannot reach yet.
- **A server or screen change** (a new route above all) ends with `npm run starts` passing in the session folder: the page opens
  on the dev server and the built app. A walk of a path a person cannot do without gets `"critical": true`.

## 2. The message: open, try, done

Aim for a one-minute check. Use everyday product words without file paths, code/symbol/flag names, or test filenames (`workflow/guides/WORDS.md`; strip code names before sending). Include only these parts.

1. **Open**: the link, or the one command to paste.
2. **Try this**: one action and its expected result for a simple fix. For multiple cases or risk, give two or three numbered steps. Each gives exactly what to type
   or click, with the real values, and exactly what should appear, with its numbers. Never "check that it looks right": say
   what right is, from the tests or from running it yourself, never from a guess. Use the owner's own numbers last where relevant.
3. **What changed** includes the full figure when supplied, plus plain-word check evidence: what ran and passed, any skipped/unavailable checks, and manual observations labelled separately (reusing gate results; never counting a planned check or owner step as a pass). Show each Watch finding once.
4. **Not in this card**, only when something is: what is missing on purpose, a line each with its card (sorted as below).
5. **Needed from you:** the builder's *Questions* first, numbered, each a choice with your pick first and what each answer
   would change; then "say **done** when it works, or tell me what is wrong".

> Open: http://127.0.0.1:5174/plan
> Try this: you can now make a training plan from a race date.
> 1. Type 10 km, race on 1 March, three free days, press Make plan: 14 weeks; the longest run in week 1 is 5 km.
> 2. Pick a race date last week: it refuses and says the date has passed.
> 3. Your own race and your usual week: would you follow this plan?
> Not in this card: a plan for two races (#61).
> Needed from you: say done when it works, or tell me what is wrong.

On "details" only: the edge cases with what each gives (the spec's cases and the tests), each changed file in words
(`npm run picture -- <topic> --built --words`), and the server log as `--serve`
printed it (`node workflow/scripts/logs.mjs <topic> --follow`; a reference on the screen goes to `/debug`).

Before sending: write the change in plain words, `workflow/specs/<topic>.brief.txt` (form: tools README,
*picture*; a `Step:` per changed app file, a `Why:` per file the plan did not name; six words a card value, ten a step; a `brief: too long` line: shorten it, nothing is cut; each `names:` line: add the name to `workflow/names.json`, four words at most, said like a noun that can start a sentence ("Map around the start", not "Map loaded round start"), and commit it with the change), then `node workflow/scripts/session.mjs --handover <topic>` (main comes in: fix a
clash, rerun; the card goes to *Waiting for your check*; a Watch `verdict:` goes in the message, and its figure goes in part 3).

### Feedback that comes from the orchestrator

With Orca (`workflow/guides/ORCHESTRATOR.md`) `--serve` opens the link in the session's own browser tab (`--phone`: as a phone),
and the owner's feedback may arrive without a typed list:

- **A clicked element** (Orca's *Annotate*): its HTML, styles, a picture and often the source file and line, with a few words.
- **Notes on the diff**: comments on lines of the change, sent as one batch.

Each one is an item of the round, like a line of the numbered list. Number them yourself in your answer ("1. the chip you
clicked: ...") and answer every one: done, or why not. An element with no words: ask what should change, never guess. The
source line it names is where to look first, not proof the fault is there.

### Open points are sorted, and only new work becomes a card

Before the message, sort every *Later* item, every doubt and anything noticed and left out, without asking. Most are not new
work, and a card for each makes the goal grow without end:

1. **Inside the card**: the card or its spec says it ("the day hike and the climb trip both use it"), or it belongs to it
   (CLAUDE.md, *How we work*): back to the builder, done before the hand-over, one `Also fixed:` line. Much bigger: asked when found; one still open here: first under *Needed from you*.
2. **A decision** (a name, a wording, a trade-off): under *Needed from you*, with your recommendation.
3. **Routine** (what `/docs catch-up`, the map or a check does by itself): no card, not mentioned.
4. **Unrelated new work**: search first (`npm run board -- --search "<2-3 main words>"`); an open card with the idea gets a comment, never a
   twin. Otherwise one card (`.claude/skills/idea/SKILL.md` steps 2 to 4: your labels, no question, a short body,
   `Depends on: #<this card>` when it builds on it, a `Touches:` line, and its value and effort), never `--unsorted`: the owner
   trusts this sorting, so it is done, not asked. While a goal is picked (`npm run board -- --plan`), only work its finish
   line needs becomes a card, put in the goal (`--focus --add <n>`). Anything else, and a path nobody asked for, is no card:
   one comment on this card (`npm run board -- --later <n> "<what>"`), which `--next` offers as a card for one yes when the goal is done. With no
   goal it joins the backlog, ranked by its labels.

The message lists them under *Not in this card* ("#612 in the goal: the finish line needs a typed start to work for trips;
maybe later: a way down by another valley"), and one line: "Say 'drop #n' or 'make it a card' to change one." No question:
on such a word, `--close <n> "<reason>"`, or the card.

## 3. After the check

- **How it felt**: with the page's events in the log (`src/web/feel.ts`), read `logs.mjs <topic> --page` after each try
  yourself; the owner is asked only whether anything felt off. Measure repeated feel issues (*Feel*) and get approval for a revised plan.
- A `third round` line is private. On any repeated failure reproduce it, contrast the last fix with a failing
  test and trace callers. After two failed fixes run `node workflow/tools/models.mjs build attempts=2`.
  No blind retry. If the design caused it, propose one revised plan naming the rule, its new home, callers
  and test. Wait for approval. Otherwise fix within approved scope and verify both cases.
- A change after the owner tried it (feedback, or a review fix in `/ship`) that changes **what it does** (other numbers, other
  rules, another screen) needs a fresh hand-over. Keep the link, updated figure, affected checks and request for confirmation. Skip unchanged instructions unless needed to reproduce the change. Only a change that keeps the behaviour
  the same (a rename, a test, a comment) needs no new check.
- "done", "finish it", "commit and push" mean done. "continue", "ok" or "next" while a card waits for the check do not: ask
  whether it works.
