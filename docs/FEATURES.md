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
| Track plans, decisions and scope changes | [Local plan history and decisions](#local-plan-history-and-decisions) |
| Finish work safely | [Before merging](#before-merging) |
| Change settings or agent permissions | [Settings and hooks](#settings-and-hooks) |
| Add UI, testing or deployment tools | [Optional modules](#optional-modules) |
| Bring my own skills and tools | [Plugins](#plugins) |
| Make models, levels, music or a game with free tools | [Free tools for games](#free-tools-for-games) |
| Use a part of one app in another | [Parts for every app](#parts-for-every-app) |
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

`cairvio arch --choices` prints the big choices of the project: what is hard to undo, what was chosen and why, and when to look at it again. They live in `docs/ARCHITECTURE.md`, and your agent reads them before it plans.

## Agent skills

A **skill** is a set of instructions your agent follows in chat. A **CLI command** runs in your terminal. For example, the `work` skill helps plan and carry out a board card. The command `cairvio work fix-search` just creates a branch and working folder.

Run `cairvio skill list` to see what's available in this repo. Ask “Read `cairvio skill show debug` and help me reproduce why clearing the search leaves a blank page.” With [personal shortcuts](CAIRVIO-GUIDE.md#agent-shortcuts), you may be able to type `/debug` or `$debug` directly.

These tables describe the intended tasks. Some skills rely on a board, a reviewer, or project scripts. If an instruction names a missing script, ask the agent to check `cairvio help` and your project's scripts before proceeding.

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
| `plugin` | Turn something of your own, a way of working or a tool, into a plugin. It is for this project until you switch it on in others. |
| `models` | Discuss model roles, providers, budgets and retry preferences. |
| `secops` | Interpret a security report and prioritize follow-up work. |
| `launch` | Plan where the app will run and what it needs before deployment. |
| `market` | Work through positioning, pricing and reaching users. |
| `retro` | Review recent work and choose a process improvement. |

For background reading, run `cairvio skill guides` and open a listed guide with `cairvio skill guide WORKFLOW`. Guides explain a topic. Skills direct an agent through a task.

## Find work on the board

The cards are on this computer or on GitHub; `cairvio board --where` says which. A project that names no repository starts with Cairvio's own board on this computer, which needs no account or network. To move from GitHub, run `cairvio board --copy-from github`, then `cairvio board --use cairvio`; `cairvio board --use github` goes back. `cairvio board --labels` lists label groups. For cards on GitHub, sign in with GitHub CLI and check `cairvio config get project.repo`.

`cairvio code` says where the code goes. `cairvio code --to <address>` gives a project an address on GitHub, GitLab, Bitbucket, Azure DevOps or a server of your own, and `--here` keeps it on this computer. Nothing is sent before a push. A new service is one file in `templates/services/`; without `cards` or `checks` in it, only git itself works there.

```sh
cairvio board --search "empty state"
```

Results include card numbers, titles, board positions when available and open or closed state. Searching leaves the board unchanged. To work without a board, describe a task directly and choose a short branch name.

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

Independent review (`cairvio review --run` or `cairvio build:loop`) also checks your changes against the approved decisions recorded in [local plan history](#local-plan-history-and-decisions).

## Local plan history and decisions

Cairvio keeps a private local record of your plans, product decisions, check evidence, and delivery outcomes in `<CAIRVIO_HOME>/projects/<project-id>/history.sqlite` (default `~/.cairvio`, keyed by a random checkout ID in `<git-common-dir>/cairvio-checkout-id`).

- **Private by default.** The SQLite database, private local amendments, and builder proposals are never added to tracked repository files or uploaded to GitHub. Explicit `cairvio board --plan-save` still posts to your GitHub card as before.
- **Offline and durable.** History reads work completely offline across languages, linked worktrees, and subprojects, and survive worktree cleanup.

### Inspect history, graphs and backups

| Command | What it does |
| --- | --- |
| `cairvio history --card 42` | Shows the original approved plan, pending local amendments, recorded decisions, advisory scope differences, check freshness, and delivery status for card #42 (add `--repo owner/name` if needed). |
| `cairvio history --session <id>` | Shows a deterministic report for one session, including per-card views in combined multi-card sessions. Add `--details` for expanded excerpts or `--json` for machine-readable output. |
| `cairvio history --graph [--card 42]` | Prints the product decision graph with Before/After supersession views, cross-session links, and flagged stale assumptions. Supports `--details` and `--json`. |
| `cairvio history --export <file>` | Writes a SHA-256 checksummed local backup bundle of your project history. |
| `cairvio history --restore <file>` | Restores a local backup bundle after verifying its checksum (pass `--force` to replace existing data). |

### Record and manage decisions locally

Explicit `## Decisions` bullets (`- Choice — reason`) in saved plans, amendments, and working specs are captured automatically. Pending agent proposals stay strictly separate from owner-approved decisions.

| Command | What it does |
| --- | --- |
| `cairvio board --decision 42 --propose "..."` | Records a local decision proposal without calling GitHub. Supports `--reason "..."`, `--location <file:line>`, `--supersedes <id>`, `--idea` (marks an optional suggestion instead of a material departure), and private JSON input via `--input-file <file>` or `--stdin`. |
| `cairvio board --decision 42 --approve <id>` / `--reject <id>` | Resolves a pending proposal locally. Session-local replacements stay isolated to their session without mutating sibling sessions. |
| `cairvio board --decision 42 --link <from-id> --assumes <to-id>` | Links decisions across sessions (`--assumes`, `--depends-on`, or `--related`, with optional `--reason "..."`). When a referenced decision is rejected or superseded, Cairvio flags affected assumptions (including transitive chains). |
| `cairvio board --plan-amend 42 --session <id> --text "..."` | Saves a private local amendment for an active session without posting to GitHub. |
| `cairvio board --plan-adopt 42 --session <id> --revision <rev-id>` | Explicitly adopts a newer approved GitHub board plan that arrived after the session started. |

### How decisions gate review, build loops, handover and PR merges

- **Independent review (`cairvio review --run` / `cairvio build:loop`).** Reviewable approved decisions are passed to the independent reviewer with stable references (`D1`, `D2`, …), while builder proposals and private local rules stay withheld so undisclosed product-rule changes are caught independently.
- **Build-loop holds.** If an automated builder returns a malformed decision report or a proposal fails to record, `cairvio build:loop` pauses with a hold ID. Inspect the unverified candidate, then resume explicitly with `cairvio build:loop --resume --ack-hold <holdId>`.
- **Handover and delivery.** At `cairvio session --handover`, direct finish, and PR completion, Cairvio prints a compact decision summary (one clean line when nothing changed; concrete owner questions with approve/reject commands when disputed) and keeps cards with unresolved material departures out of *Waiting for your check* until you resolve them.
- **Tracked PR merges.** Open PR merges on tracked sessions require the verified clean local session worktree, a passing independent review, and resolved decisions before merging.

### Retention and cleanup

History stays on your machine until you remove it. Delete `<CAIRVIO_HOME>/projects/<project-id>/history.sqlite` to clear local history for one project. Only delete `<git-common-dir>/cairvio-checkout-id` if you want to reset history identity for every Cairvio subproject in that Git checkout.

## Before merging

1. Try the change yourself in its task folder. Inspect `git status --short` and `git diff`, including new files. Review and commit the intended changes.
2. Run `cairvio ship --check` from the linked task folder. It checks that both working folders are clean, the task has new commits, and the task branch contains the current local `main`. It runs the shipping checks and checks the branches again.
3. A successful result means Git can move local `main` forward to the task commit. Follow your team's merge or pull request process. Tracked PR merges also verify the local session worktree, passing review, and resolved decisions. The check leaves both branches and the remote untouched.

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

## Plugins

A plugin is a folder with your own skills and tools. Ask your agent for one (“make a plugin that checks my recipes”), or add a folder you have. Cairvio uses the open [Agent Plugins](https://agent-plugins.org) format, so a plugin made for Codex, Cursor or Copilot fits when it follows that.

| In the folder | What it is |
| --- | --- |
| `plugin.json` | Its name, version and one sentence on what it is for. |
| `skills/<name>/SKILL.md` | Instructions for the agent, with scripts and notes beside them. |
| `mcp.json` | Tools: a program on this computer, or a service on the internet. |
| `com.cairvio/parts/` | Reusable parts of an app. They never run by themselves. |

```sh
cairvio plugin new recipes          # an empty one to fill in
cairvio plugin add ./recipes        # Cairvio keeps its own copy; nothing is started
cairvio plugin look recipes         # what is in it and what it can reach
cairvio plugin on recipes           # after your yes, in this project (--everywhere: in all, --only-here: no longer in all)
cairvio plugin off recipes
```

- **You say yes to what you saw.** Your yes is for the exact content. When something in the plugin changes, it is off until you say yes again.
- **Only you switch one on**: in the app under Settings, Plugins, or in your own terminal. An agent can make and add one, and then asks you.
- **A plugin cannot loosen your protections.** The stop points and the gate never read plugins, and hooks or settings inside one are not used. A tool that runs a program is still a program on your computer: it can do what you can, so switch on only what you trust.
- **Keys.** A tool on this computer starts without your keys, and an address or header can't ask for one. What stands in `mcp.json` is plain text, so don't put a key there.
- An agent finds the skills with `cairvio skill list`, as `recipes:check`. The app gives the tools to its agents by itself, and names the skills to all but Antigravity, which finds them with that command. Tools with the older `sse` connection reach only an agent that still takes them. For an agent in a terminal, `cairvio plugin tools --json` prints how to start each one.

### Free tools for games

These come with Cairvio as plugins, ready to add: in the app under Settings, Plugins, or with `cairvio plugin free`. Like any plugin, one is off until your yes, and nothing is fetched or installed before that. Cairvio looks whether the programs it needs are on your computer and says where to get them. On Windows it can install Godot for you, after your press on Install Godot; the other programs you get yourself.

| Tool | For | Through | Tried |
| --- | --- | --- | --- |
| `blender` | 3D models and animation | [MCP for Blender](https://github.com/ahujasid/mcp-for-blender) | Yes, on Linux |
| `godot` | A game engine for 2D and 3D | [Godot MCP Runtime](https://github.com/Erodenn/godot-mcp-runtime), and Cairvio's own script to look and play | Yes, on Linux |
| `unity` | A game engine for 2D and 3D | [MCP for Unity](https://github.com/CoplayDev/unity-mcp) | Only that its server starts |
| `unreal` | A game engine for large 3D games | [The server in Unreal Engine](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor) | No |
| `scans` | 3D models, surfaces and skies, scanned from real ones | [Poly Haven](https://polyhaven.com), free to use, also in what you sell (CC0) | Yes |
| `levels` | Maps for 2D games, for the free editor [Tiled](https://www.mapeditor.org) | Cairvio's own script | Yes, compared with Tiled |
| `music` | Music and sounds, as WAV files | Cairvio's own script | Yes, but nobody has judged the sound |

- **Blender** runs code of the agent. Its safe mode is on and stops most risky code, but not all: a script can still get around it. While Blender is open, other programs on your computer can reach its add-on too. What it sends about its use is switched off. Its add-on still asks GitHub for a newer version each time Blender opens, and installs one only when you press it. [Blender's own server](https://projects.blender.org/lab/blender_mcp) works too, but has no such safe mode, so Cairvio doesn't offer it.
- **Godot** can be played by your agent: it jumps to a spot, presses keys and looks at pictures of the game while it builds, and plays many whole games in seconds without a picture to see how hard it is. It also finds the slowest moments of the game and the parts that cost the most to draw. What you saved in the game stays out of it. On Windows and Mac a window of the game opens far outside your screen for the pictures.
- **Open in Godot** stands above a session whose project has a Godot game. It opens the real Godot editor on that session's files, with a bar of Cairvio on top: draw a circle in your level, say what should change, and it happens there as one step you can take back. It stands in the chat too, and "Back to Cairvio" brings you there. You save in Godot yourself, or with "Save them" in Cairvio. The bar talks to Godot through a small add-on that Cairvio puts in the game while Godot is open, out of sight of git, and takes away when it closes. When something in the game runs by itself as soon as Godot opens it, Cairvio asks first. The bar moves, copies, adds and removes parts and sets their values itself, in a few seconds. What has to be made, like a picture, a sound or a script, goes to the agent in the chat by itself while you stay in Godot: the bar shows what it does, and what comes of it goes in your open level as one step you can take back. The chat has the request, the work and the pictures, and those stand in the collection too. Tested on Linux and Windows with Godot 4.8, on one screen; it uses Claude.
- **A Windows version** of a Godot game is one file that starts with a double click, here or on another computer, without Godot. Ask your agent for it. The first time it fetches about 40 MB from Godot itself instead of the whole set of over 1 GB, and the web version now does the same with 20 MB. Windows warns when it is started, because the program has no paid signature.
- **Free scans** says how big each model is, how many triangles it has and how much there is to fetch. Where each came from is written in `SOURCES.md` beside it.
- **Versions stand still.** Blender, Godot and Unity's tools are started in the exact version you said yes to, with nothing they use newer than one fixed day. Unreal's tool is part of Unreal itself. A newer one comes with a newer Cairvio, and asks again.
- **Your models in a 3D scene.** A `.glb` in `~/.cairvio/models` can be used in the Studio by its name, like a ready-made model. Use only letters, digits, hyphens and underscores in the name, at most 30 MB, and export without compression. Your backup keeps one copy of each, also of one you deleted. A scene shows it standing still, without its animation.

## Parts for every app

A part is a piece of an app that works on its own, like a menu or a date picker. Keep it once, and use it in every app you make.

- **Keep one**: in the app under Collection, All my apps, say which part you want. An agent makes a loose copy, and you look at it before it goes on your shelf. Only your press puts it there.
- **Found in your projects**: under the same page, Cairvio lists what it thinks you could use again, with the project it is in. It looks quietly once a piece of work is on main, which uses a little of your Claude plan: you can switch that off there, and it waits while your plan is nearly used up. "Scan my projects" looks when you press it. What somebody else made and stands in a folder like vendor is never brought up, and before you use something from another project you see which licence it has. Everything stays in its project; only Save makes a loose copy, which you look at before it goes on your shelf. "Not needed" takes it off the list for good. A script that did the same job three times or more in one piece of work is still asked about there.
- **You already have this**: when an agent is about to build something the list shows in another project, it asks first whether to use that one. It then gets a copy to build from.
- **Scripts, pictures, models and sound** can stand on the shelf too: `"kind": "script"` or `"kind": "media"` in `part.json`.
- **Use one**: open it there and say where you want it. Agents also see the names of your parts when they start, and can take one by themselves.
- **The copy belongs to the app.** What an app changed in it is never overwritten. When a part gets a newer version, the Collection says which apps still have the older one.

```sh
cairvio parts                       # what is on the shelf
cairvio parts take date-picker      # copies it into this project, with the parts it needs
cairvio parts news                  # which parts here have a newer version
```

When the work needs a new character, 3D scene, video or music, a Claude agent starts it in the sprite editor, the Studio or the timeline. You see it in the talk, change it and pick one. When nothing here fits, it looks for a free tool and asks you to add it as a plugin.

The colours and sizes of all parts stand in one `look.css` beside them. Your shelf is on this computer, in `~/.cairvio/plugins/my-parts`; earlier versions stay in `~/.cairvio/parts-before`.

### Whole systems and ways of working

A system is larger than a part: how a game makes its world, how quests work, or how your 3D models are built, named and put together. It can be code, a way of working without code, or both, and it can bring models and textures along.

- **Keep one**: in the same place, choose "A whole system" and say what you want to keep. The agent splits what always stays the same from what differs per project, writes a guide, and tries the copy in an empty folder.
- **Add to it**: a system names the places where a project can add something, like a new kind of land. What you add stands in files of your own, outside the system. So the system stays whole, and a newer version still fits.
- **Another engine or tool**: the agent then builds the same setup there, with the guide as the example, instead of copying files that don't fit.
- **It stays known**: an agent that starts in a project with a system hears where its guide is. In other projects it only hears the name, and takes the system in when you ask.

In `part.json` a system has a `system` with its `guide` (an .md file), `madeFor`, and `slots` with a `title`, what one `adds`, and an `example`. At most 200 files, 10 MB each and 40 MB together.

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
