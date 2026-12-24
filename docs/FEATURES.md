# Commands and skills

[Start](../README.md) · [Use the window](WINDOW.md) · [Extras](EXTRAS.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

Look things up here. You type commands in a terminal. Your agent follows skills in the chat. The window does most of this for you.

`cairvio help` lists every command.

## Cards and the board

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

Start on `main`, with everything committed.

## Checks and review

| Command | What it does |
| --- | --- |
| `cairvio gate` | Checks your change and runs the tests it touches |
| `cairvio gate --all` | Runs every test |
| `cairvio gate --list` | Shows which tests would run |
| `cairvio gate --fresh` | Ignores earlier results |
| `cairvio gate --stops` | Shows what each check has stopped so far |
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

An agent that wants something other than you agreed must ask first. The work can't be merged until you answer.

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

Ask your agent: "Run `cairvio skill show debug` and follow it with me." With [shortcuts](CAIRVIO-GUIDE.md#use-it-in-the-chat-of-your-agent) you type `/debug`.

**Decide what to make**

| Skill | Use it to |
| --- | --- |
| `setup` | Get a tour of Cairvio in your project |
| `next` | Hear what to do now |
| `idea` | Put an idea or bug on the board |
| `tidy` | Clean up a full board |
| `advise` | Look at a big question from several sides |
| `shape` | Test whether an idea is worth building |
| `estimate` | Hear what it would really take |
| `spike` | Try something risky, then throw it away |
| `spec` | Write a plan without building it |

**Build and check**

| Skill | Use it to |
| --- | --- |
| `work` | Take a card from plan to push |
| `build` | Build a plan you approved |
| `ui` | Design a screen. Needs the `ui` module |
| `debug` | Find out why something goes wrong |
| `check` | Run the checks and explain what failed |
| `review` | Look at finished work with fresh eyes |
| `ship` | Do the last checks and merge |

**Keep it healthy**

| Skill | Use it to |
| --- | --- |
| `arch` | Choose how your app is put together |
| `anatomy` | See how one part works |
| `docs` | Update your project's pages |
| `lesson` | Make it remember a correction |
| `plugin` | Turn your way of working into a plugin |
| `models` | Choose which model does what |
| `secops` | Go through a security report |
| `launch` | Decide where your app runs |
| `market` | Find users and set a price |
| `retro` | Look back and improve one thing |

`cairvio skill list` shows them all. `cairvio skill guides` lists texts on subjects such as testing.

## Agents

Stop points hold back a commit or push until you say yes.

| Agent | Stop points | Good to know |
| --- | --- | --- |
| Claude Code | Yes | |
| Codex | Partly | Trust them once in Codex, under `/hooks`. Codex may ask its own question first |
| OpenCode | Yes | Needs version 1.3 or newer |
| Antigravity | Yes | Lets a step through if a check takes over 30 seconds, or if Node.js is missing |
| Pi | Yes | Skipped in projects you didn't trust in Pi. `cairvio computer --agents pi` covers all projects |

Stop points don't lock your computer. Keep the agent's own permissions on. `cairvio harness --matrix` shows the exact limits.
