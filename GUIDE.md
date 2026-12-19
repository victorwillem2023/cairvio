# The AI workflow kit, part by part

> **Using Cairvio 6.0 (standalone CLI)?** See **[`docs/CAIRVIO-GUIDE.md`](docs/CAIRVIO-GUIDE.md)** for `cairvio setup`, `cairvio init`, `cairvio new`, `cairvio module`, `cairvio skill install --user`, `cairvio adopt` (from 5.x), `cairvio update`, `cairvio restore`, and `cairvio eject`. This guide documents the underlying workflow rules, skills, gate checks, and 5.x layout in depth.

This guide explains how to use every part of the kit, how to configure it, and why it is built that way. Each section points to the file that does the work so you can check any claim against the code. Short on time? Read [1](#1-the-idea), [2](#2-the-skills-and-how-to-run-a-card), and [3](#3-configuration), then come back for the rest when you need it.

**Contents**

1. [The idea](#1-the-idea)
2. [The skills and how to run a card](#2-the-skills-and-how-to-run-a-card)
3. [Configuration](#3-configuration)
4. [The gate and verification](#4-the-gate-and-verification)
5. [Stop points: what only you can do](#5-stop-points-what-only-you-can-do)
6. [Sessions, the board and multi-repo workspaces](#6-sessions-the-board-and-multi-repo-workspaces)
7. [Architecture: the module map](#7-architecture-the-module-map)
8. [Phases and reply detail](#8-phases-and-reply-detail)
9. [Code health and the step back](#9-code-health-and-the-step-back)
10. [Keeping sessions cheap](#10-keeping-sessions-cheap)
11. [Modules and the guide library](#11-modules-and-the-guide-library)
12. [Installing, profiles, agents and updates](#12-installing-profiles-agents-and-updates)
13. [How the kit tests itself](#13-how-the-kit-tests-itself)
14. [The practices behind it](#14-the-practices-behind-it)

---

## 1. The idea

There are two ways to tell an AI agent what to do. You can **write it down** (a prompt, `CLAUDE.md`, a skill) and the model decides whether to follow it. Or you can **enforce it** (a script, a hook, a permission rule) and it happens every time. Anthropic's [Claude Code best practices](https://code.claude.com/docs/en/best-practices) draw this exact line: guidelines in text, non-negotiable rules in hooks and checks.

The kit pushes as much as possible to the enforced side:

- **Scripts check, the AI reads the result.** If a script can tell whether something is right, a script does it. The model reads one short line saying what failed.
- **The model does what needs judgement**: the plan, the code, the review, and explaining things to you.
- **You steer.** The agent plans and stops for your yes, builds and stops for you to try it, and commits only when you say "done". Pushing is a separate word.
- **Nothing ahead of need.** New parts enter the kit from real projects running into their lack. Specialized guides stay in an on-demand library until you need them.

Ten working rules follow from that:

1. Scripts check, the AI reads the result.
2. The board is the only backlog. The agent reads one card, never the whole list.
3. One card, one type label (`feature`, `bug`, `ui`, `refactor`, `workflow`, `spike`), one route.
4. Plan before code, and stop for a yes.
5. Verification fits the risk: tests first for rules, bugs, permissions, and data; named as behaviour ("refuses a 20 MB upload", not "test upload").
6. One card = one worktree folder = one branch = one port = one commit.
7. You try it, you say done.
8. Docs ride in the same commit, and the gate fails a doc that names something gone.
9. Read by the part, never whole.
10. One set of skills, any agent.

---

## 2. The skills and how to run a card

Skills live in `.claude/skills/` and are bridged to Codex, OpenCode and Antigravity by `npm run harness`. Each skill declares a neutral tier (`plan`, `build`, or `fast`) mapped to real models and effort levels in `workflow/config/models.json`. Every skill description is one line so every chat starts light.

**Most days you need three commands**: `/next`, `/idea`, and `/work <n>` (or `/work 12 14 15` to run up to three cards side by side in one chat).

### Running a card end to end

1. **Pick**: Run `/next`. It shows the board, open sessions, and the best next card(s) to fill free WIP slots. Without an orchestrator configured, `/next` continues straight into the card you pick.
2. **Plan**: `/work 42` reads card `#42`, runs `npm run verify -- --plan`, writes a short plan saved to the GitHub card (not a local spec file), and stops for your yes.
3. **Build**: On your yes, `/work` creates a git worktree session and spawns a fresh worktree subagent to build and pass `npm run gate`. It reviews changes that need checking and fixes confirmed blockers before you try them.
4. **Iterate**: Send feedback in the same chat until it feels right.
5. **Ship**: Say `"finish it"` (or `"done"`). `/ship` runs `npm run gate:ship`, verifies the review still matches the final change, and makes one commit on local `main` (or opens a PR in the `team` profile).
6. **Push**: Only when you say `"push"` or run `node workflow/scripts/session.mjs --push`.

Use `npm run status` in the app or a session folder anytime to see the branch, linked cards, git changes, recorded gate results and next step locally without querying GitHub.

### Quality before and after handover

A fresh reviewer checks functional changes, tests, configuration and shared rules. Small copy or stylesheet edits can skip review when no other trigger applies. Security, sensitive files, size, labels and repeatedly edited files still trigger it. Add project-specific paths under `review.shared` in `workflow/config/gate.json`, for example `["rules/**"]`. Required reviews use the review model, effort and agent configured in `workflow/config/models.json` (Codex, Claude, Antigravity or OpenCode), plus `overrides.independentReview` when set; each pass can incur charges with that provider. A missing reviewer, missing mandatory evidence or unavailable linked card stops readiness.

The builder gets two repair rounds. It reruns checks and gets an independent recheck each time. Advice alone never blocks. You decide changes in scope and unresolved issues. Save revised approved requirements to restart a stopped cycle. You still decide when to ship.

After landing, `npm run health` and `/retro` show persistent changes in structure and repeated findings. At 25 distinct completed cards the kit prints a one-time comparison with earlier work. Run `node workflow/tools/pilot.mjs` to read the saved report. Counts and reports stay in this clone's Git metadata. They start when this version is installed. Other clones maintain their own history.

### Start
| Command | What it does |
|---|---|
| `/next` | Shows the board, open sessions, and recommends the next step (including parallel `/work` commands when WIP slots are free). `/next board` shows the graph alone; `/next resume` finds unfinished sessions. Safe at any moment; changes nothing. |
| `/setup` | Once, after installing. Runs diagnostics, interviews you (audience, product, stack), writes `CLAUDE.md`, settings and first docs, creates the board, and runs `/shape` + `/arch design` on new projects before the first build. |
| `/models` | Set up or change model roles, switchable profiles, host bindings (OpenCode, Pi, Codex), local coding budgets, retry and decomposition by answering questions. Validates with `npm run models` and `npm run doctor`; run it again any time. |

### Idea
| Command | What it does |
|---|---|
| `/idea <sentence>` | Adds a card in Backlog after checking for duplicates. At most one question. |
| `/shape <n>` | Tests whether an idea is worth building: problem, current alternative, first users, smallest version, reach, and when to stop. |
| `/spike <n>` | A time-boxed throwaway try of the riskiest part. Its code never ships; what it taught goes in a decision record. |

### Plan
| Command | What it does |
|---|---|
| `/spec` | Plan-only entry: what the user sees, files that change, verification plan, docs, security, and end state. Saved to the GitHub card; stops for your yes. |
| `/estimate <card or idea>` | What a change really takes: cards, hours, and monthly cost now and at 10x users. |
| `/advise [question]` | Up to three advisors on a hard choice, each citing official docs, then a recommendation. You decide. |
| `/arch` | `/arch design` chooses a module map with you ([section 7](#7-architecture-the-module-map)); `/arch <question>` tackles one hard-to-undo decision. |
| `/tidy` | Keeps the board clean: WIP limits, stalled work, duplicates, merged-session cleanup preview, and the week's focus (`/tidy focus`, `/tidy sweep`). One batch for one yes. |
| `/anatomy` | Maps how a part of the code is built, flow by flow, and plans clean-up as cards. Never edits code. |

### Build and ship
| Command | What it does |
|---|---|
| `/work <n>` | Main entry for one or several cards (`/work 12 14 15`). Follows the card's label route, plans for your yes, builds via fresh worktree subagents, stops for you to try it, and ships on "done". |
| `/build <topic>` | Standalone or resume entry for an approved card in a separate chat. `/build a b c` runs up to three builders when their files do not overlap. |
| `/ui <n>` | Chooses the first Look (`/ui look`), then builds a live draft or three mockups according to your levels. |
| `/review` | Fresh eyes on the finished change: the plan against the diff, in plain words. Changes no code. |
| `/ship` | Runs `gate:ship`, checks docs against the plan, checks the current review, then makes one commit. Never before you say done. |
| `/debug <what you saw>` | Finds the cause in code, writes a failing test first, then fixes it. |

### Run and grow
| Command | What it does |
|---|---|
| `/launch` | Before the first real deploy: platform, database, sizes, infrastructure tool, one decision at a time with current prices. Writes the plan; never applies it. |
| `/secops` | Reads the weekly security report and proposes a fix or card per finding. |
| `/market` | Positioning, pricing, landing page, and channels as cards. Never spends money or publishes. |
| `/retro` | Weekly/monthly look back: what shipped, code health, token cost, and unused kit capabilities. Lessons become checks or rules. |
| `/lesson <rule>` | Makes a correction stick: adds a check when checkable, otherwise one line in the right file. |

### Helpers (fast tier, read-only or no commit)
`/check` runs diagnostics and explains a failing gate. `/docs` makes a small hand-written docs edit.

Which skills are installed depends on your profile ([section 12](#12-installing-profiles-agents-and-updates)) and `project.audience`: a personal project (`me`) is never prompted to launch, market, or review access.

---

## 3. Configuration

All project settings live under `workflow/config/` plus two companion files (`workflow/config/models.json` and `workflow/levels.json`). You never need to memorize which file holds which key:

```sh
npm run config                   # list all 7 config files: your overrides vs kit defaults
npm run config -- security.egress # show where a key lives and its effective value
npm run models                   # validate and list model routing for every skill
npm run levels                   # show current phase, check levels, process rules and reply detail
```

### How `workflow/config/` works

The kit ships its defaults in `workflow/tools/lib/config-defaults.json` (replaced on every update). Your project's `workflow/config/*.json` files only store **what differs from those defaults**:

- Objects merge key by key; arrays and primitives replace the default.
- Set any key to `null` to turn a default off.
- Never put the same top-level key in two files (the loader refuses duplicates).

| File | Controls | Key settings you will actually edit |
|---|---|---|
| `project.json` | Identity, surfaces, linked repos, agent harnesses, deploy | `name`, `project.surfaces` (`web-phone`, `web`, `cli`, `api`, `package` + `usedBy`), `project.audience` (`me` \| `team` \| `customers`), `project.repos` (linked sibling repos), `harness` (`codex`, `gemini`, `opencode`, `agentsMd`, `private`), `commits.notes`, `deploy` |
| `code.json` | Where code, tests, docs, seams and UI live | `roots`, `skipFiles`, `tests`, `parts`, `seams`, `map`, `docs` (`include`/`exclude`), `ui` (`boards`, `variants`, `tokens`, `feel`) |
| `rules.json` | Structure, size, naming and architecture rules | `boundaries` (layer rules), `modules` (the module map), `size` (`maxLines`, `allowance`), `functions` (`maxLines`, `maxDepth`), `width.max`, `untested`, `copies`, `ratchets`, `naming`, `shapes`, `budget` |
| `gate.json` | Commands, custom checks and performance targets | `commands` (`typecheck`, `testAll`, `testFiles`), `checks` (lint, leaks, unused, audit, speed, starts, style drift, custom checks), `performance` (`maxKb`, `goals`, `load`), `starts`, `testSeconds`, `ignoreChanged`, `scope`, `baseline` |
| `security.json` | Protections, outbound hosts, licences and AI wrapper | `security` (`signIn`, `domains`, `egress`, `inputFolders`), `sensitive.paths`, `licences`, `data.migrations`, `ai.wrapper`, `updates` |
| `board.json` | GitHub Projects board mapping | `board` (`owner`, `repo`, `project`, `field`, `columns`, `types`, `labels`, `wip`) |
| `sessions.json` | Worktree sessions, flow and launchers | `session` (`prefix`, `flow`: `direct` \| `pr`, `orchestrator`: `none` \| `orca`, `launcher`: `{ command, args, cwd }`, `firstPort`, `mainPort`, `env`) |

### Model routing (`workflow/config/models.json`)

The installer creates `workflow/config/models.json` and preserves it across updates. It decouples skills from any single provider:

- **`models`**: Named roles (starter defaults: `fast`, `primary`, `deep`, optional `secondary`), each with `model`, `effort` (`minimal`..`max`), optional `fallbacks`, `available` (`true`/`false`), and optional host hints (`agent`, `opencode: "provider/model-id"`, `codex: true`).
- **`assignments`**: Maps each skill (`work`, `build`, `review`, `next`, etc.) to a role.
- **`overrides`**: Stage-specific overrides (`complexBuild`, `repair`, `escalation`, `designBoard`, `browserIteration`, `independentReview`). Setting `review` or `independentReview` to `"opposite"` picks a different model than the builder (requires distinct `primary` and `secondary` models).
- **`profiles`, `defaultProfile`, `retry`, `localCoding`** (optional): Named routing profiles (for example premium/hybrid/budget defined by the project, not built in), per-run `--profile` overrides, targeted retry budgets and local effort/output ceilings. Roles may add `local`, `timeoutSeconds`, `contextTokens`, `effort: "providerDefault"` and explicit host `variants`. Run `npm run build:loop -- <card>` for the opt-in bounded build/repair/review loop; `--dry-run` previews routing, scope and budgets offline.

Run `/models` to set up or change these settings by answering questions (roles, hosts, profiles, local budgets, retry and decomposition); it validates with `npm run models -- profiles` and `npm run doctor` without contacting a provider. Run `npm run models -- profiles` or `npm run models -- build complexBuild --profile <name>` to inspect routes offline (add `--json` for machine-readable output). After changing model routes or native host fields (`opencode`, `pi`, `codex`), run `npm run harness` and start a fresh session. Full details: `workflow/guides/MODELS.md`.

### Strictness and reply detail (`workflow/levels.json`)

Owner-only file (agents cannot edit it; they can only propose changes). Controls:

- **`phase`**: `prototype`, `pilot`, or `production` ([section 8](#8-phases-and-reply-detail)).
- **`replies`**: How much technical detail the agent puts in chat replies: `plain` (default), `technical`, or `detailed` (overridable per turn in chat). Saved card plans always keep exact paths, symbols, and test cases for the builder.
- **`checks`**: Override any quality check to `fail`, `advise`, or `off`. Safety stops cannot be turned off.
- **`process`**: Card-size thresholds (`always`, `small`, `medium`, `large`, `never`) for `spec`, `pitch`, `uiBoard`, `review`, `upkeep`, and `designs`.
- **`reach`** and **`cache`**: `chain` vs `direct` test reach; `picked` vs `all` local test caching (CI always runs everything).
- **`direction.goals`**: Optional ordering of where `/tidy focus` draws goals from.

### Other project state files

| File | Purpose |
|---|---|
| `workflow/tools/baseline.json` | Accepted pre-existing exceptions so existing projects only have to avoid getting worse. |
| `workflow/names.json` | Plain-language names (<= 4 words) for parts, folders and code symbols used in hand-overs and figures (`npm run names`). |
| `workflow/record` | Installer choices (version, profile, agent, modules, parts, library guides) used by `--update`. |

---

## 4. The gate and verification

### Verification that fits the change (`npm run verify -- --plan`)

Before editing or shipping, `npm run verify -- --plan` (`workflow/tools/verify.mjs`) inspects proposed files (`--files`, `--card`, `--plan-file`) or the current git diff and prints a compact verification plan:

- Which checks are required based on the risk and phase (tests first for core rules, bugs, permissions, sensitive paths, and data changes).
- Which existing tests the change reaches (distinguishing import reach from actual assertion coverage).
- Structured one-off `Check:` entries for things a unit test should not cover, and direct browser inspection for visual-only changes.
- Any declared tools that are unavailable locally, so nothing silently skips.

### The gate (`npm run gate`)

`npm run gate` (`workflow/tools/gate.mjs`) is plain Node, uses no AI, and gives the same answer every time. Passing checks print one line each; failing checks print only the short tail that explains why. A passing run is cached for identical files, base, flags and `.env` (`--fresh` forces a rerun).

It runs about 50 checks across six groups:

**Structure**
- **layers**: `boundaries` rules (e.g. `src/core` stays pure, no `node:` imports). `"reach": true` follows transitive imports while skipping lazy `import()` and type-only imports.
- **modules**: Enforces `modules` in `rules.json`: allowed `uses`, front doors, package rules, one folder per module, and matching folder `CLAUDE.md` files ([section 7](#7-architecture-the-module-map)).
- **circles**: Fails file or sibling-folder import cycles.
- **seams** & **contracts**: Declared extension points (`seams`) cap scattered kind checks outside their home; `tests/contracts/` ensures every implementation satisfies shared rules.
- **shapes** & **width**: Shared types may not gain optional fields; folders may not exceed `width.max`.

**Size and shape**
- **size**: Counts work lines (ignoring blanks, comments, imports, braces). New files over the limit fail; existing large files have a small per-card allowance (`size.allowance`) before needing a split.
- **functions** & **nesting**: Caps function length and nesting depth.
- **copies** & **reuse**: Fails duplicate function bodies and new code duplicating an existing home (unless marked `// own home: <why>`).
- **ratchets**: Counts escape hatches (`any`, `@ts-ignore`, empty `catch`, `TODO` without a card number) and only allows them to drop.

**Honesty**
- **loosened**: Removing a rule, excluding a file, raising a limit, or weakening the baseline fails until **you** accept it in your own terminal with `npm run gate -- --ok-loosened`.
- **scope**: Prints `scope:` lines for changed files not named in the approved plan, and `outgrew:` when an unplanned session grows past review size.
- **waits**: Flags newly added fixed sleeps (`sleep(50)`, `setTimeout`) in tests unless marked `wait-ok: <reason>`.

**Docs**
- **docs** & **covers**: Fails docs or comments referencing deleted files/scripts, and docs whose covered source files changed without updating the doc.
- **map** & **budget**: Keeps `docs/MAP.md` in sync and holds `CLAUDE.md`/`AGENTS.md` under their byte budget.

**Safety**
- **secrets**: Flags added keys, passwords or tracked `.env` files without printing the secret value.
- **signoff**: Changes to `sensitive.paths` require a signed row from you via `npm run signoff` in your terminal.
- **licences**: Checks external hosts and data files against `licences` in `security.json` (`npm run licences -- --draft`). Advised in prototype, fails from pilot on (skipped for personal `me` projects).
- **migrations**, **ai**, **network**, **image**, **versions**, **settings**: Immutable migrations, single AI wrapper file, outbound egress allowlist, pinned tool versions, and `.env.example` completeness.

**Tests and UI**
- **tests**: Reads the import graph and runs only tests your change can reach (`npm run gate:all` runs everything).
- **typecheck**, **lint**, **untested**, **style drift** (`npm run look -- --drift`), **starts** (dev and built app boot with no console errors, plus critical smoke walks), **page weight**, and **speed** (throttled mobile).

**Advice lines** print at the end without failing the gate (e.g., new routes/fetches suggesting security review, input readers without hostile-input tests).

**Baselines**: On existing projects, today's exceptions go in `workflow/tools/baseline.json`. `--update-baseline` only lowers numbers unless given `--allow-growth "<reason>"`; `--take <parts>` records only specific parts.

Full check-by-check reference: `workflow/tools/README.md`, *What it checks*.

---

## 5. Stop points: what only you can do

Rules that must never have exceptions are enforced by hooks and permissions (`workflow/scripts/stop-points.mjs`), wired into Claude Code, Codex, OpenCode and Antigravity by `npm run harness`:

- **Commits** wait for your own `"done"`, `"commit"`, or `"finish it"` in the chat transcript.
- **Pushes** wait for your own `"push"`.
- **Code edits in the main folder** are blocked: implementation happens in session worktrees.
- **Owner-only commands** refuse to run from an agent or pipe: `--ok-loosened`, `npm run arch -- --approve`, `npm run signoff`, `npm run infra-apply`, and editing `workflow/levels.json`.

These hooks stop accidental shortcuts by an agent. For hard repository-level enforcement on shared repos, use the `team` profile with GitHub branch protection (`npm run protect`) and required PR reviews.

---

## 6. Sessions, the board and multi-repo workspaces

### The board
The backlog is a **GitHub Projects** board accessed through `workflow/tools/board.mjs` and `gh`. Each card carries one type label that decides its route:

| Label | Route |
|---|---|
| `feature` | Plan saved on the card with verification steps, then built on your yes. |
| `bug` | Failing test first, then the fix (plan only if large). |
| `ui` | First Look check, then a live draft or three mockups per your levels. |
| `refactor` | Structural move or cleanup with no behaviour change. |
| `workflow` | Tooling, docs, or process change (no app code changes). |
| `spike` | Time-boxed experiment; code is discarded, findings saved in `docs/decisions/`. |

The board enforces **one goal at a time** (`/tidy focus`), a work-in-progress cap (`board.wip`), and a "where I stopped" hand-off note between sessions. If GitHub is unreachable, board commands warn in one line and never block local work.

### Sessions and worktrees
Every piece of work runs in its own **git worktree** beside your repo (`../<prefix>-<topic>`), with its own branch and dev-server port (`workflow/scripts/session.mjs`):

- **Single-chat coordination**: `/work` plans in your main chat, then spawns fresh worktree subagents to build — giving each builder a clean context without forcing you to hop between chats. `/build <topic>` remains available if you want to run or resume a build in its own chat.
- **Parallel safety**: A session will not start if another active session owns the same files. Large plans can split into non-overlapping work packages.
- **Resuming & cleanup**: `/next resume` (or `session.mjs --resume`) surfaces unfinished sessions and flags 14 days without edits as a check-in hint (never auto-deletes). `/tidy` previews merged sessions before removing them.
- **Landing**: `--finish` puts one commit on local `main` (`--push` pushes on your word). In `team` (`session.flow: "pr"`), `/ship` opens a PR and `--merge <topic>` lands it once gate + review pass.
- **Tool-agnostic launchers & cross-tool spawning**: Configure `session.launcher` in `workflow/config/sessions.json` (`{ command, args, cwd }` with `{dir}`, `{prompt}`, `{agent}`, `{model}`, `{effort}`, `{topic}`, `{repo}` placeholders) or `"orchestrator": "orca"` to open sessions automatically. `session.mjs --spawn` launches a target or opposite agent (e.g., for fresh-eyes reviews) and falls back to printing a manual command when no launcher is configured.

### Linked multi-repo workspaces
If your app spans sibling repos (for example, an app plus an engine or shared package), declare them under `project.repos` in `workflow/config/project.json` (`{ "<alias>": { "path": "../...", "repo": "owner/name", "package": "..." } }`):

- **Unified `/next` board**: `board --next`, `--today`, and `--room` merge parent and child repo cards and open worktrees into one ranked board (`place#7`, `route#12`), cross-repo dependency graph, and shared WIP cap.
- **Automatic routing**: Picking mixed parent and child cards (`/work 1039 place#7`) routes each session into its own repo folder (`session.mjs --chat --repo <alias>`).
- **Safe local package links**: `session.mjs --link` / `--unlink` temporarily link a sibling package during development while guarding against leaking `file:`/`link:` paths into `package.json` or lockfiles on ship or CI.
- **Status**: `npm run status` reports linked repo worktrees and version drift locally.

---

## 7. Architecture: the module map

Most AI-built apps accumulate an accidental architecture. The kit makes architecture an explicit decision held by the gate.

During `/setup`, a personal project starts with one proposed map traced through a real task. Teams and customer projects compare options with `/arch design` (any owner can ask for it too):

1. Lists the project's forces (what varies, what must never break, scale, team). You correct them.
2. **Three architect agents** each propose an option as a text figure (modules in tiers, seams, moves from today's code).
3. **A critic agent** walks three likely future features through each option, counting files touched outside the new module.
4. You pick. The result is a **proposal**, not an automatic edit.

**The map** lives under `modules` in `workflow/config/rules.json` (each module's `path`, `tier`, `door`, `uses`, and `owns`). Agents cannot edit it directly.

| Command | Does |
|---|---|
| `npm run arch -- --where <file>` | Shows a file's module, tier, allowed uses, and callers. |
| `npm run arch -- --draft` | Drafts an initial map from today's code and lists import loops to cut. |
| `npm run arch -- --propose "<title>"` | Writes a proposal to change the map in `docs/architecture/proposals/`. |
| `npm run arch -- --fit` | Checks whether the app is outgrowing its map. |
| `npm run arch -- --approve <n>` | **Owner only**, in your terminal. Writes the map and updates module `CLAUDE.md` files. |

**One folder per module.** Each module is one folder with its front door and a generated `CLAUDE.md` stating what it owns and may use. Coding agents load that file automatically when working in the folder, and the gate fails if it drifts from the map.

---

## 8. Phases and reply detail

### Phases
A weekend prototype and a paid product should not carry the same friction. `npm run phase` (`workflow/tools/phase.mjs`) reads facts about your project (deploy address, personal data record, payment packages, production infra) rather than guessing:

| Phase | When | What changes |
|---|---|---|
| **prototype** | Nothing outside depends on it | Structure checks advise; plans only for large cards; `/ship` runs reached tests. |
| **pilot** | Real users or their data | Untested code, docs, licences and errors fail; `/ship` runs the full suite; screens walked before hand-over. |
| **production** | Takes money or people rely on it | Every check fails; plans from medium cards; required before production deploys. |

The kit tells you when facts fit a stricter phase; **you** edit `workflow/levels.json` to switch. Safety stops (commits, pushes, sign-off, secrets, migrations, AI wrapper, typecheck, tests) are always on in every phase. The gate prints any loosened checks on every run.

### First Look
The first medium or large UI card with real content and no established Look offers three choices: `/ui look` (recommended for teams/customers), a single live draft (recommended for personal projects), or three mockups. Approving a first draft records its visual tokens in `docs/STYLE.md`.

### Reply detail (`replies`)
Set `"replies"` in `workflow/levels.json` to `"plain"` (default, concise user-focused language), `"technical"` (names files, modules, and mechanisms), or `"detailed"` (full breakdown). You can override it for a single turn in chat. Saved GitHub card plans always keep exact paths, symbols, and pass/fail test cases regardless of chat reply style.

---

## 9. Code health and the step back

Left unchecked, AI agents patch the same fragile area repeatedly. The kit watches for that:

- **Repeated fixes**: During `/work` or `/spec`, recent file repair history surfaces automatically. A recurring root cause gets a regression test and a concrete reshape in the same plan before the fix.
- **Repeated feedback**: When the same issue returns in a session, the builder reproduces it and checks the earlier fix. An underlying design flaw gets one revised plan for approval. If you approve keeping the design, `/work` records it so the warning stays quiet until fresh repairs.
- **One home per rule**: The `reuse` check and planning skills push changes into the rule's existing home instead of adding special cases beside it.
- **`npm run health`**: Reports median files touched per card, seam counts, optional-field growth, test growth vs code growth, and hotspots (churned large files, untested churn, flaky tests, import cycles, files builders flagged as obstacles).
- **`/anatomy`**: Maps a flow's scattered kind checks, duplicate rules, and look-alike functions, and proposes cleanup cards.
- **`npm run move`**: Renames files/folders and rewrites all TypeScript/JavaScript imports, config paths, and baseline entries in one safe command (`--door` adds an `index.ts` front door).
- **`npm run shipped`**: Tracks actual lines, files, days, tokens, and feedback rounds per card against its effort label.

---

## 10. Keeping sessions cheap

An agent re-pays for every token it read earlier on every later turn. The kit cuts context bloat at every step (`workflow/guides/TOKENS.md`):

- **Scripts before models**: Mechanical checks run as Node scripts; the model reads one line.
- **Right model per tier**: `workflow/config/models.json` routes lightweight commands to `fast`, builds to `primary`, and hard design/review work to `deep`.
- **Fresh context per build**: `/work` spawns fresh worktree subagents so implementation never drags planning chatter through every feedback round.
- **Short root rules**: Byte budget on `CLAUDE.md`/`AGENTS.md`; folder-specific rules live in module `CLAUDE.md` files loaded on demand.
- **Searched file map**: `npm run map -- --find <words>` prints at most 25 matching lines; every source file opens with a one-line summary comment.
- **Quiet output**: Tests print only failures; the gate prints one line per check.
- **Cost and usage tracking**: `npm run cost` shows tokens by model, command, and day (`--efficiency --days 30`, `--by-kit`); `npm run kit:usage -- --days 30` lists installed skills, guides, scripts, and modules with no recent observed activity across Claude Code, Codex, and Antigravity.

---

## 11. Modules and the guide library

### Optional modules
Each module has kit-managed machinery (kept up to date on `--update`) and starter files (yours to edit). Add or remove with `--with <name>` / `--without <name>`.

| Module | Included by default in | What you get |
|---|---|---|
| **ui** | `solo`, `product`, `team` (skipped for `package`-only repos) | `/ui` boards (A/B/C variants + screenshots), `/ui look`, `docs/STYLE.md` tokens, safe DOM helper, headless Chrome smoke walks, smoothness (`smooth.mjs`) and memory (`memory.mjs`) checks, style drift (`npm run look`). |
| **security** | `solo`, `product`, `team` | Input guards (TS, Python, Go, Rust), safe fetch refusing private IPs with size/time caps, permissions table + test, hostile-input tests. |
| **testing** | `solo`, `product`, `team` | Fake clock, fakes, test-data builders, and property-testing examples/recipes. |
| **dev** | `solo`, `product`, `team` | Windows `dev.cmd` and `start.cmd`, dev check, `.env.example`. |
| **production** | `product`, `team` | TypeScript server with validated settings, safe JSON logs, health/readiness, graceful shutdown, security headers, rate limits, personal data record. |
| **deploy** | `product`, `team` | Dockerfile per language, `npm run deploy` with health-gated canary and automatic rollback, CI image build with Trivy scan and SBOM. |
| **cluster** | Opt-in (`--with cluster`) | Hardened Helm chart and Argo CD apps per environment. |
| **ai** | Opt-in (`--with ai`) | Single model wrapper with spend caps, limits, untrusted-data markers, leaked-instruction canary, schema validation, and `npm run cases`. |
| **map** | Opt-in (`--with map`) | App map: yes/no decision trees and request pages. |

### Package-only repos
Set `"surfaces": ["package"]` (and optional `usedBy` app folders) in `workflow/config/project.json`. Web-only checks (`page weight`, `speed`, `starts`) and the `ui` module are skipped automatically, and `npm run release -- patch` (or `minor` / `major`) bumps versions cleanly and prints update lines for downstream apps.

### On-demand guide library
Specialized reference guides (API design, frontend frameworks, splitting a module into its own repo, common app parts like email/payments/uploads, building AI agents, A2A, service mesh, paid ads) stay out of your repo until needed:

```sh
npm run library -- --list          # see available guides and when each helps
npm run library -- --show split    # read a guide directly from the kit
npm run library -- --add split     # copy it into your project and keep it updated
```

---

## 12. Installing, profiles, agents and updates

### Install and verify
Run from your project's git root (or pass the target path):

```sh
node ../ai-workflow-kit/install.mjs . --dry-run
node ../ai-workflow-kit/install.mjs . --profile solo --agent claude
```

Install the printed npm dependencies, run `npm run doctor` to verify local prerequisites, settings and generated files, confirm hook trust in your agent, and run `/setup`.

Run `node install.mjs --help` in the kit for all flags (`--profile`, `--agent`, `--with`, `--without`, `--lang`, `--project`, `--repo`, `--prefix`, `--skip`, `--take`, `--dry-run`, `--update`, `--backup`, `--rollback`, `--check`, `--uninstall`).

### Profiles
`--profile <name>` sets your starting point (default `product`):

| Profile | What it includes |
|---|---|
| `minimal` | The gate, `verify`, `doctor`, `status`, `config`, `levels`, `models`, `map`, and CI checks only. No agent skills, board, or sessions. |
| `solo` | The build loop (`setup`, `next`, `idea`, `work`, `spec`, `build`, `ship`, `review`, `check`, `docs`, `debug`, `lesson`, `arch`, `anatomy`, `shape`, `spike`, `tidy`), day-one modules (`ui`, `security`, `testing`, `dev`), board, sessions, and stop points. |
| `product` | `solo` plus later-stage parts (`estimate`, `advise`, `launch`, `market`, `retro`, `secops`, `setup-check`) and the `production` and `deploy` modules. |
| `team` | `product` plus PR flow (`session.flow: "pr"`), required GitHub reviews (`npm run protect`), and team roles. |

`--with <part>` and `--without <part>` add or remove modules, later-stage parts, or library guides. Day-one architecture and hygiene tools (`arch`, `anatomy`, `shape`, `spike`, `tidy`) are always included in profiles with skills.

### Agents and canonical `AGENTS.md`
Use `--agent claude|codex|opencode|antigravity` on install or update to enable an integration while keeping existing ones:

- **Claude Code**: Uses `.claude/skills/` and `.claude/settings.local.json` directly.
- **Codex**: Enable `harness.codex: true` (or `--agent codex`), run `npm run harness`, review `AGENTS.md` and trust project hooks in `/hooks`, then use `$setup` / `$next`. See `workflow/guides/CODEX.md`.
- **OpenCode**: `npm run harness` generates `.opencode/commands/`, `.opencode/plugins/stop-points.js`, and `opencode.jsonc` using models from `workflow/config/models.json`.
- **Antigravity (Gemini)**: `npm run harness` writes `GEMINI.md`, `.agents/skills.json`, and `.agents/hooks.json` wired to `stop-points.mjs`.
- **Canonical `AGENTS.md`**: Run `npm run harness -- --migrate-agents-md` to make `AGENTS.md` your canonical rules file (turning `CLAUDE.md` into an `@AGENTS.md` shim and updating `GEMINI.md`, `map`, and `gate`).

### Languages and existing projects
- **Languages**: TypeScript gets everything. Python (via `uv`), Go, and Rust get the gate, language-native check/test commands, and core checks; TypeScript and Rust also get import layer checks. Auto-detected from manifests or set with `--lang`.
- **Existing projects**: Your files are preserved, kit rules are appended to `CLAUDE.md` between markers, and today's state becomes `baseline.json`. See `workflow/guides/TAKEOVER.md`.

### Updating, backup, rollback and uninstalling
- **Preview**: `node ../ai-workflow-kit/install.mjs . --update --dry-run` (or `--check` to see how far behind you are).
- **Update with backup**: `node ../ai-workflow-kit/install.mjs . --update --backup`. Untouched kit files update, your edited files stay (use `--take <path>` to adopt the kit's copy), migrations run once, and a restore point is saved in the worktree's git directory.
- **Rollback**: `node ../ai-workflow-kit/install.mjs . --rollback --dry-run`, then without `--dry-run`. Refuses to overwrite if a backed-up path was edited afterward; unrelated later edits stay intact.
- **Uninstall**: `node ../ai-workflow-kit/install.mjs . --uninstall` removes kit machinery and leaves your project files.

---

## 13. How the kit tests itself

A kit that tells agents to test everything tests itself at four levels:

1. **`npm run test:quick`**: Tests installer helpers, config, verification, and migrations in seconds, plus `scripts/text-sizes.mjs` so agent-read text never grows without a recorded reason.
2. **`npm test`**: Installs the kit into fresh throwaway projects (TypeScript, lean, Vite, Python, Go, Rust, cluster, and an upgrade from an older tag) and runs map, baseline, and the full gate in each.
3. **Skill tests** (`scripts/skilltest.mjs`): Runs headless agent sessions against a fake GitHub to verify stop points (no unasked commit, no board edit from a read-only command).
4. **Quality runs** (`npm run test:quality`, `scripts/qualitytest.mjs`): Grades skill answers on small planted projects with known flaws, 3 trials each, using deterministic script graders first and a judge model only where needed. Scores live in `scripts/quality-scores.jsonl`. `npm run test:quality -- --summary` and `npm run test:quality:audit` inspect and validate records offline.

**The bare run**: `npm run test:quality -- --bare` strips `CLAUDE.md` and skill bodies to their front matter. Where the bare model scores just as high, the kit's text no longer pays for its tokens and gets cut. On kit 4.94.0 the full kit averaged 0.94 against 0.85 bare (3/3 vs 0/3 on planning).

Every change to the kit itself is reviewed before commit by a fresh agent (`npm run review`) looking for bugs only.

---

## 14. The practices behind it

The kit turns established AI-coding practices into runnable scripts and hooks:

| Practice | Source | In the kit |
|---|---|---|
| Non-negotiable rules belong in hooks, deny rules and checks; text is for guidelines | [Claude Code best practices](https://code.claude.com/docs/en/best-practices) | The gate, stop-point hooks, owner-only commands |
| Give the agent a deterministic check before "done" | Claude Code best practices | `npm run gate`, `npm run verify -- --plan`, `/ship` |
| Plan first, then build in a fresh context | Claude Code best practices; [GitHub Spec Kit](https://github.github.com/spec-kit/) | `/work` plans on the card, then builds in fresh worktree subagents |
| Keep root rules short; scope rules to folders; put procedures in skills | Claude Code best practices | `CLAUDE.md`/`AGENTS.md` byte budget, module `CLAUDE.md` files, 24 skills |
| A reviewer that did not write the code | Claude Code best practices | `/review` (and opposite-model `session.mjs --spawn`), `npm run review` |
| Parallel agents in separate worktrees | Claude Code best practices | `session.mjs` worktrees, ports, and file claims |
| Red, green, refactor; watch for loosened or deleted tests | [Kent Beck, *Augmented Coding: Beyond the Vibes*](https://newsletter.kentbeck.com/p/augmented-coding-beyond-the-vibes) | Risk-based verification, `loosened` check, failing test first on bugs |
| Tidy first: structural change before behavioural change | Kent Beck | The step back, `refactor` cards, `npm run move` |
| Context is finite: retrieve just in time, keep tool output small | [Anthropic, *Effective context engineering for AI agents*](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | Searched file map, quiet tests, one card at a time, on-demand guide library |
| Evals: code graders first, several trials, track regressions | [Anthropic, *Demystifying evals for AI agents*](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) | `npm run test:quality`, 3 trials each, `--bare` comparisons, offline CI audit |

Where the kit goes further: the agent cannot loosen its own rules, the architecture is held by a check rather than a paragraph in a doc, and the kit measures whether its own instructions still earn their tokens.
