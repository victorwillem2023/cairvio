# Configure Cairvio in an existing repo

[Start here](README.md) · [Feature guide](docs/FEATURES.md) · [Install or repair Cairvio](docs/CAIRVIO-GUIDE.md)

**You can keep the defaults** if Cairvio finds the right project, your test and typecheck commands work, and the agent you use is connected. You can skip model routing, optional modules and GitHub setup for a first task.

For a guided tour, ask your agent **“Run `cairvio skill show setup` and follow it with me. Explain what you find before changing anything.”** For an older release, use the [standalone prompt](README.md#already-have-cairvio-in-your-repo).

## 1. See what this repo uses

Run these in the folder with `cairvio.json`.

```sh
cairvio status
cairvio doctor
cairvio config show --scope project
```

- **Status** shows the pinned version, project profile, phase, folder and branch. Check the folder before editing anything.
- **Doctor** checks the runtime, settings, required command names and managed integrations. It can pass even if a named npm script is missing.
- **Project settings** show the language, agents, modules and commands. An empty `agents` array means no project agent integrations are selected. An empty `modules` array is fine.

## 2. Check the two required commands

```sh
cairvio config get project.commands.test
cairvio config get project.commands.typecheck
```

Read the commands before running them. In a trusted project, run each in the project folder with its dependencies installed. If either is missing or fails, check your README, CI or package scripts for the right command. A JavaScript project with no types at all needs no second check: `cairvio init` leaves it out, and the gate says it is off.

| Project | Typical test command | Typical second check |
| --- | --- | --- |
| TypeScript with npm scripts | `npm test` | `npm run typecheck` |
| Python with uv and mypy | `uv run pytest` | `uv run mypy src` |
| Go | `go test ./...` | `go vet ./...` |
| Rust | `cargo test` | `cargo check` |

For example, if this repo uses pnpm and has both scripts, record the old values first, then run these commands.

```sh
cairvio config set project.commands.test "pnpm test"
cairvio config set project.commands.typecheck "pnpm run typecheck"
cairvio config explain project.commands.test
git diff -- cairvio.json
cairvio doctor
```

`config set` writes immediately. To undo, set the previous value again. If a key was absent, remove just that key with `cairvio config edit --scope project`. When the commands work, `cairvio gate --all` runs the full project checks. `cairvio gate --list` only previews affected tests.

## 3. Decide who a setting affects

![Cairvio reads personal, shared project and owner settings from three separate files.](docs/assets/cairvio-settings.svg)

| Scope | Where it lives | What belongs there |
| --- | --- | --- |
| `project` | `cairvio.json` | Shared version, language, profile, agents, commands and modules |
| `user` | `~/.cairvio/config.json` | Your editor, model profiles, budgets and ports across repos |
| `owner` | `.cairvio/levels.json` | Project phase, check severity, review thresholds and reply detail. Only the owner changes these. |

Use `cairvio config explain owner.replies` to see whether a value comes from a file or a default. `CAIRVIO_HOME` changes the personal settings, runtime, and private local plan history (`~/.cairvio/projects/<project-id>/history.sqlite`) location. Keep credentials out of tracked files.

### I want different replies or checks

```sh
cairvio levels --replies
cairvio phase
cairvio levels
cairvio levels --needs review medium
```

The last command asks whether a medium change needs review. A check marked `fail` blocks completion, `advise` reports a warning and `off` skips that check. Safety stops have no adjustable level.

As the owner, run `cairvio config set owner.replies technical` in your own terminal. Choose `plain` for everyday language, `technical` for implementation details or `detailed` for a fuller explanation. Verify with `cairvio levels --replies`. The setting belongs to this project and can affect teammates when shared.

The phase (`prototype`, `pilot` or `production`) can change several checks together. Review `cairvio levels` before and after a phase change. The project profile (`solo`, `product`, `team` or `minimal`) is a separate setting. A solo project can be in production.

### I want to connect another agent

Open `cairvio.json` or run `cairvio config edit --scope project`. Keep the existing agents you use. For example, to use both Codex and Claude Code, set the `agents` field to `["codex", "claude"]`. Other supported names are `opencode` and `antigravity`.

```sh
cairvio sync --dry-run
```

Review the proposed hook and instruction files. If they look right, run `cairvio sync`, then `cairvio sync --check` and `cairvio doctor`. Review `git status --short` for new files as well as `git diff` for edits. [Chat shortcuts](docs/CAIRVIO-GUIDE.md#agent-shortcuts) are installed separately.

### I want to change my personal preferences

Run `cairvio config show --scope user` locally. For example, if you use VS Code and have `code` on your PATH, `cairvio config set user.editor "code --wait"` sets the editor for `config edit`. The environment variables `VISUAL` and `EDITOR` take precedence.

`cairvio models` lists your configured models. `cairvio models --json` shows routing details. You can leave these empty when using your agent's own model selection.

### I want optional tools

Run `cairvio module list` to see available modules. To try the UI module, preview `cairvio module add ui --dry-run` and then run `cairvio module add ui`. Add `--scaffold` only if you want starter files too. `cairvio module remove ui` disables the module and leaves scaffolded files in place.

## 4. Start working

Review and commit the settings you want to share before starting a session. Leave personal settings on your machine. [Try a small change](README.md#try-one-small-change), explore [local plan history and decisions](docs/FEATURES.md#local-plan-history-and-decisions), or ask your agent to explain `cairvio gate --list` for work already in progress.
