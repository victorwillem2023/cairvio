---
name: spec
description: Plan a card in depth and save the plan on its GitHub card without starting a build ("/spec 42", "/spec 42,43"). Writes no code and no local spec file.
tier: build
---

# /spec <card number>  or  /spec <card1,card2>

Use to save a deep design plan on the GitHub card before building (normal cards use `/work <n>`). Writes no code or local `workflow/specs/*.md`.

## 0. Pitch first, when needed

Run `/shape <n>` first when the card has no *Pitch* comment and either `npm run levels -- --needs pitch <effort>` says yes or it starts a new part of the product. Ship the narrowest version first; file the rest as cards for later.

## 1. Read the card and codebase

- `npm run board -- --show <n> --spots`. For flagged churn (`step back:` / `code:`), inspect the rule, callers, and tests; include a warranted reshape before the fix.
- `spike` cards go to `/spike`; `ui` cards go to `/ui`.
- Check `node workflow/tools/pilot.mjs --trends` for repeated problems in the area.
- Check the flow (`docs/anatomy/<flow>.md` if installed), relevant seam (`seams` in `workflow/config/code.json`, plus `tests/contracts/`), `docs/ARCHITECTURE.md` (*Rules and where each lives*), search `docs/MAP.md` (`--find` / `--uses`), and run `npm run verify -- --plan --files <paths>` before choosing checks (`workflow/guides/TESTING.md`).
- **Keep planning reads lean**: start from `git grep -l` or `docs/MAP.md` and read only decision-shaping files (never dump truncated search output files). Scope any research subagent to one narrow question and wait for it — don't duplicate reads, poll it, or kill it mid-run.

## 2. End state first, then owner questions

- Write `End state:` naming the rule, its owning file and callers. Extend an existing rule at its source before introducing another calculation. Say whether this card delivers that design or one step towards it.
- Resolve reversible details from existing patterns; group real product/behaviour/risk/cost questions in one prompt with your recommendation.
- **Two independent designs** when `npm run levels -- --needs designs <effort>` says yes, or the change is hard to undo / introduces a new seam, second kind, flow, or confirmed reshape:
  - Run two read-only subagents in parallel (**smallest change** vs **end state**, ≤ 30 lines each); compare touched files, rules moved, code deleted vs added, reversibility, and rework risk; pick/combine and note what was rejected.
- **Only when applicable:**
  - Phone surfaces (`npm run surfaces`): state what the phone shows alongside desktop (`views` in `workflow/config/rules.json`).
  - Hard-to-undo choice, or one the card goes against (`npm run arch -- --choices`): ask before planning; `/arch` for a big one.
  - AI features: ask plain code vs AI (`workflow/guides/AI-AGENTS.md`, `workflow/guides/AI-SECURITY.md`).
  - App map, stored data/migrations, permissions, screens (4 states), email/payments/uploads/jobs/dates, untested code, work packages, or sensitive files (`sensitive.paths`): read the matching sections of `.claude/skills/spec/when.md`.
  - Large prerequisite refactor: propose a separate card linked with `--depends`.

## 3. Save the plan on the card and stop for a yes

Present the plan in chat per `npm run levels -- --replies` (`workflow/guides/WORDS.md`), naming consequential choices even in `plain` mode and ending with `Needed from you:`. In `plain` mode, use everyday product English only — no file paths, code/symbol/flag names, `Files that change`, or `Checks` in chat (expand on `"details"`). Put `## Files that change`, `## Decisions` (`- Choice — reason`; `- Proposed: …` if unresolved; never add choices silently after approval), checks, and docs into the saved GitHub plan (`technical`/`detailed` shows them in chat, with a plain lead and grouped areas in `technical`). Optional checks may be adjusted with a reason; mandatory checks cannot be waived.

On the owner's yes, save the approved plan:
`npm run board -- --plan-save <n> --touches "<files>" --approved --text "<concise plan>"` (or `--body-file <file>`), and move the card to *Ready* (`npm run board -- --move <n> "Ready"`). For a draft before approval, omit `--approved` and leave its column unchanged.

Tell the owner they can start anytime with `/work <n>` (or `/build <topic>` to resume).
