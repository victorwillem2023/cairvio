# Change the settings

[Start](README.md) · [Use the window](docs/WINDOW.md) · [What it can do](docs/FEATURES.md) · [Install and fix](docs/CAIRVIO-GUIDE.md)

**You can start with the settings as they are**, as long as your two check commands work and your agent is connected. In the window, most of this stands under Settings. This page does the same from the terminal.

Rather have help? Ask your agent: **"Run `cairvio skill show setup` and follow it with me. Explain what you find before you change anything."**

## 1. See what your project uses

Run these in the folder with `cairvio.json`:

```sh
cairvio status
cairvio doctor
cairvio config show --scope project
```

`status` shows the version, the phase and the folder you are in. `doctor` says whether everything is in place, but it doesn't run your tests. The last one shows the settings of the project. An empty list of modules is fine.

## 2. Check the two commands

Cairvio needs to know how your project runs its tests, and how it checks its types.

```sh
cairvio config get project.commands.test
cairvio config get project.commands.typecheck
```

Run both yourself once, with the project's packages installed. If one is missing or fails, the right one usually stands in the README or the package scripts of your project.

| Project | Tests | Second check |
| --- | --- | --- |
| TypeScript with npm | `npm test` | `npm run typecheck` |
| Python with uv and mypy | `uv run pytest` | `uv run mypy src` |
| Go | `go test ./...` | `go vet ./...` |
| Rust | `cargo test` | `cargo check` |

Change one like this. It is saved at once, and `git diff` shows it:

```sh
cairvio config set project.commands.test "pnpm test"
cairvio doctor
```

A JavaScript project without types needs no second check: `cairvio init` leaves it out.

## 3. Know where a setting lives

![Cairvio reads personal, shared project and owner settings from three separate files.](docs/assets/cairvio-settings.svg)

| Kind | File | What is in it |
| --- | --- | --- |
| `project` | `cairvio.json` | What everyone on the project shares: the version, agents, commands and modules |
| `user` | `~/.cairvio/config.json` | What is only yours, in all projects: your editor, models, budgets and ports |
| `owner` | `.cairvio/levels.json` | How strict the checks are, the phase and how replies read. Only the owner changes these, never an agent. |

`cairvio config explain owner.replies` says where a value comes from. `cairvio config edit --scope project` opens the file. Never put a password or key in a file that goes into git.

## 4. Change what you want

### How strict the checks are

The phase says how much depends on your app: `prototype` when it is only for you, `pilot` for a few people, and `production` when people rely on it. **A project starts in `production`, the strictest one**, unless you choose otherwise.

```sh
cairvio phase
cairvio levels
cairvio config set owner.phase prototype
```

`cairvio levels` shows each check. `fail` stops the work, `advise` only tells you, and `off` skips it. A few safety stops, such as the one for keys in your code, have no switch. `cairvio levels --needs review medium` says whether a medium change needs a review.

### How replies read

`cairvio config set owner.replies plain` gives everyday words. `technical` names the code, and `detailed` explains more.

### Which agents you use

Put them in `agents` in `cairvio.json`, for example `["claude", "codex"]`. The names are `claude`, `codex`, `opencode`, `antigravity` and `pi`. Then:

```sh
cairvio sync --dry-run   # shows which files change
cairvio sync
cairvio doctor
```

[Shortcuts for the chat](docs/CAIRVIO-GUIDE.md#use-it-in-the-chat-of-your-agent) are separate.

### Which model does what

You can leave this alone: then your agent chooses. In the window it is one list, under Settings, Agents. In the terminal, `cairvio models` shows it, and asking your agent for the `models` skill helps you choose.

### Your own preferences

`cairvio config set user.editor "code --wait"` makes `cairvio config edit` open your settings in VS Code. If `VISUAL` or `EDITOR` is set on your computer, that one goes first. `cairvio config show --scope user` shows the rest.

### Extra tools

`cairvio module list` shows [modules](docs/FEATURES.md#modules), and `cairvio plugin list` your [plugins](docs/FEATURES.md#plugins).

## 5. Commit and start

Commit the settings you want to share, because each task starts from what is committed. Then [make your first change](docs/CAIRVIO-GUIDE.md#your-first-change).
