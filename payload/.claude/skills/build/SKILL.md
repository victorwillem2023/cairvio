---
name: build
description: Build or resume a card/topic in its session worktree from the approved plan on GitHub ("/build <topic>", "/build 42"). Normally invoked automatically inside /work.
tier: build
---

# /build <topic or card number>

Standalone or resume entry for building an approved card in its session worktree. Normally `/work <n>` plans and builds in one chat without needing to switch to `/build`; use `/build` when resuming a session in a dedicated tab or after a `/spec` pass.

For several topics at once (`/build a b c`) or multi-package specs, read `.claude/skills/build/several.md`.

## 1. Load the approved plan

- Find the linked card (`git config --get branch.<topic>.card` or the card number passed) and read its saved plan:
  `npm run board -- --plan-show <n>` (fall back to a legacy `workflow/specs/<topic>.md` only if one exists).
- Stop if no approved plan exists or open owner questions remain — ask the owner first.

## 2. Session worktree

- **Already in the worktree** (`git branch --show-current` is the topic): run `node workflow/scripts/session.mjs --adopt --card <n> --approved`.
- **Existing worktree**: run `node workflow/scripts/session.mjs --resume <topic>`, check diff/conflicts, and continue without resetting.
- **Missing worktree**: check `npm run board -- --room` (stop on `STOP` unless the owner approves proceeding), then run `node workflow/scripts/session.mjs <topic> --card <n> --approved` (add `--on <base>` when stacked).

## 3. Build, tests first

- **When `retry.enabled` is true in `workflow/config/models.json`** and the plan has no creative part, run `npm run build:loop -- <card>` once and stop for owner verification; it owns validation, targeted repairs and review. If your host cannot run it, print the exact command as the handoff. Do not start another repair loop inside it.
- Otherwise **build directly in this chat** for small/medium cards when it runs on the model for that kind of work and touches no sensitive file; otherwise spawn a fresh builder subagent (`npm run models -- build`, or `npm run models -- build kind=creative` for the plan's creative part).
- Rules for every builder:
  1. Work ONLY in the session folder (never edit main or another session).
  2. Run `node workflow/scripts/session.mjs --beside <topic>`, read `CLAUDE.md` of every folder you touch, and refresh `npm run verify -- --plan` once affected paths are known.
  3. Follow the planned verification method (`workflow/guides/TESTING.md`): write lasting tests first in the feature's existing test file when required, or reuse existing checks / run the planned one-off check.
  4. Fix related in-scope problems in the same change; list unrelated findings separately.
  5. After two failed attempts on the same issue, run `node workflow/tools/models.mjs build attempts=2` and report any recommended handoff.
  6. Run affected tests once per edit and `npm run gate` once at the end until green — skip redundant re-runs or benchmarks unless asked (check deeper only for hard-to-reproduce bugs or risky changes). Leave any failing `signoff` on sensitive files for the owner; never run `signoff` or edit `SIGNOFFS.md`, and never re-run hoping a flaky test passes.
  7. Start what opens windows, uses the graphics card (`--screen`) or keeps the computer busy for minutes in the background, as `cairvio turn --for "<what, in plain words>" [--screen] [--quiet] -- <command>`: it may wait its turn. `--quiet` when it takes the mouse or the screen. The gate does this itself.
  8. On a material departure from an approved rule, record `cairvio board --decision <n> --propose "<rule>" --reason "<why>" --location <file:line>` (`--supersedes <id>` when replacing one) and stop for the owner; never commit or push.

## 4. Independent review before each handover

Follow `try-it.md` (including after numbered feedback). Only on explicit "finish it" or "commit and push" run /ship.
