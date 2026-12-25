---
name: next
description: What to do now, safe at any moment ("/next", "what now?", "which cards go together?"): what waits, where things are, the cards to start. Changes nothing until you pick.
tier: fast
---

# /next

Change no file or label. Start nothing until the owner answers. Offer only commands installed in this project.

## Specific requests

- `/next resume [topic]` or where to continue? Run `node workflow/scripts/session.mjs --resume [topic]` (for a card use `--resume --card <n>`). Give the existing folder and next check. With several matches, ask which to resume. Never create or reset a session. If none match, check the last stopping note.
- Which command? Check `node workflow/tools/status.mjs --commands`, then *The commands, by stage* in
  `workflow/guides/WORKFLOW.md`. Give the command and one line explaining it.
  For a missing skill, explain that `node <kit>/install.mjs . --update --with <part>` adds it.
- `/next board` or a request for the full board? Run `npm run board -- --next 3 --draw`. Show only the figure between
  `figure:` and `end of figure` unchanged in a code block, or nothing when that line says the window draws it. If absent, give the reason in one line.
- Which cards go together or can run side by side? Run `npm run board -- --together`. Return only its pairing
  lines before the figure, including "nothing says any of these go together" when applicable. Read no card.

Stop after answering a specific request.

## Otherwise, gather facts privately

1. Run `node workflow/tools/status.mjs`, `node workflow/scripts/session.mjs --resume` and `npm run updates -- --short`. A recorded pass is historical.
   Ignore updates that merge themselves. Check any claim about git in the last session's note against git. If `status.mjs` or `board --next` reports linked-repo sessions, local links, or package version drift, factor them into the recommendation.
2. Run `node workflow/tools/stage.mjs` and `npm run phase -- --next`. Consider a phase change only for
   `New:` or `The facts fit ...`. Explain the tradeoff if relevant. Only the owner changes `workflow/levels.json`.
3. Run `npm run board -- --next 3 --draw`. Read the notes, current work, goal, unlocks and ranking together.
   Ignore stale notes pointing at finished cards. Leave file churn and any reshape investigation to the card's
   `/work` plan. A `code:` line naming an existing prerequisite puts that card ahead of the affected one.
4. With an app map, check `npm run board -- --gaps`. When `npm run levels -- --needs upkeep small` says no,
   consider `/docs catch-up` after five commits. Count with `git rev-list --count <docs/.caught-up hash>..HEAD`,
   using `--since=<its date> HEAD` after a squash or the last guide or map commit if the file is absent.

## Pick one next step

- Security alerts come first. Address conflicts, pending approval and unfinished checks before starting work.
  For a waiting `arch:` proposal, show the proposal number and how to review it (`npm run arch -- --proposals`). Only the owner approves or declines.
  For failing checks or a refusal, offer `/check`. On `STOP:` or above the work limit, only finish, try or park
  current cards. Name the ones involved. Never suggest starting another, even as an alternative.
- Use local session evidence to resume a relevant card before new work. Age alone never means abandoned. Leave cleanup to `/tidy`.
- Prefer trying a built card, especially when it unlocks work. A card that starts on top of another can proceed
  before its check. Use the actual dependency when explaining the choice.
- Follow the chosen goal and current wave, allowing an urgent exception flagged by the board. Use the full
  `today:` command (`/work <cards>`) to fill free slots, or the top ranked card if absent. Mention an unlock
  only if it explains that choice. Explain measured effort only on request. Break ties through `/tidy`, never
  by card number.
- For a due, missing, stuck or finished goal, missing cards or a missing finish line, prefer `/tidy focus` over
  general upkeep. Group decisions, unsorted cards needing approval and gaps under `/tidy`. Use `/tidy sweep` if over
  half the startable cards lack value or open cards exceed `board.backlogMax` (default 30).
- When relevant, use the stage's suggestion (`/retro`, `/advise roadmap`, `/advise ai`, `/launch`, `/market`).
  Include relevant persistent `Investigate:` trends from `node workflow/tools/pilot.mjs --trends` when picking work.
  Consider `/anatomy` for an overdue flow review only after current work. With nothing to start, offer `/idea`
  or `/shape` from `docs/PRODUCT.md`. No product document and no cards? Offer `/setup`.

## Answer once

Show the full board once, including the goal, lanes, commands, dependencies and pairings. Copy everything between
`figure:` and `end of figure` unchanged into one code block. For `figure: none`, or when the window draws it, skip the block.

Follow with one short question recommending one action (use `today:`'s `/work <cards>` to fill all free slots).
Add at most one sentence if a reason or risk is missing from the figure. Put an urgent security warning before
the figure. Never recap the lanes, repeat a command, list alternatives again or paste the tool notes. If the
board already explains the choice, ask “Start the highlighted session?” (or “Start `/work <cards>`?” for
multiple free slots). With no figure, give the next action and its reason in plain words.
If a check matters more, the entire reply after the board could be

> Needed from you: try the router map files (#985) first?

Accept yes, a number or card ref(s). "Not now" ends it. On a choice: if a launcher or orchestrator is configured in
`workflow/config/sessions.json`, start it with `node workflow/scripts/session.mjs --chat "<command>"` (routes parent
and linked child repos automatically) and report; otherwise follow parent-repo commands here and report the folder and
command `session.mjs --chat` prints for any linked child repo.
