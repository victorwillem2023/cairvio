---
name: work
description: Work one or several board cards from start to finish in one chat ("/work 42", "/work 12 14 15", "/work bugs"): plan for a yes, build in parallel worktree subagents, hand over, ship on done.
tier: build
---

# /work <card> [<card2> <card3>]  or  /work bugs  or  /work (no number: what to build next)

The single coordinator entry for cards. Runs in one chat from the main folder — no switching chats between plan, build, feedback, and ship. Never commit before the owner says done.

## 0. What waits from outside

Run `node workflow/scripts/session.mjs --sync; npm run updates -- --short`.
- Mention a **security alert** first and ask whether to handle it before the card.
- Note any update needing the owner in one line; skip quiet updates.

**No card given**: run `npm run board -- --next 3 --draw`, show the full figure once (not when it says the window draws it), and ask which card(s) to start (add a reason only where it helps choose). Mention unrated/inbox notes in one line. Never read the whole board.

## 1. Read and group the card(s)

- Run `npm run board -- --show <n> --spots` for each card (never read the whole board). With `project.repos` configured, qualified refs (`route#12`, `place#7`) target linked repos on the shared board; you may read sibling repos' `docs/MAP.md` and source read-only, while code edits always happen in the owning repo's worktree (`session.mjs --link <topic> <alias>` temporarily links a sibling package for local testing, and must be `--unlink`ed before `--finish`).
- For **multiple cards** (`/work 12 14 15` or `/work bugs` from `npm run board -- --list bug`), run `npm run board -- --together <n,m,...>` and sort them using `.claude/skills/work/together.md`: **combine** (small/coupled cards on the same part → 1 worktree), **stack** (`--on <topic>` if a base card is built and waiting), or **side by side** (independent cards on separate files → up to `board.wip` parallel worktrees).
- Check each card in order:
  - **Closed / Done / someone else's**: say so and stop for that card.
  - **Already started locally**: check `node workflow/scripts/session.mjs --resume --card <n>`. Reuse matching worktrees (read the saved plan with `npm run board -- --plan-show <n>`); never reset local work.
  - **Blocked**: show the reason and ask if unblocked.
  - **To sort**: picking it is the yes (`npm run board -- --accept <n>`).
  - **Missing type / effort**: infer type from intent (ask only if it changes what gets built); set missing effort with `npm run board -- --rate <n> effort <small|medium|large>`.
  - **Untested legacy code**: start with characterization tests pinning current behaviour (`workflow/guides/TAKEOVER.md`).
  - **Flagged churn (`step back:` / `code:`)**: inspect recent changes, rule, callers, and tests once. If one design flaw drives recurring fixes, lead with a failing example and concrete reshape before the fix; if the design holds, record `npm run anatomy -- --kept "<part>"` after approval and omit the internal audit from a `plain` reply.
  - **Dependencies (`needs first:`)**: follow `together.md` (stack on a built base, combine if close, or offer the prerequisite card first). Record newly discovered dependencies with `--depends <n> <m>`.

## 2. Plan once, then stop for a yes

Do **not** write a local `workflow/specs/*.md` file — the GitHub card holds the plan.

- Route special types: `ui` → `/ui <n>`; `spike` → `/spike <n>`; plan-only request (no build yet) → `/spec <n>`.
- **Keep planning reads lean**: start from `git grep -l` or `docs/MAP.md` and read only files that shape the plan — never dump truncated search output files or read whole-repo inventories. If you delegate research to a subagent, give it one narrow question and wait for its result: never duplicate its reads in parallel, poll its status, or kill it mid-run.
- With a module map (`npm run arch`), confirm each touched file fits (`npm run arch -- --where <file>`) or propose a map change first (`--propose`). Run `npm run verify -- --plan --files <paths>` before choosing checks (`workflow/guides/TESTING.md`).
- **How the plan reads** (check `npm run levels -- --replies`, per `workflow/guides/WORDS.md`, or an inline `"plain"`/`"tech"`/`"detailed"` override):
  1. **Chat (`plain`, default)**: everyday product English only — one example of what changes, what stays working, and any consequential choice, risk, or trade-off (resolve reversible details yourself). **Never** put file paths, code/symbol/flag/env names, `Files that change`, `Checks`, or "design holds" churn notes in chat; strip backticked code names or filenames before sending.
  2. **Saved GitHub plan (Step 3; in chat only for `technical`/`detailed` or `"details"`)**: `## Files that change` (backticked path + goal), `## Decisions` (`- Choice — reason`; `- Proposed: …` if unresolved; never add choices silently after approval), and checks/outcomes. In `technical`, keep the lead plain with no inline code pills and group large file lists by area.
  3. When `npm run models -- build` names another model for creative work, end the plan with `Kind of work:` code, creative (screens, pictures, music, stories) or both with what belongs to each. The owner can change it; save it with the plan.
  4. For multiple cards: state once whether they run combined, stacked, or side by side.
  5. Include `npm run picture -- <topic> --files a,b` only when it adds structure or a warning (nothing to copy when it says the window draws it).
  6. End with `Needed from you:` and one clear ask (or numbered choices, recommendation first).

> **#42: the receipt shows a different total than the basket** (small bug)
> Three shirts on the "3 for 2" deal cost 54 euros in the basket but 81 on the receipt. That happens because the receipt
> adds up the prices itself and never sees the deal. I'd have it use the basket's total, so both say 54,
> and test the deal on both screens.
> Needed from you: a yes to this fix.

Stop and wait for the owner's yes.

## 3. Save plan to card and build via fresh subagent(s)

On approval, stay in **this same chat** (no chat hopping):

1. **Check WIP room**: `npm run board -- --room`. If `STOP`, list work in progress and ask which to finish or park before starting new sessions. Never start more new parallel sessions than the remaining free slots `--room` reports (total in progress must not exceed `board.wip`).
2. **Save the approved plan on each GitHub card**:
   `npm run board -- --plan-save <n> --touches "<files>" --approved --text "<concise plan>"` (or `--body-file <file>`; include goal/end state, touched files, concrete test cases, and any open notes).
3. **Create session worktree(s)**:
   `node workflow/scripts/session.mjs <topic> --card <n> --approved` (add `--security` when security triggers apply; use `--card 12,14` when combined; `--on <base>` when stacked; at most the remaining free slots from `--room` in parallel).
4. When retry is enabled and the plan has no creative part, run `npm run build:loop -- <card>` in each session. Run local builds serially. Report stops and preserve checkpoints. Otherwise delegate independent worktrees in parallel to fresh builders from `npm run models -- build`, or `build kind=creative` for creative work (tiny fixes can run directly). For both, build the code first and then the creative part in the same worktree; what can't be split is creative, and feedback goes to the builder of that part:
   - Give each builder ONLY: the approved plan text, the compact `verify --plan` output, the absolute worktree folder path, and these rules:
     - Work ONLY in `<folder>` (never edit main or another session).
     - Run `node workflow/scripts/session.mjs --beside <topic>` and read `CLAUDE.md` of touched folders first.
     - Refresh `npm run verify -- --plan` once affected paths are known. Follow the planned verification method (lasting tests first in the feature's test file when required, or reuse/run the chosen check), fix related in-scope issues, and run `npm run gate` until green (a failing `signoff` check on sensitive files is the owner's step: leave it failing and report it, never run `npm run signoff` or edit `SIGNOFFS.md`).
     - Report what changed, check results/gaps, questions, and **never commit or push**. On a material departure, run `cairvio board --decision <n> --propose "<rule>" --reason "<why>" --location <file:line>` (`--supersedes <id>` if replacing) and stop for the owner.
   - *(If the owner explicitly wants a separate Orca tab/chat for a card, `/build <topic>` still works standalone.)*

## 4. Hand over and handle feedback (same chat)

- For each worktree follow `.claude/skills/build/try-it.md`, including independent review before each handover. Stop while the owner tries it.
- **Feedback rounds**: route each numbered note (by card/topic when multiple are active) back to that worktree's existing builder subagent, re-run `npm run gate`, and hand over again. `"ok"` or `"continue"` is not `"done"`.

## 5. Finish only when the owner says done

On an explicit `"finish it"`, `"finish #12"`, `"finish all"`, or `"commit and push"` on its own line:
- Run `/ship <topic>` for each finished session (ship a stacked base first).
- Never push until the owner says push (`node workflow/scripts/session.mjs --push`).
