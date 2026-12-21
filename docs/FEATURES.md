# What can I do with Cairvio?

[Quick start](../README.md) · [Settings](../GUIDE.md) · [Install and repair](CAIRVIO-GUIDE.md)

**Start with the task you have.** You can use the local checks and task folders without connecting GitHub or setting up a model provider.

| I want to… | Start here |
| --- | --- |
| Understand an existing project | [Take a tour](#take-a-tour) |
| Know what my agent can do | [Agent skills](#agent-skills) |
| Pick up an issue | [Find work on GitHub](#find-work-on-github) |
| Work on two changes at once | [Task folders](#task-folders) |
| Check a change or understand a failure | [Checks and review](#checks-and-review) |
| Finish work safely | [Before merging](#before-merging) |
| Change settings or agent permissions | [Settings and hooks](#settings-and-hooks) |
| Add UI, testing or deployment tools | [Optional modules](#optional-modules) |
| Manage versions, recover or uninstall | [Installation and recovery](#installation-and-recovery) |

## Take a tour

Open the folder containing `cairvio.json`. Ask your agent to **run `cairvio skill show setup` and follow the instructions with you**. Say whether you want a tour, help fixing the checks, or help choosing settings. The walkthrough starts by reading the repo and asks before making changes.

To explore on your own, try these in a terminal.

| Command | What it tells you |
| --- | --- |
| `cairvio status` | The project version, profile, phase, branch, number of changes, and paths to the current and main folders. |
| `cairvio doctor` | Whether the runtime is present, the settings are valid and managed files match. Run the actual test commands separately. |
| `cairvio help` | Commands supported by this CLI. Use `cairvio --project /path/to/app status` to select a different project. |
| `cairvio --version` | The version bundled with the executable. A project can pin another version. |

## Agent skills

A **skill** is a set of instructions your agent follows in chat. A **CLI command** runs in your terminal. For example, the `work` skill helps plan and carry out a board card. The command `cairvio work fix-search` just creates a branch and working folder.

Run `cairvio skill list` to see what's available in this repo. Ask “Read `cairvio skill show debug` and help me reproduce why clearing the search leaves a blank page.” With [personal shortcuts](CAIRVIO-GUIDE.md#agent-shortcuts), you may be able to type `/debug` or `$debug` directly.

These tables describe the intended tasks. Some skills rely on a GitHub board, a reviewer, or project scripts. If an instruction names a missing script, ask the agent to check `cairvio help` and your project's scripts before proceeding.

### Decide what to build

| Skill | When it helps |
| --- | --- |
| `setup` | Understand this repo, verify its commands and choose preferences. |
| `next` | Resume unfinished work or pick an unblocked card. |
| `idea` | Capture a bug or feature on the board after checking for duplicates. |
| `tidy` | Sort a crowded backlog and surface decisions that block progress. |
| `advise` | Compare alternatives from several perspectives before making a decision. |
| `shape` | Decide whether an idea is worth building and narrow the first version. |
| `estimate` | Identify the effort, risks and dependencies behind a request. |
| `spike` | Test a risky assumption with a small experiment. |
| `spec` | Write a plan and acceptance criteria on a card before implementation. |

### Build and verify

| Skill | When it helps |
| --- | --- |
| `work` | Coordinate a board task from planning through implementation and handoff. |
| `build` | Implement or resume an approved plan in its task folder. |
| `ui` | Explore screen designs and compare alternatives. Requires the UI module. |
| `debug` | Reproduce an unexpected result and isolate its cause. |
| `check` | Run checks and explain the first actionable failure. |
| `review` | Get a fresh assessment of a change against the plan and risks. |
| `ship` | Walk through final checks, approvals and the project's delivery process. |

### Maintain and operate

| Skill | When it helps |
| --- | --- |
| `arch` | Decide which part of the app owns a responsibility and what may depend on it. |
| `anatomy` | Trace how an existing feature works and identify cleanup tasks. |
| `docs` | Update user instructions after a behavior change. |
| `lesson` | Turn a recurring correction into a reusable rule or check. |
| `models` | Discuss model roles, providers, budgets and retry preferences. |
| `secops` | Interpret a security report and prioritize follow-up work. |
| `launch` | Plan where the app will run and what it needs before deployment. |
| `market` | Work through positioning, pricing and reaching users. |
| `retro` | Review recent work and choose a process improvement. |

For background reading, run `cairvio skill guides` and open a listed guide with `cairvio skill guide WORKFLOW`. Guides explain a topic. Skills direct an agent through a task.

## Find work on GitHub

`cairvio board --labels` lists label groups locally. To search issues, sign in with GitHub CLI and check `cairvio config get project.repo`. If needed, set it to the correct repository with `cairvio config set project.repo owner/name`, replacing both parts.

```sh
cairvio board --search "empty state"
```

Results include issue numbers, titles, board positions when available and open or closed state. Searching leaves the board unchanged. To work without a board, describe a task directly and choose a short branch name.

## Task folders

A Git **worktree** is another checkout of the same repository on its own branch. Your editor can show the current app in one window and an experiment in another.

```sh
cairvio work fix-empty-state
cairvio session --list
```

Start from the main working folder on `main` with settings and hooks committed. Choose a new name using lowercase letters, digits and hyphens. Open the printed folder in your editor. Cairvio leaves dependency installation, local environment files and starting the agent to you.

To tackle another task, return to the main folder and create a second worktree with a different name. Use `session --list` to match each branch to its folder. If both run a development server, choose different ports.

## Checks and review

The **gate** runs automated checks from the Git root. It needs working `commands.test` and `commands.typecheck` entries in `cairvio.json`. [Check those commands first](../GUIDE.md#2-check-the-two-required-commands).

| Command | When to use it |
| --- | --- |
| `cairvio gate --list` | Preview affected tests without running them. An unfamiliar change can select everything. An empty list means no affected tests were identified. |
| `cairvio gate --all` | Run the full suite and project checks. The standalone CLI also requests the full suite for plain `cairvio gate`. |
| `cairvio gate --fresh` | Rerun tests when you suspect a cached result is hiding a problem. |
| `cairvio gate --base HEAD~1` | Compare against a specific local Git revision, here the previous commit. |
| `cairvio gate --ship` | Run the checks used for delivery. This does not merge changes. |

Different checks answer different questions. A boundary check can catch an import between layers. A size check can flag a function that has grown too large. A test can catch a broken empty state. A reviewer still needs to decide whether the message makes sense to the person seeing it.

If a check fails, read the first failing command or file, reproduce the problem, then rerun the check after fixing it. For a configuration failure, use `cairvio doctor`. For a review decision, ask the agent to compare the diff to the acceptance criteria. Use `cairvio levels --needs review medium` to check whether the project calls for review at that effort level.

### Local plan history

Cairvio records explicit plan saves, private local amendments (`cairvio board --plan-amend <card> --session <id> --text "..."`), check evidence, and delivery outcomes locally in `<CAIRVIO_HOME>/projects/<project-id>/history.sqlite` (default `~/.cairvio`, keyed by a random checkout ID in Git's shared metadata directory). The local history database and private amendments are never added to your repository or uploaded to GitHub (explicit `--plan-save` still posts to your GitHub card as before), and reads work completely offline even after worktree cleanup.

| Command | What it tells you |
| --- | --- |
| `cairvio history --card 42` | Original approved plan, pending amendments, recorded decisions, advisory scope differences, check freshness, and delivery status for card #42. |
| `cairvio history --session <id> --json` | Deterministic JSON report for one session (add `--details` in text mode for expanded plan, decision, and amendment excerpts). |
| `cairvio history --graph [--card 42]` | Human-facing product decision graph with Before/After supersession views and affected assumptions (`--export <file>` and `--restore <file>` support checksummed local backup/restore). |
| `cairvio board --decision 42 --propose "..."` | Record a local decision proposal (`--approve <id>` / `--reject <id>` / `--supersedes <id>` / `--location <file:line>` / `--idea` / `--input-file <json>` / `--stdin` / `--link <from-id> --assumes\|--depends-on\|--related <to-id>` / `--reason "..."` manage lifecycle and cross-session links locally without calling GitHub; explicit `## Decisions` bullets in plans are also captured automatically). |

During independent review (`cairvio review --run` or `cairvio build:loop`), reviewable approved decisions are passed to the reviewer with stable references (`D1`, `D2`, …) while builder proposals and private local rules stay withheld so undisclosed product-rule changes are caught independently. If a newer approved board plan arrives after a session started, adopt it explicitly with `cairvio board --plan-adopt <card> --session <id> --revision <rev-id>`. At handover (`session --handover`), direct finish, and PR completion, Cairvio prints a compact local decision summary and keeps cards with unresolved material departures out of *Waiting for your check* until the owner resolves them.

History is retained locally until you remove it: delete `<CAIRVIO_HOME>/projects/<project-id>/history.sqlite` to clear local history for one project (only delete `<git-common-dir>/cairvio-checkout-id` if you want to reset identity for every subproject in that Git checkout).

## Before merging

1. Try the change yourself in its task folder. Inspect `git status --short` and `git diff`, including new files. Review and commit the intended changes.
2. Run `cairvio ship --check` from the linked task folder. It checks that both working folders are clean, the task has new commits, and the task branch contains the current local `main`. It runs the shipping checks and checks the branches again.
3. A successful result means Git can move local `main` forward to the task commit. Follow your team's merge or pull request process. The check leaves both branches and the remote untouched.

If another task reached `main` first, bring those changes into your branch using your team's normal Git workflow, resolve conflicts and repeat the check.

## Settings and hooks

![Personal preferences live in the home folder, project settings in cairvio.json and owner rules in .cairvio/levels.json.](assets/cairvio-settings.svg)

Use `cairvio config show --scope project` to inspect shared values, `config get` for one value and `config explain` to trace its source. `config set` writes one value immediately. `config edit` opens the selected file. [See worked examples and undo instructions](../GUIDE.md).

- **Models.** `cairvio models --json` shows personal model profiles, hosts and the selected reviewer. Installing an agent integration does not configure model providers.
- **Phase.** `cairvio phase --json` shows the active phase, profile and source. A production project can have stricter requirements than a prototype.
- **Levels.** `cairvio levels` lists checks, safety stops, review thresholds and response detail. The owner chooses settings in `.cairvio/levels.json`.

### How agent integrations work

Hooks let an agent ask Cairvio about supported actions before they run. For example, a hook can check whether you approved a commit. Hook coverage varies by agent. Keep your normal permissions and review process in place.

| Command | Purpose |
| --- | --- |
| `cairvio harness --matrix` | Compare Claude Code, Codex, OpenCode and Antigravity support, file locations and limitations. |
| `cairvio harness --print` | Inspect proposed agent configuration. |
| `cairvio harness --check` | Verify the selected agents' hook files. |
| `cairvio harness --sync --dry-run` | Preview changes to agent integrations only. Remove `--dry-run` to apply. |
| `cairvio sync --dry-run` | Preview the broader set of managed files, including rules and optional CI. Apply with `cairvio sync` and verify with `cairvio sync --check`. |
| `cairvio stop-points` | Receives events from configured agent hooks. The integration supplies the event mode and input automatically. |

## Optional modules

Start with `cairvio module list`. Modules add project-specific tools, reference material or starter files. Choose only the ones the app needs.

| Module | What it offers |
| --- | --- |
| `ui` | Screen design boards, style tokens, DOM testing and the UI skill. |
| `testing` | A fake clock and examples for replacing external dependencies in tests. |
| `security` | Input validation, safer outgoing requests and related tests. |
| `ai` | A shared place to call a model, limit usage and test example cases. |
| `map` | Pages that document the app and how requests move through it. |
| `dev` | Local startup scripts and development environment checks. |
| `production` | Server settings, logging, health checks, request IDs and error responses. |
| `deploy` | Container build files, deployment settings and guides. |
| `cluster` | A Helm chart and cluster guidance. Requires `deploy`. |

For example, preview `cairvio module add ui --dry-run`, then run `cairvio module add ui` to enable it. Include `--scaffold` in both commands if you want starter files. Inspect `git status --short` and `git diff` for changes to settings and package scripts.

Use `cairvio module list --json` to find runtime scripts, then `cairvio module run MODULE SCRIPT` with the listed names. Preview removal with `cairvio module remove ui --dry-run`. Applying it disables the module and preserves starter files you may have edited.

## Installation and recovery

| Goal | Command and effect |
| --- | --- |
| Prepare a machine | `cairvio setup` prepares the runtime. In a project it uses the pin unless you specify a version. |
| Enable an existing Git repo | `cairvio init --dry-run` previews files. Select agents and verify test commands before applying. |
| Start an app | `cairvio new my-app --lang python` creates a scaffold and initializes it. TypeScript is also available. |
| Change a project pin | `cairvio update --to X.Y.Z --dry-run` previews a particular release. Substitute an exact version. |
| Investigate an interruption | `cairvio restore --status` identifies the latest backup. Inspect `cairvio restore --dry-run` before restoring. |
| Disconnect one project | `cairvio eject --dry-run` shows managed files that would be removed and edited files that would remain. |

See [installation and troubleshooting](CAIRVIO-GUIDE.md) for release archives, personal shortcuts, CI, sync repairs and recovery steps.
