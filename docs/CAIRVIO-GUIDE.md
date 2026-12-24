# Install and fix Cairvio

[Start](../README.md) · [Use the window](WINDOW.md) · [What it can do](FEATURES.md) · [Settings](../GUIDE.md)

This guide is about the `cairvio` command: putting it on your computer, adding it to a project, your first change, updating, and what to do when something goes wrong. For the window, start with [Use the window](WINDOW.md).

| What you have | Go to |
| --- | --- |
| A new computer | [Install the command](#install-the-command) |
| A Git project without Cairvio | [Add it to a project](#add-it-to-a-project) |
| A project with `cairvio.json` in it | Run `cairvio doctor` there, then [check your settings](../GUIDE.md) |
| No project yet | `cairvio new my-app --lang typescript --agents claude`, or `python`, or `godot` for a game |
| A project with an old copied `workflow/` folder | Keep using its own commands. There is no automatic move to this version. |

## Install the command

You need Git and Node.js **24 or newer**. Check with `git --version` and `node -v`. Then run this in the folder of the Cairvio repository:

```sh
npm run pack:cairvio
npm install --global ./dist-cairvio/cairvio-6.7.0.tgz
cairvio setup
```

The first line makes the package and a `.sha256` file beside it, to check that it arrived whole. `cairvio --version` says which version you have.

### Install a missing version

Each project names the exact version it uses, so two projects can use different ones. If that version isn't on your computer, get its package and run this in the project:

```sh
cairvio setup --version 6.7.0 --from /path/to/cairvio-6.7.0.tgz
cairvio doctor
```

`--from` also takes a folder with packages in it. With `CAIRVIO_DIST` set to that folder you can leave `--from` out. This changes nothing in the project, and it works without internet.

## Add it to a project

Run these in the main folder of your Git project:

```sh
cairvio init --found   # shows what it finds and changes nothing
cairvio init           # asks a few questions, each with a suggestion
cairvio doctor
```

It asks which agents you use. If the project is on GitHub, it also asks where your cards live and where the checks run. `cairvio init --yes` takes every suggestion. Commit what it added when you are happy with it.

You can also give the answers yourself. Add `--dry-run` to see the files first:

```sh
cairvio init --agents claude,codex --cards cairvio --checks here --dry-run
```

- `--cards cairvio` keeps the cards on this computer, `--cards github` uses the issues of your GitHub repository. That needs [GitHub's own command](https://cli.github.com), signed in with `gh auth login`.
- `--checks github` also runs the checks on GitHub after each push. Both GitHub choices work only in a project that is on GitHub.
- `--lang`, `--test "pnpm test"` and `--typecheck "pnpm run typecheck"` help when it doesn't find these by itself.

Next, [make sure the two check commands work](../GUIDE.md#2-check-the-two-commands).

## Your first change

![Choose a change, open a task folder, build and check, try it yourself, then check before merging.](assets/cairvio-task.svg)

1. Go to the main folder of your project, on `main`, with everything committed.
2. Run `cairvio work fix-empty-state`. It makes a folder beside your project and prints where it is.
3. Open **that** folder in your agent and install the project's packages there if it needs them. Then ask, for example:

   > Find where we show an empty list. Suggest clearer words, show me the smallest change and tell me how to try it. Wait for me before you commit.

4. Try the result yourself. `cairvio gate --all` runs every check.
5. Say yes when it is right, and let the agent commit.
6. Run `cairvio ship --check` in that folder. It says whether the change fits on `main`, and changes nothing. When to merge and push stays your choice.

`cairvio session --list` finds your folders back.

## Use it in the chat of your agent

Agents know the skills of Cairvio by command. Shortcuts such as `/work` and `/debug` are separate, and you install them once for all your projects:

```sh
cairvio skill install --user --agents claude --dry-run
cairvio skill install --user --agents claude
```

Use `claude`, `codex`, `opencode`, `antigravity` or `pi`, with commas for more than one. Skills of your own stay as they are. Start a new talk with your agent afterwards.

For a tour of your project, ask your agent: **"Run `cairvio skill show setup` and follow it with me."**

## Keep agent files out of your projects

By default each project holds a few files that tell your agents about the stop points. You can keep those on your computer instead, once for every project:

```sh
cairvio computer --agents claude,codex --dry-run
cairvio computer --agents claude,codex
cairvio init --agents claude --agent-files computer
```

- **A project that has Cairvio already:** set `"agentFiles": "computer"` in `cairvio.json` and run `cairvio sync`.
- **Codex** asks you to trust the stop points once. Open `/hooks` in Codex for that.
- **Everyone who works on the project** has to run `cairvio computer` too.
- **Check or undo it** with `cairvio computer --check` and `cairvio computer --remove`. Removing takes the stop points away for every project, so only you can do it, in your own terminal.

Outside projects with Cairvio the stop points let everything through.

## When something goes wrong

Start with `cairvio doctor`. It often names the fix.

| What you see | What to do |
| --- | --- |
| `cairvio` is not a known command | Check `node -v` and `npm prefix -g`, and open a new terminal. With more than one Node.js, use the one you installed Cairvio with. |
| No `cairvio.json` found | You are in another folder. Go to your project, or use `cairvio --project /path/to/app status`. |
| The version of this project is missing | [Install that version](#install-a-missing-version). |
| No test or typecheck command | [Set the two commands](../GUIDE.md#2-check-the-two-commands). |
| Files of Cairvio were changed | Look at `git diff` and `cairvio sync --dry-run`. Then `cairvio sync` puts its own parts right. |
| A setting is refused | It is one that only the owner changes. Run the command yourself, in your own terminal. |
| `cairvio work` doesn't start | Go to the main folder, on `main`, and commit or put away what is still open there. |
| `gate --list` finds no tests | The change reaches no tests. `cairvio gate --all` runs them all. |
| A review or merge waits for a decision | `cairvio history --card N` shows which one. [Decisions](FEATURES.md#plans-and-decisions) says how to answer it. |

Still stuck? [Open an issue](https://github.com/victorwillem2023/cairvio/issues) with what `cairvio doctor` says. Take out names and folders you don't want to share.

## Update, go back or remove

- **Update a project.** Commit your work first. `cairvio update --to X.Y.Z --from /path/to/packages --dry-run` shows what changes, and without `--dry-run` it does it. Then run `cairvio doctor` and `cairvio gate --all`. The [changelog](../CHANGELOG.md) says what may stop you after an update.
- **Go back.** `cairvio restore --status` shows the last backup, `cairvio restore --dry-run` what it would put back, and `cairvio restore` does it.
- **Remove it from a project.** `cairvio eject --dry-run` shows what goes and what stays, and `cairvio eject` does it. The command stays on your computer; `npm uninstall --global cairvio` takes that away.
