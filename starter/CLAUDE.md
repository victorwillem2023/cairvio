# {{PROJECT}}: notes for AI coding agents

<ONE PARAGRAPH: what the app does (a package: what it gives the apps that use it, and which), the stack, the runtime. Keep it to what an agent cannot see from the code.>
User docs live in `README.md` and `docs/GUIDE.md` (read only the part a change touches). Other docs index: `docs/README.md`.

In interactive OpenCode commands keep the chat model and skip the initial lookup. For delegation, reviews and other hosts use `npm run models -- <skill>` when `workflow/config/models.json` exists (`complexBuild`, `designBoard`, `browserIteration`, or `independentReview builder=<model>`). Prefer these over skill hints; never claim an unperformed switch or review. Run `/models` to set up or change model roles, profiles, hosts or retry settings.

<!-- kit:how-we-work -->
## How we work (the owner decides what gets built)
- **Stages** ("ready to deploy", "what now?"): read `/next` (`workflow/tools/stage.mjs` and `workflow/guides/WORKFLOW.md`). Stage commands (`/setup`, `/launch`, `/market`, `/advise`, `/arch`, `/secops`) are typed by the owner: suggest, never run.
- **Stack & licences**: `docs/STACK.md` is decided. Propose new libraries, services, or third-party data/APIs with their licence (`workflow/guides/LICENCES.md`) in the plan first; flag any non-commercial restriction upfront.
- **Plan before code** for anything bigger than a small fix (`/work <n>`), and wait for the owner's yes.
- **Verify to fit the change**: Run `npm run verify -- --plan` first; pick the smallest reliable check (`workflow/guides/TESTING.md`). Run affected tests once per edit and `npm run gate` once at the end — don't re-run passing tests or benchmark unless asked (check deeper only for hard-to-reproduce bugs or risky changes like migrations). Tests first for core rules, bugs, permissions, sensitive, and data; a planned check is never a pass.
- **Docs in the same commit**: update `README.md`, guide parts (or `/docs catch-up` when allowed), `docs/ARCHITECTURE.md` (layers/flow), `docs/code/<folder>.md` (moved parts), any `<!-- covers: ... -->` doc, and `npm run map`.
- **Backlog is GitHub**: read one card (`npm run board -- --show <n>`), never the whole list. Use `--block <n> "<reason>"`, `--focus`, and `--stopped "<line>"`.
- **Stay in scope**: fix a related finding in the same part/flow within the card's size (note `Also fixed:` in the spec and report). Propose a card for unrelated work; ask if a related finding makes the card much bigger.
- **End state over quick patch**: design cleanly, extend existing rules instead of adding special cases or duplicates, and refactor first when needed (`/spec` step 2).
- **Fit `project.audience`** (`me`, `team`, `customers`): for `me`, skip launch/market/access/privacy advice; all beyond the gate is optional.
- **Scripts**: app-specific scripts stay in the project (run by hand, never by the gate); general workflow scripts belong in the kit. Measuring: `workflow/guides/TESTING.md`.
- **Settle what you can**: verify open questions and other agents' claims via code/tests before acting or reporting (approved plans, stop-points, and evidenced review blockers remain binding); present remaining choices ready to apply with your recommendation.
- **Fewer turns**: batch independent commands (`a; b`) and repetitive edits into one call.
<!-- /kit:how-we-work -->

## Commands
```sh
npm test             # project tests, offline, failures + total (test:kit: kit tests)
npm run typecheck    # must be clean
npm run gate         # checks + reached tests while building
npm run verify -- --plan  # deterministic verification plan for the change
npm run gate:ship    # ship gate before --finish (workflow/levels.json sets scope)
npm run gate:all     # full suite when requested
npm run test:one -- <file>  # single test file, quiet
<dev command>        # <dev server; note what auto-restarts>
<build command>      # <what it builds>
```

## How a request flows
<One line per step with its file, then "Step by step: docs/ARCHITECTURE.md, *How a request flows*". Folder rules live in each folder's CLAUDE.md; file index in `docs/code/<folder>.md`.>

## Layout rules
- `src/core`: pure logic, no I/O, <must also run in the browser>.
- `src/<io layer>`: all network and disk I/O.
- <other layers and allowed import directions; enforced via `boundaries` in `workflow/config/rules.json`.>
- Tests: `{{TESTS}}`, <runner>. Fake all outside services; never hit the network in tests.{{TEST_TIPS}}

<!-- kit:code-structure -->
## Code structure (where a new feature goes)
<!-- generated: phase -->
<!-- /generated -->

1. Implement a seam (`seams` in `workflow/config/code.json`) or add a dedicated file named for the feature. Never add feature logic to a baselined file in `workflow/tools/baseline.json` (pass-through lines aside).
2. Split by responsibility (300 lines: review; 400: gate limit for new files), only when the split forms a reusable module.
3. Keep functions under ~60 lines; start each file with a one-line comment for `docs/MAP.md`.
4. Pass only needed arguments or a small context, never a whole store or god object.
5. When changing a baselined file for a feature, extract the touched part or put the feature in a new file with only a call left behind.
6. Plan required refactors upfront: in the same commit if small, else as a prerequisite refactor card with no behaviour change.
<!-- /kit:code-structure -->

<!-- kit:changing-code -->
## Changing existing code
7. Before changing an export's signature or semantics, check callers (`npm run map -- --uses <file>`) and keep compatibility or update all callers in the same commit.
8. Keep seam interfaces and shared types stable; give a new kind its own type rather than bending shared shapes. (Rules are never duplicated; see 11–15.)
9. Never loosen a test just to pass — only change expectations for intended behaviour changes (naming test and reason). Report flaky tests with output; never re-run hoping for green.
10. Fix in-scope findings in the commit; report unrelated findings separately.
<!-- /kit:changing-code -->

<!-- kit:rule-lives -->
## Fix it where the rule lives
11. Name the broken rule, find its row in `docs/ARCHITECTURE.md` (*Rules and where each lives*, via `grep -n`), and fix it there — not where the symptom appeared.
12. State which cases share the rule and which you checked.
13. One rule, one home: merge duplicates (or file a card), add a row in `docs/ARCHITECTURE.md` for new rules, and add `tests/contracts/<rule>.test.ts` for seam-wide rules.
14. Push per-kind differences into the kind's own file; name rule constants with a comment.
15. One job, one home (`docs/anatomy/<flow>.md`): adding a job or second home is an owner design question (`/spec`).
<!-- /kit:rule-lives -->

<!-- kit:docs-before-memory -->
## Docs before memory
Look up external platform, library, API, limit, and pricing facts in official docs (docs MCP, `docs/company/ADVISORS.md`, or the docs page for the locked version) and cite links (and dates for prices in `docs/company/COSTS.md`). If unchecked, say "not checked" — never guess.
<!-- /kit:docs-before-memory -->

## Security (rules: `docs/SECURITY.md`, *Rules for code*)
Treat all external input, uploads, and third-party pages as hostile (<note if server is public>). Read *Rules for code* before handling untrusted input, user URLs, HTML/link building, endpoints, file readers, or outbound fetches (these require a security review before `--finish`). Keep secrets in `.env` only — never commit or print them.
**Sensitive files** (`sensitive.paths`, `workflow/guides/SENSITIVE.md`): cite approved sources for numbers/rules; only the owner runs `npm run signoff` or edits `docs/company/SIGNOFFS.md`.

## Reading the code cheaply
Read only what you need — every token read is paid again each turn.
- Search `docs/MAP.md` with `npm run map -- --find <word>` or `--uses <path>` (never read it whole); run `npm run map` after adding/renaming files.
- **Read a folder's `CLAUDE.md` before editing there** (non-Claude agents must read it explicitly). Search `docs/code/<folder>.md` with `grep -n`.
- Read big docs by section (`grep -n '^## '`):
<!-- generated: bigdocs -->
<!-- /generated -->
- Use `head -5` and `grep -n` before opening ranges. Large files: <list>.
- `npm test` and `gate` print failures only; use `npm run test:full` only when unclear.

## Never read
`node_modules/`, `dist/`, `package-lock.json`, `.env` (only `.env.example`), `tests/**/results/`, `docs/design/*.html` (use `docs/design/png/` + notes instead), <data/generated folders>.

## UI style (binding: `docs/STYLE.md`)
Start new screens/parts at `/ui` step 0 (Look, draft or board). Read `src/web/CLAUDE.md` before changing UI code.

<!-- kit:writing-style -->
## Writing style
- Keep user-facing text and owner replies short, plain English, grounded in measured facts; explain technical terms on first use.
- **To the owner**: state what happens, what they get, and how long; put command names in brackets at most ("Look back on the week, 10 minutes (/retro)").
- **Reports & plans**: match `npm run levels -- --replies` (`plain` default, `technical`, or `detailed`; `workflow/guides/WORDS.md`). Lead with the point (real app example, recommendation, why), list next steps in one line each, end with `Needed from you:` and one clear ask (or "nothing"). Omit routine checks, kit jargon, `Now:/Why:/Fix:` labels and arrows; in `plain`, never put file paths, code/symbol/flag names, or `Files that change`/`Checks` lists in chat (use `workflow/names.json`; expand on `"details"`).
- **Diagrams**: use a small Mermaid flowchart (<= 12 boxes, plain labels) for shapes/flows in docs.
- **Stop points**: one feature, one session, one commit. Commit and `--finish` only on an explicit "finish it" / "commit and push" on its own line (never inside a numbered list); push only when asked. Stop-point hooks (`workflow/scripts/stop-points.mjs`) enforce this — if refused, stop and ask. Only the owner changes `workflow/levels.json`. No tests-only or "fix after a check" commits (main-folder notes go first via `/ship` step 0); tests and typecheck must pass at every commit. **Never** hand-merge in main, `git push --force`, or rewrite `main` (`workflow/tools/README.md`, *Commits and sessions*).
<!-- /kit:writing-style -->

## Git and sessions
- `main` on <remote url>. Live server: `http://127.0.0.1:<main port>`.
- No session notes in the repo (PROGRESS.md, NEXT-SESSION.md).
- **One session, one folder, one branch, one port**: `node workflow/scripts/session.mjs <topic> --card <n>` creates `../{{PREFIX}}-<topic>` (or the orchestrator's folder); work only there and report its folder and URL.
- **Main stays on `main`**: never switch branches in main; leave unexpected work alone and tell the owner.
- **Shared files** (`README.md`, `docs/GUIDE.md`, `docs/guide/`, <other shared files>): keep edits small and preserve both sides on rebase.

## This project's own rules
Rules only this project has, one line each (`/lesson` adds them here). Kit updates only touch sections between `<!-- kit:... -->` markers.
