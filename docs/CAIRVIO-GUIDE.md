<h1><img src="assets/head-install.webp" alt="Install and fix"></h1>

[Start](../README.md) · [Apps](APPS.md) · [Games](GAMES.md) · [Content](CONTENT.md) · [The window](WINDOW.md) · [Commands and skills](FEATURES.md) · [Extras](EXTRAS.md) · [Settings](../GUIDE.md) · **Install and fix**

<table>
<tr>
<td width="25%" valign="top"><img src="assets/icons/terminal.svg" width="36" alt=""><br><a href="#install-the-command"><b>Install</b></a><br>Put the command on your computer</td>
<td width="25%" valign="top"><img src="assets/icons/folder.svg" width="36" alt=""><br><a href="#add-it-to-a-project"><b>Add to a project</b></a><br>Two commands</td>
<td width="25%" valign="top"><img src="assets/icons/start.svg" width="36" alt=""><br><a href="#your-first-change"><b>First change</b></a><br>From idea to commit</td>
<td width="25%" valign="top"><img src="assets/icons/alert.svg" width="36" alt=""><br><a href="#when-something-goes-wrong"><b>Fix a problem</b></a><br>What you see, and what to do</td>
</tr>
</table>

## Install the command

You need Git and Node.js **24 or newer**. Download `cairvio-6.11.0.tgz` from [GitHub Releases](https://github.com/victorwillem2023/cairvio/releases) and run:

```sh
npm install --global ./cairvio-6.11.0.tgz
cairvio setup
```

Or build the package from source in the folder of the Cairvio repository:

```sh
npm run pack:cairvio
npm install --global ./dist-cairvio/cairvio-6.11.0.tgz
cairvio setup
```

### Install a missing version

Each project names the version it uses. If you don't have that one, download its package from [GitHub Releases](https://github.com/victorwillem2023/cairvio/releases) and run:

```sh
cairvio setup --version 6.11.0 --from /path/to/cairvio-6.11.0.tgz
```

## Add it to a project

Run this in the main folder of your Git project:

```sh
cairvio init --found   # shows what it finds, changes nothing
cairvio init           # asks a few questions, each with a suggestion
cairvio doctor         # says whether everything is in place
```

![What cairvio init and cairvio doctor answer in a small project.](assets/term-init.webp)

Then [check the two commands](../GUIDE.md#2-check-the-two-commands), and commit what it added.

No project yet? Run `cairvio new my-app --lang typescript --agents claude`. `--lang` also takes `python` and `godot`.

<details>
<summary>Answer the questions in one line</summary>

```sh
cairvio init --agents claude,codex --cards cairvio --checks here --dry-run
```

| Option | What it does |
| --- | --- |
| `--yes` | Takes every suggestion |
| `--dry-run` | Shows the files and changes nothing |
| `--cards cairvio` or `github` | Keeps cards on this computer, or as GitHub issues |
| `--checks here` or `github` | Runs checks here only, or also on GitHub after each push |
| `--test "pnpm test"` | Sets the test command. `--typecheck` sets the second check |

The `github` choices need a project that is on GitHub. Cards there also need [GitHub's own command](https://cli.github.com), signed in with `gh auth login`.

</details>

## Your first change

![A terminal: cairvio work makes a folder, cairvio gate checks the change, a commit keeps it, and cairvio ship says it fits on main.](assets/term-first-change.webp)

1. Go to your project, on `main`, with everything committed.
2. Run `cairvio work fix-empty-state`. It makes a task folder and says where.
3. Open **that** folder in your agent. Install the project's packages there if needed.
4. Ask, for example:

   > Find where we show an empty list. Suggest clearer words and show me the smallest change. Wait for me before you commit.

5. Try the result. `cairvio gate --all` runs every check.
6. Say yes, and let the agent commit.
7. Run `cairvio ship --check`. It says whether the change fits on `main`.

You decide when to merge and push.

## Use it in the chat of your agent

This adds shortcuts such as `/work` and `/debug`, for all your projects:

```sh
cairvio skill install --user --agents claude
```

Use `claude`, `codex`, `opencode`, `antigravity` or `pi`. Then start a new talk with your agent.

## Keep agent files out of your projects

Cairvio puts a few files for your agents in each project. You can keep them on your computer instead:

```sh
cairvio computer --agents claude,codex --dry-run
cairvio computer --agents claude,codex
```

- **New project:** run `cairvio init --agent-files computer`.
- **Project with Cairvio:** set `"agentFiles": "computer"` in `cairvio.json`, then run `cairvio sync`.
- **Codex:** open `/hooks` in Codex once, and trust the stop points.
- **Working together:** everyone on the project has to run `cairvio computer`.

> [!WARNING]
> `cairvio computer --remove` undoes this. It removes the stop points for every project, so only you can run it.

## When something goes wrong

Run `cairvio doctor` first. It often names the fix.

| What you see | What to do |
| --- | --- |
| `cairvio` is not a known command | Open a new terminal. Still there? Check `node -v`, and use the Node.js you installed Cairvio with |
| No `cairvio.json` found | Go to your project's folder |
| The version of this project is missing | [Install that version](#install-a-missing-version) |
| No test or typecheck command | [Set the two commands](../GUIDE.md#2-check-the-two-commands) |
| Files of Cairvio were changed | Look at `cairvio sync --dry-run`, then run `cairvio sync` |
| A setting is refused | Only the owner can change it. Run the command yourself, not through an agent |
| `cairvio work` doesn't start | Go to `main` in the main folder, and commit your changes |
| `gate --list` finds no tests | Run `cairvio gate --all` |
| A merge waits for a decision | `cairvio history --card N` shows which. Then [answer it](FEATURES.md#plans-and-decisions) |

Still stuck? [Open an issue](https://github.com/victorwillem2023/cairvio/issues) with what `cairvio doctor` says. Take out private names and folders first.

## Update, go back or remove

> [!IMPORTANT]
> Commit your work first. Add `--dry-run` to a `cairvio` command to see what it would do.

| You want to | Run |
| --- | --- |
| Update a project | `cairvio update --to X.Y.Z --from /path/to/packages` |
| Undo the last thing Cairvio changed | `cairvio restore`. First see what that is with `cairvio restore --status` |
| Remove Cairvio from a project | `cairvio eject` |
| Remove the command | `npm uninstall --global cairvio` |

After an update, run `cairvio doctor` and `cairvio gate --all`. The [changelog](../CHANGELOG.md) says what changed.
