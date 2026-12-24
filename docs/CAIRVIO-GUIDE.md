# Install and troubleshoot Cairvio

[First task](../README.md#try-one-small-change) · [Feature guide](FEATURES.md) · [Configure an existing repo](../GUIDE.md)

## Choose your starting point

| What you have | What to do |
| --- | --- |
| A repo with `cairvio.json` | Run `cairvio doctor` there. [Check your settings](../GUIDE.md). |
| A new computer | Install the CLI once, then open the repo. |
| A Git repo without Cairvio | [Preview initialization](#enable-a-repository). |
| No project yet | Run `cairvio new my-app --lang typescript --agents codex`. Use `python` for the Python starter, or `godot` for a game in Godot. |
| An older copied `workflow/` installation | Keep using that project's existing commands. This release has no automatic migration. |

## Install the CLI

Check `node -v` and `git --version`. Use Node.js **24 or newer**. If you use a Node version manager, select that version before installing and in the terminal where your agent runs. The GitHub CLI is optional for GitHub issue searches.

From a trusted Cairvio source checkout, run `npm run pack:cairvio`. This creates a release archive and a matching `.sha256` file in `dist-cairvio/`. If you already have both files, skip packing and substitute your archive path below.

```sh
npm install --global ./dist-cairvio/cairvio-6.5.0.tgz
cairvio --version
cairvio setup
```

`--version` prints the bundled version. `cairvio status` inside a project shows its pinned version. Each repo can use a different exact release.

### Offline or missing version

Keep the archive and its checksum together. For a project pinned to 6.5.0, run this from its folder with the actual archive path.

```sh
cairvio setup --version 6.5.0 --from /path/to/cairvio-6.5.0.tgz
cairvio doctor
```

`--from` also accepts a directory containing `cairvio-X.Y.Z.tgz`. Set `CAIRVIO_DIST` to that directory for repeated use. Additional runtimes live under `~/.cairvio/versions/` by default. Preparing a runtime leaves project pins unchanged.

## Enable a repository

From the Git root, `cairvio init` asks what you use today and suggests an answer to each question. `cairvio init --found` shows the same without changing anything, and `cairvio init --yes` takes every suggestion.

You can also give the answers yourself, and then nothing is asked. `--cards cairvio` keeps the cards on this computer and `--cards github` as issues of your GitHub repository. `--checks github` also runs the checks after each push. The example enables Codex and Claude Code. Without a terminal and without answers, only the basic files are added.

```sh
cairvio init --agents codex,claude --dry-run
cairvio init --agents codex,claude
cairvio doctor
```

The preview lists project settings, the managed part of `.gitignore`, `.cairvio/glue.json` and any requested integrations. You can specify `--lang typescript`, `python`, `go` or `rust` if detection needs help. Provide custom commands with `--test "pnpm test" --typecheck "pnpm run typecheck"` on both init calls if appropriate.

For CI, preview `cairvio sync --ci --dry-run` and review the workflow, including where the runner gets Cairvio. Apply with `cairvio sync --ci` only after reviewing. [Verify your commands and agent settings](../GUIDE.md) before committing.

## Agent shortcuts

Project integrations and personal chat commands are separate. To make skill shortcuts available across repositories, preview and then install for your agent.

```sh
cairvio skill install --user --agents codex --dry-run
cairvio skill install --user --agents codex
```

Use `claude`, `codex`, `opencode`, `antigravity` or `pi`, separated by commas for more than one. Existing unrelated skills are preserved. Start a fresh agent session in the project.

- For a walkthrough, ask **“Run `cairvio skill show setup` and follow it with me.”**
- For available skills, run `cairvio skill list`. To read one, run `cairvio skill show review`.
- For reference material, run `cairvio skill guides` and then `cairvio skill guide NAME` using a listed name.

`skill show` prints instructions. The agent leads the conversation. Shortcuts load the skill from the project's pinned runtime, so refreshing shortcuts alone cannot update an old walkthrough. Use the [standalone prompt](../README.md#already-have-cairvio-in-your-repo) in the meantime.

## Keep agent files out of your projects

By default `init` writes hooks for each agent into the project. You can keep them once on your computer instead, so a project needs no `.codex`, `.opencode` or hooks in `.claude`.

```sh
cairvio computer --agents claude,codex,antigravity --dry-run
cairvio computer --agents claude,codex,antigravity
cairvio init --agents claude --agent-files computer
```

The second command adds the stop points and skill shortcuts to each agent's own folder and leaves your other settings there alone. Outside a Cairvio project the stop points let everything through. Codex asks you to trust its hooks once: open `/hooks` in Codex.

- **An existing project:** set `"agentFiles": "computer"` in `cairvio.json` and run `cairvio sync`. It takes Cairvio's hooks out of the project, and refuses while this computer has none.
- **Everyone who works on the project** needs to run `cairvio computer` too. `cairvio sync --check` fails on a computer without the stop points and skips that part in CI.
- **Check or undo:** `cairvio computer --check` and `cairvio computer --remove`. Removing takes the stop points away for every project, so only you can run it, in your own terminal. The program for Windows leaves them off until you put them back.

Two more things can leave your project's other folders:

- **Your own steps for the skills** (`.claude/project/spec.md` and so on) can stand in `.cairvio/project/` instead. Move the folder; the skills then read it there.
- **The file map** needs no file: `"map": { "out": false }` in `cairvio.json`, and `cairvio map --find <words>` makes it when you ask.

## Troubleshooting

| Symptom | Next step |
| --- | --- |
| `cairvio` is unknown | Check `node -v` and `npm prefix -g` in the agent's terminal. Select the same Node installation you used for setup and restart the terminal. |
| No `cairvio.json` found | Check `git rev-parse --show-toplevel`. From another folder, use `cairvio --project /path/to/app status`. |
| Runtime missing | [Install the exact pin](#offline-or-missing-version) using its release archive. |
| Missing `commands.test` or `commands.typecheck` | [Set the project commands](../GUIDE.md#2-check-the-two-required-commands) and run them yourself. |
| Modified managed files or stale hooks | Inspect `git diff` and `cairvio sync --dry-run`. Preserve your edits outside managed sections before applying `cairvio sync`. Verify with `cairvio sync --check`. |
| Owner setting refused | Ask the owner to run the command in their own terminal. |
| `work` refuses to start | Return to the main working folder on `main`. Check for uncommitted settings and agent files. Run `cairvio session --list` to locate existing sessions. |
| `gate --list` prints “no tests reached” | No affected tests were selected. Run `cairvio gate --all` for a full check. |
| Review, handover or PR merge blocked by decisions or a newer plan | Run `cairvio history --card N` (or `--session ID`) to see what needs a decision. Approve or reject proposals with `cairvio board --decision`, adopt a newer board plan with `cairvio board --plan-adopt`, or acknowledge a build-loop hold with `cairvio build:loop --resume --ack-hold <holdId>`. |

## Updates and recovery

- **Update one project.** Start with a clean working tree. Preview `cairvio update --to X.Y.Z --from /path/to/releases --dry-run` with an actual release number. Review the pin and integration changes. Remove `--dry-run` to apply, then run `cairvio doctor` and `cairvio gate --all`.
- **Recover an interrupted operation.** Check `cairvio restore --status` and `cairvio restore --dry-run`. Verify the backup matches the operation you want to undo and protect newer work before running `cairvio restore`.
- **Remove Cairvio from one project.** Preview `cairvio eject --dry-run`. Check which edited files will remain. Run `cairvio eject` when ready, then inspect `git status --short`. This leaves the machine-wide CLI installed.
- **Back up, restore or clear local plan history.** Local plan history lives privately under `<CAIRVIO_HOME>/projects/<project-id>/history.sqlite` (`~/.cairvio` by default, never in tracked repo files). Use `cairvio history --export <file>` and `cairvio history --restore <file> [--force]` for checksummed local backups. Delete `history.sqlite` to remove local history for one project; only delete `<git-common-dir>/cairvio-checkout-id` when resetting all Cairvio subprojects in that checkout.
