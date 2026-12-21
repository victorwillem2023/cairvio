---
name: spec
description: Plan a card in depth and save the plan on its GitHub card without starting a build ("/spec 42", "/spec 42,43"). Writes no code and no local spec file.
tier: build
---

# /spec <card number>  or  /spec <card1,card2>

Use when you want a deep design plan saved on the GitHub card before building (for normal cards, `/work <n>` plans and builds in one chat). Writes no code and no local `workflow/specs/*.md` file.

## 0. Pitch first, when needed

Run `/shape <n>` first when the card has no *Pitch* comment and either `npm run levels -- --needs pitch <effort>` says yes or it starts a new part of the product. Ship the narrowest version first; file the rest as cards for later.

## 1. Read the card and codebase

- `npm run board -- --show <n> --spots`. For flagged churn (`step back:` / `code:`), inspect the rule, callers, and tests; include a warranted reshape before the fix.
- `spike` cards go to `/spike`; `ui` cards go to `/ui`.
- Check `node workflow/tools/pilot.mjs --trends` for repeated problems in the area.
- Check the flow (`docs/anatomy/<flow>.md` if installed), relevant seam (`seams` in `workflow/config/code.json`, plus `tests/contracts/`), `docs/ARCHITECTURE.md` (*Rules and where each lives*), search `docs/MAP.md` (`--find` / `--uses`), and run `npm run verify -- --plan --files <paths>` before choosing checks (`workflow/guides/TESTING.md`).
- **Keep planning reads lean**: start from `git grep -l` or `docs/MAP.md` and read only decision-shaping files (never dump truncated search output files). If using a research subagent, scope it to one narrow question and wait for it — never duplicate its reads in parallel, poll its status, or kill it mid-run.

## 2. End state first, then owner questions

- Write `End state:` naming the rule, its owning file and callers. Extend an existing rule at its source before introducing another calculation. Say whether this card delivers that design or one step towards it.
- Resolve reversible details from existing patterns; group real product/behaviour/risk/cost questions in one prompt with your recommendation.
- **Two independent designs** when `npm run levels -- --needs designs <effort>` says yes, or the change is hard to undo / introduces a new seam, second kind, flow, or confirmed reshape:
  - Launch two read-only subagents in parallel (**smallest change** vs **end state**, ≤ 30 lines each), compare them on touched files, rules moved, code deleted vs added, reversibility, and rework risk, then pick or combine and note the rejected option.
- **Only when applicable:**
  - Phone surfaces (`npm run surfaces`): state what the phone shows alongside desktop (`views` in `workflow/config/rules.json`).
  - Hard-to-undo platform/boundary choices: suggest `/arch` first.
  - AI features: ask plain code vs AI (`workflow/guides/AI-AGENTS.md`, `workflow/guides/AI-SECURITY.md`).
  - Sensitive files (`sensitive.paths`): cite authoritative sources (`workflow/guides/SENSITIVE.md`).
  - Prerequisite refactor too large for this card: propose a separate refactor card linked with `--depends`.

## 3. Save the plan on the card and stop for a yes

Present the plan in chat per `npm run levels -- --replies` (`workflow/guides/WORDS.md`), naming consequential choices even in `plain` mode and ending with `Needed from you:`. In `plain` mode, write everyday product English only — never put file paths, code/symbol/flag names, `Files that change`, or `Checks` in chat (strip code names before sending; expand on `"details"`). Put `## Files that change`, `## Decisions` (`- Choice — reason`; `- Proposed: …` if unresolved; never add choices silently after approval), checks, and docs into the saved GitHub plan (`technical`/`detailed` shows them in chat, with a plain lead and grouped areas in `technical`). Optional checks may be adjusted with a reason; mandatory checks cannot be waived.

On the owner's yes, save the approved plan to the GitHub card:
`npm run board -- --plan-save <n> --touches "<files>" --approved --text "<concise plan>"` (or `--body-file <file>`), and move the card to *Ready* (`npm run board -- --move <n> "Ready"`). If saving a draft before approval, omit `--approved` and leave the card in its current column.

Tell the owner they can start it anytime with `/work <n>` (or `/build <topic>` to resume in its own chat).

**This project's own**: when `.claude/project/spec.md` exists, read it before you start; it never overrides the owner's yes, "done", the gate, or a sign-off.
