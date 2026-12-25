<h1><img src="docs/assets/head-settings.webp" alt="Settings"></h1>

[Start](README.md) · [Apps](docs/APPS.md) · [Games](docs/GAMES.md) · [Content](docs/CONTENT.md) · [The window](docs/WINDOW.md) · [Commands and skills](docs/FEATURES.md) · [Extras](docs/EXTRAS.md) · **Settings** · [Install and fix](docs/CAIRVIO-GUIDE.md)

**You can start with the settings as they are.** In the window, most of them are under Settings:

![Settings, General: how many people rely on it, how it talks to you, and whether it asks before each step.](docs/assets/app-general.webp)

The rest of this page also shows how to do it in the terminal.

Want help? Ask your agent: "Run `cairvio skill show setup` and follow it with me."

## 1. See what you have

Run this in the folder with `cairvio.json`:

```sh
cairvio status                        # where the project and this work stand now
cairvio doctor                        # is everything in place?
cairvio config show --scope project   # the project's settings
```

## 2. Check the two commands

Cairvio must know how to run your tests and your second check. See what it uses now:

```sh
cairvio config get project.commands.test
cairvio config get project.commands.typecheck
```

Run both yourself once. If one is wrong, change it:

```sh
cairvio config set project.commands.test "pnpm test"
```

| Project | Tests | Second check |
| --- | --- | --- |
| TypeScript | `npm test` | `npm run typecheck` |
| Python | `uv run pytest` | `uv run mypy src` |
| Go | `go test ./...` | `go vet ./...` |
| Rust | `cargo test` | `cargo check` |

"Config key not found" means that no command is set. That is fine for the second check of JavaScript without types.

## 3. Change what you want

### How strict the checks are

![Settings, Checks: each check stops you, warns you or is off.](docs/assets/app-checks.webp)

```sh
cairvio config set owner.phase prototype
```

| Phase | Choose it when |
| --- | --- |
| `prototype` | The app is only for you |
| `pilot` | A few people use it |
| `production` | People rely on it. **This is where you start** |

`cairvio levels` shows each check: `fail` stops the work, `advise` only tells you, `off` skips it. The safety checks under "Always on" can't be changed.

### How replies read

```sh
cairvio config set owner.replies plain
```

`plain` uses everyday words, `technical` names the code, and `detailed` explains more.

### Which agents you use

1. Put them in `agents` in `cairvio.json`: `claude`, `codex`, `opencode`, `antigravity` or `pi`.
2. Run `cairvio sync --dry-run` to see what changes.
3. Run `cairvio sync`, then `cairvio doctor`.

### Which model does what

![Settings, Agents: a model for planning, design, building, review and small jobs.](docs/assets/app-agents.webp)

Leave this alone and your agent chooses. To change it, open Settings, Agents in the window, or ask your agent for the `models` skill. `cairvio models` shows the list.

### Your editor

```sh
cairvio config set user.editor "code --wait"
cairvio config edit --scope project
```

If `VISUAL` or `EDITOR` is set on your computer, Cairvio uses that one.

## 4. Commit

Commit the settings you share, because each task starts from what is committed. Then [make your first change](docs/CAIRVIO-GUIDE.md#your-first-change).

## Where settings are

![Cairvio reads personal, shared project and owner settings from three separate files.](docs/assets/cairvio-settings.svg)

| Kind | File | For |
| --- | --- | --- |
| `project` | `cairvio.json` | Everyone on the project |
| `user` | `~/.cairvio/config.json` | Only you, in all projects |
| `owner` | `.cairvio/levels.json` | The owner's rules. An agent can't change these |

`cairvio config explain owner.replies` says where a value comes from.

> [!CAUTION]
> Never put a password or key in a file that goes into git.
