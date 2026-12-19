<p align="center">
  <img src="docs/assets/cairvio-banner.jpg" alt="Cairvio — Scripts check. The AI judges. You decide." width="100%">
</p>

<p align="center">
  <strong>Standalone workflow CLI for AI coding agents</strong><br>
  Claude Code · Codex · OpenCode · Antigravity (Gemini) · Node 26+
</p>

<p align="center">
  <a href="CHANGELOG.md"><strong>Release v6.0.0</strong></a> ·
  <a href="docs/CAIRVIO-GUIDE.md"><strong>Cairvio Guide</strong></a> ·
  <a href="GUIDE.md"><strong>Deep Dive</strong></a> ·
  <a href="CAIRVIO.md"><strong>Architecture Plan</strong></a>
</p>

---

# Cairvio (AI Workflow Kit)

**Scripts check. The AI judges. You decide.**

A standalone workflow CLI for building real apps with Claude Code, Codex, OpenCode, or Antigravity (Gemini) that keeps agents honest, cheap, and on track: plans you approve, risk-based verification, a gate of ~50 deterministic checks, one commit only when you say "done", and an architecture the agent cannot quietly bend — **installed once per machine, pinned per repo, with zero kit bloat copied into your projects.**

---

## Why this exists

AI coding agents write code fast, but struggle once an app becomes real:

- They say **"done"** when it is not done.
- They **drift**: a second copy of a rule here, a special case there, a test quietly loosened to get green.
- They **forget** what you told them last week, and re-read half the repo every chat to find out again.
- They **cost** more than they should, because every token read early is re-paid on every later turn.

Most kits answer with more prompt text. This one answers with a different rule:

**Whatever a script can check, a script checks.** Layers, module boundaries, file sizes, copied code, secrets, licences, stale docs, loosened rules, verification planning, and security reports all run as deterministic Node scripts. The model is kept for judgement: the plan, the code, the review, and the words it says to you.

- **Honest**: a script cannot be talked out of failing.
- **Cheap**: a passing gate prints one line per check; a failure prints only the failing tail.
- **Safe**: commits, pushes, and rule loosenings wait for *your* word, enforced by hooks and owner-only commands.

---

## Quick start

Needs **Node 26+**, **git**, the [GitHub CLI](https://cli.github.com/) (for the board), and your coding agent.

### Cairvio standalone CLI (recommended for new & migrated repos)

Install once per machine and pin an exact version in `cairvio.json` — zero kit scripts or tests copied into your repo:

```sh
cairvio setup                                            # prepare local version cache (or --from <tarball> offline)
cairvio skill install --user --agents claude             # once per machine: thin /next, /work, /ship pointers
cd my-app && cairvio init --profile solo --agents claude # enable an existing TS, Python, Go or Rust repo
cairvio new my-app --lang typescript --agents claude     # or scaffold a new project
```

```text
        ▗▄██▙
        ▝▀▀▀▘
      ▗▄███▓▓▙▄        ▄█████▄    ▄██▄    ██  ██████▄  ██▖    ▗██ ██   ▄█████▄
      ▝▀▀▀▀▀▀▀▘       ██▀   ▀▀   ▟█▘▝█▙   ██  ██   ██  ▝█▙    ▟█▘ ██  ██▀   ▀██
     ▗▄▄▄▄▄▄▄▄▖       ██        ▗██▄▄██▖  ██  ██████▀   ▝█▙  ▟█▘  ██  ██     ██
    ▟█████▓▓▓▓▓▓▙     ██▄   ▄▄  ▟█▀▀▀▀█▙  ██  ██  ▀█▄    ▝█▙▟█▘   ██  ██▄   ▄██
     ▝▀▀▀▀▀▀▀▀▀▘       ▀█████▀ ▗█▛    ▜█▖ ██  ██   ▀█▄    ▝██▘    ██   ▀█████▀
    ▄▄▄▄▄▄▄▄▄▄▄▄▄
  ▗██████▓▓▓▓▓▓▓▓▓▖   Scripts check. The AI judges. You decide.
   ▝▀▀▀▀▀▀▀▀▀▀▀▀▀▘

  Cairvio v6.0.0
  ✓ Installation complete

  Where to next?

  cairvio init     Set up a project
  cairvio new      Scaffold a new project
  cairvio help     Explore commands
```

Full standalone guide (modules, layered config, offline use, rollback, eject, troubleshooting & 5.x support window): **[`docs/CAIRVIO-GUIDE.md`](docs/CAIRVIO-GUIDE.md)**.

---

## How Cairvio is structured

```mermaid
flowchart LR
  subgraph Machine["Your Machine (installed once)"]
    CLI["cairvio CLI"]
    Cache["~/.cairvio/versions/6.0.0/<br/>Checks, scripts, skills, guides, modules"]
    HomeCfg["~/.cairvio/config.json<br/>Personal settings (models, ports, editor)"]
    Pointers["~/.claude/skills/, ~/.codex/skills/, ...<br/>Tiny 8-line thin skill pointers"]
  end

  subgraph Repo["Your Project Repo"]
    Pin["cairvio.json<br/>Exact version pin, profile, modules"]
    Levels[".cairvio/levels.json<br/>Owner-only rules (phase, check levels)"]
    Glue["Hooks + CLAUDE.md block + .cairvio/glue.json"]
    App["src/, tests/, docs/<br/>Your app code"]
  end

  CLI -->|"reads pin"| Pin
  CLI -->|"runs exact version"| Cache
  CLI -->|"merges personal prefs"| HomeCfg
  CLI -->|"enforces owner rules"| Levels
  Pointers -->|"cairvio skill show"| CLI
  Glue -->|"cairvio stop-points"| CLI
```

### Day-to-day workflow

```mermaid
flowchart LR
  Idea["/idea<br/>Add card to board"] --> Next["/next<br/>Pick best card"]
  Next --> Plan["/work 42<br/>Plan -> STOP for your YES"]
  Plan --> Build["Worktree session<br/>Fresh agent builds"]
  Build --> Gate["cairvio gate --all<br/>~50 deterministic checks"]
  Gate --> Try["You try it"]
  Try -->|"feedback"| Build
  Try -->|"done"| Ship["/ship<br/>1 commit on main"]
  Ship -->|"push"| Push["git push"]
```

### Legacy 5.x copy-into-repo installer

```sh
git clone https://github.com/victorwillem2023/ai-workflow-kit
gh auth login && gh auth refresh -s project      # the board lives in GitHub Projects

cd my-app                                         # any git repo: new or existing
node ../ai-workflow-kit/install.mjs . --profile solo --agent claude --dry-run   # preview what it adds, changes and keeps
node ../ai-workflow-kit/install.mjs . --profile solo --agent claude
```

Run `node ../ai-workflow-kit/install.mjs --help` to compare profiles (`minimal`, `solo`, `product`, `team`) and see all installer flags. The installer preserves existing npm scripts; if `doctor`, `gate`, or `status` already exists in your `package.json`, run `node workflow/tools/<name>.mjs` directly.

### Pick your agent

Pass `--agent` on install or update to enable an integration without overwriting other agent settings (omit it to keep your current choice; `minimal` has no skills):

| Flag | First session | Day to day |
|---|---|---|
| `--agent claude` | `/setup` | `/next` |
| `--agent codex` | Review `AGENTS.md` and trust project hooks in `/hooks`, then `$setup` | `$next` |
| `--agent opencode` | Review the project plugin and `opencode.jsonc`, then `/setup` | `/next` |
| `--agent antigravity` | Review `GEMINI.md` and `.agents/`, then ask for the setup skill | Ask for the next skill |

After installing:
1. Run the `npm install` line printed by the installer.
2. Run `npm run doctor` to check local prerequisites, settings, and generated files.
3. Confirm hook trust in your agent, then run `/setup`. It interviews you (audience, product, stack), writes your rules, config and first docs, creates the board, agrees on an initial architecture map, and stops for your yes before the first commit.

---

## How to use it

Most days you only need three commands — `/next`, `/idea`, and `/work`:

```text
/idea a button to export a PDF        → adds a card to your GitHub board (duplicates checked first)
/next                                 → shows the board, open sessions, and the best next card(s)
/work 42  (or /work 12 14 15)         → saves a short plan to the card; on your yes, builds in fresh worktree subagent(s) and stops
   you try the URL(s) it gives you and send feedback in the same chat
"finish it"                           → runs gate:ship, fresh-eyes review if due, one commit on local main (or PR in team)
node workflow/scripts/session.mjs --push → pushes only when you say so
```

- **Not sure where you left off?** Run `npm run status` in the app or a session worktree to see the branch, linked cards, git changes, recorded gate results, and next step locally (no GitHub call, no checks rerun). Use `npm run status -- --commands` to list your profile's local tools, or `/next resume` in chat for unfinished sessions.
- **Want to verify before coding or shipping?** `npm run verify -- --plan` picks the checks and tests that fit the risk of your change.
- **Solo vs team**: Solo lands one commit per card on local `main` and waits for your push. `team` opens pull requests and requires both a passing gate and a reviewer approval (`npm run protect`). Both isolate parallel work in separate git worktrees.

---

## Configuration at a glance

In **Cairvio 6.0**, settings are split across three scopes (`defaults -> user -> project -> owner`):

| Where | What it controls | Check with |
|---|---|---|
| `cairvio.json` | **Project (shared)**: exact Cairvio `version` pin, `profile`, `language`, `modules`, `agents`, `commands`, `repo`, and project overrides. | `cairvio config show`<br>`cairvio config explain` |
| `~/.cairvio/config.json` | **User (personal)**: model roles, profiles, hosts, providers, budgets, retry, launcher, ports, editor. Never overrides project/owner rules. | `cairvio models`<br>`cairvio config get <key>` |
| `.cairvio/levels.json` | **Owner-only**: project `phase` (`prototype` \| `pilot` \| `production`), chat `replies` detail (`plain` \| `technical` \| `detailed`), per-check levels (`fail` \| `advise` \| `off`), and card-size thresholds. | `cairvio levels`<br>`cairvio phase` |

*(Existing 5.x repos keep `workflow/config/*.json`, `workflow/config/models.json`, and `workflow/levels.json` until migrated with `cairvio adopt`.)*

Full breakdown: **[`docs/CAIRVIO-GUIDE.md`](docs/CAIRVIO-GUIDE.md)**, **[`GUIDE.md#3-configuration`](GUIDE.md#3-configuration)**, and [model routing](payload/workflow/guides/MODELS.md).

---

## Updates, recovery and maintenance

- **Cairvio pin upgrade & rollback**:
  ```sh
  cairvio update --to 6.0.1 --from <tarball-or-dir> --dry-run
  cairvio update --to 6.0.1 --from <tarball-or-dir>
  cairvio sync                   # refresh managed hooks and CLAUDE.md rules block if needed
  cairvio restore                # roll back any init, sync, update, module, adopt or eject
  ```
- **Adopt an existing 5.x repo**: `cairvio adopt --dry-run`, then `cairvio adopt --apply` (never `rm -rf workflow/`; keeps user edits and rolls back on failure).
- **Leave cleanly**: `cairvio eject` removes unchanged managed integration files and reports any edits it kept.
- **Legacy 5.x update** (maintenance mode): `node ../ai-workflow-kit/install.mjs . --update --backup` (recover with `--rollback`).

---

## What's in the box

| Part | What it does for you | Guide |
|---|---|---|
| **Skills** | 25 slash commands from idea to launch (`/next`, `/idea`, `/models`, `/shape`, `/spec`, `/work`, `/build`, `/ui`, `/review`, `/ship`, `/debug`, `/arch`, `/anatomy`, `/launch`, `/retro`, etc.) using neutral tiers routed by `models.json`. | [Skills](GUIDE.md#2-the-skills-and-how-to-run-a-card) |
| **Configuration** | 7 topic files over defaults (`workflow/config/`), model routing (`models.json`), and owner-only strictness & reply detail (`workflow/levels.json`). | [Configuration](GUIDE.md#3-configuration) |
| **Gate & verification** | `npm run verify -- --plan` for risk-based verification plus ~50 deterministic gate checks: layers, module map, sizes, copies, reuse, secrets, licences, style drift, stale docs, loosened rules, and reached tests. | [Gate & verification](GUIDE.md#4-the-gate-and-verification) |
| **Stop points** | Cross-agent hooks (`stop-points.mjs`): no commit without "done", no push without "push", no code edits in the main folder, owner-only commands blocked from agents. | [Stop points](GUIDE.md#5-stop-points-what-only-you-can-do) |
| **Sessions, board & multi-repo** | GitHub Projects backlog, one worktree/branch/port per card, single-chat `/work` with fresh worktree subagents, pluggable `session.launcher`, and unified `/next` across linked `project.repos`. | [Sessions & board](GUIDE.md#6-sessions-the-board-and-multi-repo-workspaces) |
| **Architecture map** | `/arch design` agrees on a module map during setup (one proposal for personal apps, three compared for teams/customers). Each module is a folder with a `CLAUDE.md` enforced by the gate. | [Architecture](GUIDE.md#7-architecture-the-module-map) |
| **Phases & replies** | `prototype`, `pilot`, `production` inferred from project facts (`npm run phase`), plus configurable chat detail (`plain`, `technical`, `detailed`). | [Phases & replies](GUIDE.md#8-phases-and-reply-detail) |
| **Code health** | Repeated-fix detection, `/anatomy`, `npm run health`, `npm run move`, seams and contract tests. | [Code health](GUIDE.md#9-code-health-and-the-step-back) |
| **Cost control** | Fresh subagent context per build, searched file map, quiet test output, `npm run cost`, `npm run kit:usage`. | [Tokens](GUIDE.md#10-keeping-sessions-cheap) |
| **Modules & library** | Optional UI boards, security guards, testing fakes, production server, canary deploy, Helm cluster, AI wrapper, plus on-demand guides via `npm run library`. | [Modules & library](GUIDE.md#11-modules-and-the-guide-library) |
| **Quality runs** | Planted-project evals graded with and without the kit so instructions that no longer earn their tokens get cut. | [Quality runs](GUIDE.md#13-how-the-kit-tests-itself) |

---

## Fits your setup

- **Agents**: Claude Code natively; Codex, OpenCode, and Antigravity (Gemini) via `npm run harness` (writing commands, skills bridges, permissions, and stop-point hooks from the same skills). Run `npm run harness -- --migrate-agents-md` to make `AGENTS.md` canonical with `CLAUDE.md` as a shim. See [Codex setup](payload/workflow/guides/CODEX.md).
- **Languages**: TypeScript gets everything. Python (via `uv`), Go, and Rust get the gate, native test/check commands, and core checks; TypeScript and Rust also get import layer rules.
- **Profiles**: `minimal` (gate and checks only, no skills/board/sessions), `solo` (build loop + day-one modules), `product` (default; adds later-stage skills + production/deploy), `team` (PRs and required reviews). Adjust with `--with` and `--without`.
- **Multi-repo & packages**: Link sibling repos via `project.repos` for a unified `/next` board and safe local package linking; set `project.surfaces: ["package"]` for libraries/engines (`npm run release`).
- **Existing projects**: Your files stay untouched, kit rules append between markers in `CLAUDE.md`, and today's state becomes `baseline.json` so you only have to avoid getting worse.

---

## Built on what the best AI-coding advice says

| The practice | Where it comes from | How the kit holds it |
|---|---|---|
| Rules that must always hold belong in hooks and checks, not prompt text | [Claude Code best practices](https://code.claude.com/docs/en/best-practices) | The gate, stop-point hooks, owner-only commands |
| Give the agent a check to run before it says "done" | Claude Code best practices | `npm run gate`, `npm run verify -- --plan`; `/ship` refuses to commit on red |
| Plan first, then build from the written plan in a fresh context | Claude Code best practices, [GitHub Spec Kit](https://github.github.com/spec-kit/) | `/work` saves the plan to the card, stops for yes, and builds in fresh worktree subagents |
| Test-driven development; watch for loosened or deleted tests | [Kent Beck, *Augmented Coding*](https://newsletter.kentbeck.com/p/augmented-coding-beyond-the-vibes) | Risk-based verification (`npm run verify -- --plan`); `loosened` fails any rule or test weakened without your OK |
| Tidy first: structure before behaviour | Kent Beck | The step back: a fragile part is reshaped before its next fix |
| Keep root rules short; scope rules to one folder | Claude Code best practices | Byte budget on `CLAUDE.md`/`AGENTS.md`; a `CLAUDE.md` per module folder |
| Context is scarce: load just in time, keep tool output small | [Anthropic, *Effective context engineering*](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | Searched file map, quiet tests, one card at a time, on-demand guide library |
| A reviewer that did not write the code | Claude Code best practices | `/review` in fresh eyes (or opposite model via `session.mjs --spawn`) |
| Parallel agents in separate worktrees | Claude Code best practices | `session.mjs`: one worktree and port per card, file claims so two never collide |
| Evals: deterministic graders first, several trials, track regressions | [Anthropic, *Demystifying evals*](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) | `npm run test:quality`: planted projects, script graders first, 3 runs each, scores kept |

---

## Measured, not claimed

The kit grades its own skills on small planted projects with a known flaw, three runs each, once with the full kit and once "bare" (`CLAUDE.md` emptied, each skill cut to its front matter). On kit 4.94.0:

| | Full kit | Bare |
|---|---|---|
| Average score over 5 scenarios | **0.94** | 0.85 |
| Runs that passed | **12 of 15** | 8 of 15 |

The biggest gap is in planning: asked to spec a feature, the bare agent never once named the one home a rule should live in (0 of 3 passes vs 3 of 3 with the kit). Where the bare run scored higher (code review: 1.00 vs 0.93), that signals text to cut. Raw scores: [`scripts/quality-scores.jsonl`](scripts/quality-scores.jsonl).

In a kit checkout, `npm run test:quality:audit` and `npm run test:quality -- --summary` inspect and validate recorded scores offline (`--list` browses scenarios; running scenarios like `npm run test:quality -- spec-saved-trips work-stale-results` uses paid model calls, with `--label <name>` to tag model configurations).

---

## Honest about what is not there yet

- Built and used first on Windows; everything except two `.cmd` helpers is plain Node and runs anywhere.
- The `production` server module is TypeScript only for now.
- Feature-flag code, accessibility tests as kit code, and errors from a tracker becoming cards by themselves are **not yet** shipped.
- New parts enter the kit from real projects running into their lack. Unproven guides (service mesh, ads, agent-to-agent) live in the library and say "Not yet tried in a real project" at the top.

---

## Learn more

- **[`GUIDE.md`](GUIDE.md)**: every part of the kit, how to configure it, and why.
- [`CHANGELOG.md`](CHANGELOG.md): every version, what changed and why.
- In an installed project: `workflow/guides/WORKFLOW.md` (day to day) and `workflow/tools/README.md` (script reference).

MIT licensed. See [`LICENSE`](LICENSE).
