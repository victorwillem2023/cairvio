# Spec: <topic>

Card: #<n> (`npm run board -- --show <n>`; cards combined into one commit: #<n>, #<m>), type <ui | feature | bug | workflow>
End state: <the best version, in one sentence>. This spec: <is it | a step toward it, because <reason>; the rest is card #<n>>
Extends: <the seam it builds on (`seams` in workflow/config/code.json): <seam>, a new kind: <name> | <seam> | a new seam: <name>, made first (step 1, or card #n) | none: <why no kind of thing is involved>>
Interface: <only when it adds a seam's second kind: keeps (the second kind fits it as it is) | changes: <what>, first (step 1, or card #n)>
Flow: <the flow and the job this card changes (`docs/anatomy/<flow>.md`) | a new job or a second home for one: <which> (two designs, `/spec` step 2) | none>
Design not taken: <none: one design was drafted | the other design in one line, and why it lost (`/spec` step 2, two designs)>
Start-up cost: <none: no page loads more at start | +<n> KB and +<n> ms on <page>'s first screen (the gate's page weight and speed lines), and why it cannot load later>
On the phone: <what the phone shows of this change, and what it leaves off and why | the same as on the computer | nothing on a screen | no phone (project.surfaces)>
Starts on: <main | <topic> of a built, unfinished card it needs (`.claude/skills/work/together.md`)>
Beside: <none | #<n> (session <topic>) changes <file> too: the rule both follow there (`node workflow/scripts/session.mjs --beside <topic>`)>
Card stays open after this spec: <no | yes, what is left>
Owner approval: <not yet | approved on YYYY-MM-DD>
Session: `node workflow/scripts/session.mjs <topic>` (folder `../{{PREFIX}}-<topic>`)

## What the user sees
Plain words, one bullet per thing that changes on screen or in the results, each ending with how it is checked.
No file names here. `- A rest week holds no run. Test: "plans no run in a rest week"`, `- It shows in grey. Test: owner tries it`

## The rule and who shares it
A fix, or a change to a rule every feature keeps to: the rule in one line, its row in `docs/ARCHITECTURE.md` (*Rules and where
each lives*), and the kinds of case that share it. The change goes in the rule's home. Anything else: "none".

New rules: <none | the rule in one line ("the API only accepts writes from this site", "only this computer may ask") and its row
to add to `docs/ARCHITECTURE.md`, *Rules and where each lives* (the rule in a sentence, its home file, its test); then `docs/ARCHITECTURE.md` is under "Docs that change">

## When it fails
One bullet per thing that can go wrong (bad input, a service down, a missing record): what the person sees, its error code,
and its `Test:`. A change where nothing can fail: "nothing".

Map ends it moves (with the app map): <the ends by their words, and how each moves: gap to built, a new end, a weak one fixed;
or "none">

## Files that change
One line per file: what changes in it. Look in `docs/MAP.md` first. (An update of the kit itself: write "the kit's files" once,
and the files it wrote count as named.)

## Work packages (optional)
Only when the work is big and splits cleanly (several large files, e.g. a refactor). Leave the section out otherwise: one builder does it all.
One line per package: `name`: files it owns (backticked), `after: <name>` if it needs another package done first. A package under
about 300 changed lines is merged into a neighbour. A file belongs to one package only. Shared files (the list under *Parallel work* in CLAUDE.md) are edited by the lead after the last wave, unless one package is named for them.

## How we will know it worked
One sign we can see after it ships (people use it weekly, an error goes away, a number moves, something a user says), where
we look, and when. `/ship` puts it on the card, so the look-back is not forgotten. "Nothing to measure" is fine for a fix.

## Tests (written first)
Run `npm run verify -- --plan --files <paths>` first. List each check (reused test, new lasting test in the feature's test file, browser walk, or one-off check) with its method and expected outcome.
For core behaviour, bugs, permissions, sensitive rules, and data integrity, keep lasting tests first. Hostile input: refuse each case. One-off checks record method, expected result, and observed outcome.

## Docs that change
The guide part (`docs/guide/<part>.md`), `README.md`, `docs/ARCHITECTURE.md`, or "none".

## Security triggers
New endpoint, file reader or outbound fetch? yes/no. If yes: limits (body size, count, rate) and run a security review before finish.
Data or a service someone else made (tiles, heights, a dataset, an API, fonts)? yes/no. If yes: its `licences` entry, read from its terms (`workflow/guides/LICENCES.md`).
A call to an outside service? yes/no. If yes: its failure plan (time limit, retries, fallback, the message) as its row in `docs/ARCHITECTURE.md`, *Outside services*, and its drill test.
Untrusted input read? yes/no.
Who may do it: <who may read and change it, and what everyone else gets (`workflow/guides/PERMISSIONS.md`); "no change">
Stored data changed (a table, column, query or migration)? yes/no. If yes: the migration, whether it destroys anything (the
owner's yes), the constraint and the index (`workflow/guides/DATA.md`).
A hot path (a list, a search, a page many people open, a job that runs often)? yes/no. If yes: the query plan and the load test to
run (`docs/run/PERFORMANCE.md`).
Calls a language model, or gives one tools? yes/no. If yes: what goes in (personal? untrusted?), how the answer is checked, which
tools need a person's click, the cost per use and the cap, and the hostile cases added (`workflow/guides/AI-SECURITY.md`, *Before it ships*).
Sensitive file touched (`sensitive.paths`: money, health, legal texts, personal data)? yes/no. If yes: fill *Sources*; the owner
signs off with `npm run signoff` before the commit.

## Sources (only when a sensitive file is touched)
One line per number, rate, limit, rule or legal sentence the code will hold: what it is, its value, and where it comes from (a
law and its article, a contract clause, a price list with its date, a file in `docs/sources/`). No source: an open question for
the owner, never a value from memory.

## Suggested model for the build
One line: **Opus 5.6 (medium)** or **Sonnet 5.6** (OpenCode `model` / Antigravity Neon Medium, `inherit`) by default: the plan decides every seam, file and test name, so the build is coding;
**Opus 5.6 (high)** (Antigravity Neon High, `pro`) when the build still needs a design decision (unclear seam, new shared type, tricky algorithm) or touches a sensitive
file. Neon Low (or a fast model) only for docs and copy that are easy to check. Add one reason.

## Out of scope
Things noticed but not part of this change.

## Status (updated at the end of every session)
- Done:
- Open:
- Also fixed: a finding that belongs to this card (CLAUDE.md, *How we work*), one line each, its file in backticks.
- Questions for the owner: each a choice, with your recommendation and what each answer changes, with an example ("A race
  on a Monday: plan the long run on the Saturday before (recommended) or the Sunday? Saturday gives a rest day before it").
- Later: work noticed, unrelated to this card, and left out, one line each (a title and why it matters). Each becomes a card at the hand-over. No
  bare "not sure about X": every open point is a question or a later card.
