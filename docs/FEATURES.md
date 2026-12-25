<h1><img src="assets/head-commands.webp" alt="Commands and skills"></h1>

[Start](../README.md) · [Apps](APPS.md) · [Games](GAMES.md) · [Content](CONTENT.md) · [The window](WINDOW.md) · **Commands and skills** · [Extras](EXTRAS.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

You type **commands** in a terminal. Your agent follows **skills** in the chat. The window does most of this for you.

<table>
<tr>
<td width="33%" valign="top"><img src="assets/icons/board.svg" width="36" alt=""><br><a href="#cards-and-the-board"><b>Cards</b></a><br>Find what to do next</td>
<td width="33%" valign="top"><img src="assets/icons/folder.svg" width="36" alt=""><br><a href="#task-folders"><b>Task folders</b></a><br>Work on two things at once</td>
<td width="33%" valign="top"><img src="assets/icons/run.svg" width="36" alt=""><br><a href="#checks-and-review"><b>Checks</b></a><br>Know whether a change is good</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/clock.svg" width="36" alt=""><br><a href="#plans-and-decisions"><b>Decisions</b></a><br>See what you agreed</td>
<td width="33%" valign="top"><img src="assets/icons/start.svg" width="36" alt=""><br><a href="#skills-for-your-agent"><b>Skills</b></a><br>Know what to ask your agent</td>
<td width="33%" valign="top"><img src="assets/icons/helper.svg" width="36" alt=""><br><a href="#agents"><b>Agents</b></a><br>See which ones work with it</td>
</tr>
</table>

`cairvio help` lists every command.

## Cards and the board

![Part of the answer of cairvio board --next: two cards that can start now, side by side, and one for later.](assets/term-board.webp)

| Command | What it does |
| --- | --- |
| `cairvio board --next` | Says what to do first, and why |
| `cairvio board --add "Show an empty list" --label feature` | Adds a card. It needs a label, such as `feature` or `bug` |
| `cairvio board --search "empty"` | Finds cards |
| `cairvio board --where` | Says where your cards are |
| `cairvio board --use github` | Uses GitHub issues as cards. Cards on this computer stay there and are not copied |
| `cairvio board --copy-from github`, then `cairvio board --use cairvio` | Moves your cards from GitHub to this computer |
| `cairvio code` | Says where your code goes. `--to <address>` changes it, `--here` keeps it on this computer |

Cards on GitHub need [GitHub's own command](https://cli.github.com), signed in with `gh auth login`.

## Task folders

| Command | What it does |
| --- | --- |
| `cairvio work fix-empty-state` | Makes a separate folder for one task |
| `cairvio session --list` | Shows your task folders |

> [!IMPORTANT]
> Start on `main`, with everything committed.

## Checks and review

| Command | What it does |
| --- | --- |
| `cairvio gate` | Checks your change and runs the tests it touches |
| `cairvio gate --all` | Runs every test |
| `cairvio gate --list` | Shows which tests would run |
| `cairvio gate --fresh` | Ignores earlier results |
| `cairvio gate --stops` | Shows what each check has stopped so far |
| `cairvio gate --said tests` | Shows all that a check said the last time it failed. The check itself names only what failed, with file and line |
| `cairvio review --run` | Lets a fresh agent look at the change. This uses your plan with that agent |
| `cairvio ship --check` | Says whether the change fits on `main`. Changes nothing |

A check failed? Solve the first one, then run it again. You can also [change how strict the checks are](../GUIDE.md#how-strict-the-checks-are).

## Plans and decisions

| Command | What it does |
| --- | --- |
| `cairvio history --card 42` | Shows the plan, decisions and checks of a card |
| `cairvio history --graph` | Shows all decisions, and what replaced what |
| `cairvio arch --choices` | Shows the big choices in your project |
| `cairvio board --decision 42 --approve <id>` | Says yes to a proposal. `--reject <id>` says no |
| `cairvio history --export <file>` | Saves a backup |
| `cairvio history --restore <file>` | Puts a backup back. `--force` replaces the record you have |

> [!IMPORTANT]
> An agent that wants something other than you agreed must ask first. The work can't be merged until you answer.

This record stays on your computer. Only a plan saved on a GitHub card goes online.

<details>
<summary>More commands for decisions</summary>

| Command | What it does |
| --- | --- |
| `cairvio board --decision 42 --propose "..."` | Proposes a decision. Add `--reason "..."`, `--location <file:line>` or `--supersedes <id>`. `--idea` makes it a suggestion that blocks nothing |
| `cairvio board --decision 42 --link <id> --assumes <id>` | Links two decisions. Also `--depends-on` and `--related` |
| `cairvio board --plan-amend 42 --session <id> --text "..."` | Changes a plan for one session |
| `cairvio board --plan-adopt 42 --session <id> --revision <id>` | Takes a newer plan from GitHub |
| `cairvio build:loop --resume --ack-hold <id>` | Goes on after a stop. Look at the change first |

The record is in `~/.cairvio/projects/<project-id>/history.sqlite`. `CAIRVIO_HOME` moves the whole folder.

</details>

## Skills for your agent

Ask your agent:

> Run `cairvio skill show debug` and follow it with me.

With [shortcuts](CAIRVIO-GUIDE.md#use-it-in-the-chat-of-your-agent) you type `/debug`.

### Decide what to make

<table>
<tr>
<td width="33%" valign="top"><img src="assets/icons/see.svg" width="36" alt=""><br><b><code>setup</code></b><br>Get a tour of Cairvio in your project</td>
<td width="33%" valign="top"><img src="assets/icons/up.svg" width="36" alt=""><br><b><code>next</code></b><br>Hear what to do now</td>
<td width="33%" valign="top"><img src="assets/icons/light.svg" width="36" alt=""><br><b><code>idea</code></b><br>Put an idea or bug on the board</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/board.svg" width="36" alt=""><br><b><code>tidy</code></b><br>Clean up a full board</td>
<td width="33%" valign="top"><img src="assets/icons/talk.svg" width="36" alt=""><br><b><code>advise</code></b><br>Look at a big question from several sides</td>
<td width="33%" valign="top"><img src="assets/icons/shape.svg" width="36" alt=""><br><b><code>shape</code></b><br>Test whether an idea is worth building</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/clock.svg" width="36" alt=""><br><b><code>estimate</code></b><br>Hear what it would really take</td>
<td width="33%" valign="top"><img src="assets/icons/fork.svg" width="36" alt=""><br><b><code>spike</code></b><br>Try something risky, then throw it away</td>
<td width="33%" valign="top"><img src="assets/icons/read.svg" width="36" alt=""><br><b><code>spec</code></b><br>Write a plan without building it</td>
</tr>
</table>

### Build and check

<table>
<tr>
<td width="33%" valign="top"><img src="assets/icons/start.svg" width="36" alt=""><br><b><code>work</code></b><br>Take a card from plan to push</td>
<td width="33%" valign="top"><img src="assets/icons/change.svg" width="36" alt=""><br><b><code>build</code></b><br>Build a plan you approved</td>
<td width="33%" valign="top"><img src="assets/icons/studio.svg" width="36" alt=""><br><b><code>ui</code></b><br>Design a screen. Needs the <code>ui</code> module</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/search.svg" width="36" alt=""><br><b><code>debug</code></b><br>Find out why something goes wrong</td>
<td width="33%" valign="top"><img src="assets/icons/run.svg" width="36" alt=""><br><b><code>check</code></b><br>Run the checks and explain what failed</td>
<td width="33%" valign="top"><img src="assets/icons/see.svg" width="36" alt=""><br><b><code>review</code></b><br>Look at finished work with fresh eyes</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/ok.svg" width="36" alt=""><br><b><code>ship</code></b><br>Do the last checks and merge</td>
<td width="33%" valign="top"><img src="assets/icons/data.svg" width="36" alt=""><br><b><code>anatomy</code></b><br>See how one part works</td>
<td width="33%" valign="top"><img src="assets/icons/docs.svg" width="36" alt=""><br><b><code>docs</code></b><br>Update your project's pages</td>
</tr>
</table>

### Keep it healthy

<table>
<tr>
<td width="33%" valign="top"><img src="assets/icons/shape.svg" width="36" alt=""><br><b><code>arch</code></b><br>Choose how your app is put together</td>
<td width="33%" valign="top"><img src="assets/icons/pen.svg" width="36" alt=""><br><b><code>lesson</code></b><br>Make it remember a correction</td>
<td width="33%" valign="top"><img src="assets/icons/plus.svg" width="36" alt=""><br><b><code>plugin</code></b><br>Turn your way of working into a plugin</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/settings.svg" width="36" alt=""><br><b><code>models</code></b><br>Choose which model does what</td>
<td width="33%" valign="top"><img src="assets/icons/lock.svg" width="36" alt=""><br><b><code>secops</code></b><br>Go through a security report</td>
<td width="33%" valign="top"><img src="assets/icons/web.svg" width="36" alt=""><br><b><code>launch</code></b><br>Decide where your app runs</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/grow.svg" width="36" alt=""><br><b><code>market</code></b><br>Find users and set a price</td>
<td width="33%" valign="top"><img src="assets/icons/undo.svg" width="36" alt=""><br><b><code>retro</code></b><br>Look back and improve one thing</td>
<td width="33%" valign="top"><img src="assets/icons/collection.svg" width="36" alt=""><br><b>More</b><br><code>cairvio skill guides</code> lists texts on subjects such as testing</td>
</tr>
</table>

`cairvio skill list` shows them all.

## Agents

Stop points hold back a commit or push until you say yes.

| Agent | Stop points | Good to know |
| --- | --- | --- |
| Claude Code | Yes | |
| Codex | Partly | Trust them once in Codex, under `/hooks`. Codex may ask its own question first |
| OpenCode | Yes | Needs version 1.3 or newer |
| Antigravity | Yes | Lets a step through if a check takes over 30 seconds, or if Node.js is missing |
| Pi | Yes | Skipped in projects you didn't trust in Pi. `cairvio computer --agents pi` covers all projects |

> [!WARNING]
> Stop points don't lock your computer. Keep the agent's own permissions on. `cairvio harness --matrix` shows the exact limits.
