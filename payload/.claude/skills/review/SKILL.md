---
name: review
description: Review a finished build with fresh eyes before it ships ("/review <topic>"): the approved plan against the diff, in plain words. Changes no code.
tier: plan
---

# /review <topic>

Review in a fresh session before handover. Automated runs return evidence in the requested JSON only and write nothing. Manual /review saves only the findings list.
Work in the session folder `../{{PREFIX}}-<topic>`.

## 1. Read

1. The approved plan on the linked card (`npm run board -- --plan-show <n>`, or a legacy `workflow/specs/<topic>.md` if present).
2. **Changed files**: `git diff $(git merge-base main HEAD) --stat`, then the diff of non-generated files (always from merge-base, never `git diff main`).
3. **New files**: `git ls-files --others --exclude-standard` — read each relevant new file whole (never `git add` them).
4. **Beside it**: `node workflow/scripts/session.mjs --beside <topic>` for active rules in neighbouring sessions.
5. **As built & verification plan**: `npm run picture -- <topic> --built` and `npm run verify -- --plan --ship` (reuse current output if the diff has not changed) alongside the actual gate output.

## 2. Answer these

Give file, line and a concrete failure or rule violation. Test one plausible edge case against the assertions. Style is advisory. **In a prototype** (`npm run levels`) whose spec answers no to every
Security trigger, answer the first three groups only.

**Does it do the job, and only the job?**
- **Does it do what the plan says the user sees?** Name anything missing or unasked (related in-scope fixes count as asked). Check each approved decision (`supported`/`contradicted`/`unclear`) and flag undisclosed material behavior changes (`new_choice`).
- For a planned reshape, trace every affected caller to the agreed rule. Flag surviving duplicates, skipped callers or missing regression coverage.
- **Is anything unrelated touched?** Flag edits outside the planned area that belong in their own card.
- **Does it contradict a session beside it?** A rule this change decides otherwise than a session `--beside` names is a finding, unless the spec's "Beside:" line says the owner chose it.
- **Were tests bent to pass?** List every existing test whose expectation changed
  (`git diff $(git merge-base main HEAD) -- tests`), and whether the spec meant that change.
- **Does verification fit the risk?** Flag both missing protection (assertions that would not catch the intended failure, bent expectations, waived mandatory checks, or untested gaps left unexplained) and redundant assertions (filler or duplicate tests for risks already covered, prose/shape pinning, app-code fakes, or a tiny new file beside the feature's test file — `workflow/guides/TESTING.md`).

**Does it move toward the end state?** The spec's "End state:" line says what the best version is.
- **Two ways of doing one thing**: a second path beside an old one for the same job, a special case (`if` this kind, else the
  old way) where the general rule could have taken it, or a copy of logic that already has a home. Each is a finding, with
  what one way would look like.
- **One job, one home**: list the jobs the change does and check each against the flow's page (`docs/anatomy/<flow>.md`;
  the spec's "Flow:" line names it). A job done somewhere other than its home, or a new job with no row, is a
  finding. A script cannot see this; you can.
- The same for infra and docs: a second stack or module for what one already does; a doc that repeats another, or lists what
  a folder or a pattern would name.
- **The design not taken**: when the spec has a "Design not taken:" line, did the build drift into that design after all (its
  seam, its files)? And is the reason it lost still true now that the code is written? Either one is a finding.
- **The phone**: with an "On the phone:" line, does the phone's view show what it says? Something drawn on one screen only,
  that the line does not leave off, is a finding.
- **Code that grew messier to fit the change** (a file past its size, a function doing two jobs) is a finding, with the split
  or refactor that would clean it. Follow the phase line in CLAUDE.md (*Code structure*): where it says the size rules are
  advice (a prototype), a baselined file that grew is not a finding to fix now; name its split as a *Later* item instead.

**Rules in one place**
- **Was a rule copied?** A rule written a second time when it already has a home (`docs/ARCHITECTURE.md`, *Rules and where
  each lives*).
- **Does it add a rule with no row?** Something the code now enforces for every caller (writes only from this site, only this
  computer may ask, a new limit or permission) that has no row in that table, whatever the spec's "New rules" line says.

**Safety**
- **Can someone reach what is not theirs?** Every new route or query checks, on the server, that the thing belongs to the
  person the session names; nothing takes a user, customer or role from the request; another person's id answers "not found";
  a test says so (`workflow/guides/PERMISSIONS.md`, *Permissions: the rules*).
- **Is the data change safe?** A schema change is a migration that works while the old version still runs, and destroys
  nothing the spec did not name; values are passed as parameters; a list has a limit; no query per row
  (`workflow/guides/DATA.md`).
- **Email, payments, uploads, jobs, time**: the rules of `workflow/guides/COMMON.md` for the part it touches, above all: a
  webhook checked and acted on once, a file's type read from its content, a job safe to run twice, a day stored as a date.
- **Does every outside call have its plan?** A call to a service not through `callOutside` (or the project's own way of it),
  with no row in `docs/ARCHITECTURE.md`, *Outside services*, or no drill test that cuts it off, is a finding
  (`workflow/guides/COMMON.md`, *When an outside service fails*). A page kept on the phone: its cache named by version
  (`docs/run/RELEASES.md`, *Apps that stay on the phone*).
- **If it fails, does the log say what and where?** Each error a person or a dependency can cause is an `AppError` with its
  `doing`, the ids and the `cause`; no catch swallows one; a new path writes its request line (CLAUDE.md, *Requests, errors
  and logs*). A failure that would leave nothing to find is a finding.

**The person using it**
- **A screen: are its four states there, and can everyone use it?** Loading, empty, error and full, as the spec names them;
  each form message says what to do; every action works with the keyboard and has a name; nothing is said by colour alone
  (`workflow/guides/SCREENS.md`). Compare with the board's picture when there is one (`docs/design/png/`).
- **Does it move the way the best known way does?** Motion the browser can do itself (native scrolling, CSS transitions)
  built as code that moves things frame by frame, with no reason in the spec, is a finding (`workflow/guides/SCREENS.md`, *Feel*).
- **Is it slow where it does not need to be?** A query or a fetch inside a loop, a whole table read to show ten rows, a list
  with no limit, a heavy library for one small use, work on every keystroke; the gate's page weight and speed lines when screens changed, against the spec's "Start-up cost:"
  line (`docs/run/PERFORMANCE.md`, when the project has it).
- **Would the owner understand it?** Names and comments say what a thing does; nothing is cleverer than it needs to be.

## 3. Report

A short list, worst first, in plain words with one example each (no raw paths or code symbols in `plain`; full evidence on `"details"`). Say "nothing found" when that is true. Like this:

> 1. A basket with a voucher shows the old total: the plan counts the voucher, the page adds the prices itself
>    (The basket page, line 41). (missing)
> 2. The basket test buys without a voucher, so it would not catch 1. (tests)
> Needed from you: a yes to send both back to the build.

Run by `/ship`, no owner waits: leave out the last line. No extra features or clean-ups. Save the list to
`workflow/specs/<topic>.review.txt`: the change's figure then lists each finding under *Worth checking*.

End each finding with its kind in brackets, one of: `missing` (the spec asked for it), `extra` (built, never asked for),
`tests` (bent, or would not catch its mistake), `two-ways` (a second way of doing one job, the design not taken),
`messier`, `rule-copied` (or a rule with no row), `safety`, `data`, `other`. `/ship` counts them per card
(`npm run shipped`) to catch a kind that keeps coming back in the plan.

**This project's own**: when `.claude/project/review.md` exists, read it before you start: it holds this project's own steps and rules for /review, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner. The kit's updates never write that file (`.claude/project/README.md`).
