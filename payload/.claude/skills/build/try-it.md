# Handing a build to the owner to try

Used by `/build` step 5, `/work` step 4, `/ui` stage 2, and every feedback round. Give one link or command and concrete steps.

## Independent review

Before every handover, catch up with main (`node workflow/scripts/session.mjs --catch-up <topic>`), run the gate, then run `node workflow/tools/review.mjs --run [builder]` in the session. Pass the writer model/role when you know it. An approval holds while the change stays the same, also after a commit or when main moved, so don't polish for advice afterwards: each addition costs a look. No answer from the reviewer (an unusable one is asked again by itself): ask the owner at once which of the reviewers it lists does it (`--by <role>`), or to try again; never submit your own verdict.
- Ready or skipped: continue. Include fixes, observed checks, and uncertainty in plain words.
- Repair (exit 2): send all evidenced blockers to the builder together, fix within plan with regression coverage, rerun gate and review (2 repair rounds and 5 looks max; never relax checks, expectations, limits, or sign-offs).
- Owner (exit 3), scope change, or disputed evidence: stop, show the decision summary, hold *Waiting for your check* until resolved, and resume with updated requirements. Advice never blocks.

## 1. Make it ready to try

**Link only to a visible change.** For rules, calculations, APIs, data, or a placeholder screen, give the try command alone.

- **Visible screen change**: run `node workflow/scripts/session.mjs --serve <topic>` in main (waits for the link; fix failures before handover). Add `--lan` for phone testing and `--copy-data` for real data (runs on a copy; never edit `.env`).
  - With the ui module: reuse a matching `tests/smoke/*.json` walk (or add one with `"critical": true` for a new critical path) and run the walk against its filename stem in the session folder. For visual/copy changes, inspect via the UI browser/screenshot tool (state viewport, action, observed result; or state what remains if no browser is available). Fix failed walks or `smooth.mjs` STUTTERS before handover; report `npm run speed -- --walks` before/after when applicable.
- **No screen**: run an existing project command (for rewrites, compare before and after with `npm run measure` where applicable). Only write a gitignored `workflow/specs/<topic>.try.<ext>` script when no command fits (synthetic data or `--copy-data`). Prefix the command with `cd <session folder> &&`.
- **Both**: give the link plus the command for cases the screen cannot reach yet.
- **Server/screen change** (especially new routes): `npm run starts` must pass in the session folder.

## 2. The message: open, try, done

Aim for a one-minute check. Use everyday product words with no file paths, code/symbol/flag names, or test filenames (`workflow/guides/WORDS.md`; strip code names before sending). Include only:

1. **Open**: the link or pasteable command.
2. **Try this**: one concrete action + expected result (2–3 numbered steps for multiple cases/risk) with exact inputs and expected values from tests or running it yourself — never "check that it looks right". Put the owner's own numbers last.
3. **What changed**: the full figure when supplied (nothing when the window draws it), plus plain-word check evidence (what ran and passed, skipped/unavailable checks, manual checks labelled separately; never count a planned check or owner step as a pass). Show each Watch finding once.
4. **Not in this card** (only when applicable): deferred items, one line each with its card.
5. **Needed from you:** numbered *Questions* first (recommendation first, what each choice changes), then "say **done** when it works, or tell me what is wrong".

> Open: http://127.0.0.1:5174/plan
> Try this: you can now make a training plan from a race date.
> 1. Type 10 km, race on 1 March, three free days, press Make plan: 14 weeks; the longest run in week 1 is 5 km.
> 2. Pick a race date last week: it refuses and says the date has passed.
> 3. Your own race and your usual week: would you follow this plan?
> Not in this card: a plan for two races (#61).
> Needed from you: say done when it works, or tell me what is wrong.

On `"details"` only: edge cases with observed outputs, each changed file in words (`npm run picture -- <topic> --built --words`), and server logs (`node workflow/scripts/logs.mjs <topic> --follow`; a screen reference goes to `/debug`).

Before sending: write `workflow/specs/<topic>.brief.txt` (`Step:` per changed app file, `Why:` per unplanned file; 6 words per value, 10 per step; shorten any `brief: too long`; add each `names:` entry to `workflow/names.json` as a <=4-word noun phrase and commit with the change), then run `node workflow/scripts/session.mjs --handover <topic>` (fix clashes, rerun; card moves to *Waiting for your check*; include any Watch `verdict:` and figure in part 3).

### Orchestrator feedback (Orca)

With Orca (`workflow/guides/ORCHESTRATOR.md`), `--serve` opens the session tab (`--phone` for phone). Feedback may arrive as clicked elements (*Annotate*: HTML/styles/image/file:line) or batched diff notes. Number and answer each item (done or why not); ask if an element has no words, and treat the named source line as a starting point, not proof.

### Sorting open points (before the message, without asking)

1. **Inside the card**: belongs to the spec/card (CLAUDE.md, *How we work*) → fix before handover, note `Also fixed:` (ask under *Needed from you* only if much bigger).
2. **A decision**: under *Needed from you* with your recommendation.
3. **Routine** (`/docs catch-up`, map, checks): no card, omit.
4. **Unrelated new work**: search first (`npm run board -- --search "<2-3 words>"`); comment on an existing card instead of duplicating. Otherwise create one card (`.claude/skills/idea/SKILL.md` steps 2–4: labels, short body, `Depends on: #<card>` when it builds on it, `Touches:`, value/effort, never `--unsorted`). When a goal is active (`npm run board -- --plan`), only goal-required work becomes a card (`--focus --add <n>`); anything else gets a comment (`npm run board -- --later <n> "<what>"`). List under *Not in this card* with: "Say 'drop #n' or 'make it a card' to change one." (`--close <n> "<reason>"` on drop).

## 3. After the check

- **How it felt**: read `logs.mjs <topic> --page` yourself; ask the owner only if anything felt off. Measure repeated issues and get approval for a revised plan.
- A `third round` line is private. On repeated failures, reproduce with a failing test, trace callers, and after two failed fixes run `node workflow/tools/models.mjs build attempts=2`. No blind retries; propose a revised plan if the design caused it.
- Any post-feedback or `/ship` review fix that changes **behaviour** needs a fresh handover (link, updated figure, affected checks, confirmation). Pure refactors/renames/tests/comments need no new check.
- "done", "finish it", "commit and push" mean done. "continue", "ok", or "next" while waiting do not — ask whether it works.
