---
name: ship
description: Finish a session once the owner says it is done: gate:ship, fresh-eyes review when due, docs check, one commit on main (or PR). Never before.
tier: build
---

# /ship <topic>

Run ONLY after the owner has tried this version (handed over via `.claude/skills/build/try-it.md`) and explicitly said done (`"finish it"`, `"commit and push"`, or a yes to your question to save it: `"yes, save it"`, `"yes, looks good"`). Never treat a loose `"ok"` or `"continue"` as done. One yes covers the whole finish: a check or review that stood in between needs no second one.

Work in the session folder `../{{PREFIX}}-<topic>` (or the orchestrator folder from `session.mjs --list`).

## 0. Check main

In the main folder, run `node workflow/scripts/session.mjs --check-main`.
- If only uncommitted docs/settings remain in main:
  - `commits.notes: "own"` (default): run `node workflow/scripts/session.mjs --commit-notes "<Area: what changed>"`, then re-run `--check-main`. If its quick gate fails, stop and offer `/check`.
  - `commits.notes: "with-feature"`: run `node workflow/scripts/session.mjs --carry-notes <topic>`.
- If code is left uncommitted in main, stop and tell the owner.

## 1. Check plan & first Look

- Read the linked card's saved plan (`npm run board -- --plan-show <n>`, or a legacy `workflow/specs/<topic>.md` if present).
- For a first approved UI draft, follow `.claude/skills/ui/first-look.md` in the session before the gate.

## 2. Ship gate & fresh-eyes review

1. Run **`npm run gate:ship`** and **`npm run verify -- --plan --ship`** (or reuse current results for the same final diff) in the session folder. Stop and report output if the gate fails or mandatory checks/evidence are missing.
2. Run the independent review step in `.claude/skills/build/try-it.md` on the final change. Reuse its current pass. If a repair changes behaviour, hand over again and await a new "done". If finish brings in changes, repeat verification before retrying.
3. **Sensitive files** (gate's `signoff` line): review is mandatory. Stop and hand the owner the files, sources, and `cd <session folder> && npm run signoff` to run themselves. Never run `signoff` yourself.

## 3. Docs check

Confirm expected docs (`README.md`, guide parts unless deferred by `npm run levels -- --needs upkeep <effort>`, `docs/ARCHITECTURE.md`, `docs/code/<folder>.md`) are updated in the session diff. Never rebuild `docs/MAP.md` by hand — `--finish` regenerates it on top of main.

## 4. Subject & finish

1. Propose `Changelog: <Area: what changed>` (and a short body) for approval. Keep the approved subject and Co-Authored-By line.
2. Check `session.flow` (`direct` or `pr`; `pr` opens a pull request, so the owner says both "done" and "push"), then run:
   `node workflow/scripts/session.mjs --finish <topic> --subject "<approved subject>" --body "<body>"`
   - Ship a stacked base before its child; pass `--partial "<what is left>"` if the card stays open.
   - Relay the automatic quality pilot report when printed at landing. Say whether follow-up fixes improved and what remains uncertain.
   - **Direct**: commits once on local main; report unpushed count. Run `node workflow/scripts/session.mjs --push` ONLY when the owner says push.
   - **PR**: report link and checks; run `node workflow/scripts/session.mjs --merge <topic>` only on the owner's own "merge it", once checks and required approvals are green. Never approve one yourself.
   - **Package** (`npm run surfaces` includes `package`): after landing on main, offer `node workflow/tools/release.mjs patch|minor|major`.
