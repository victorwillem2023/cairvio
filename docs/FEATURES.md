# What Cairvio can do

[Start](../README.md) · [Use the window](WINDOW.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

This page is to look things up. It covers what stands behind the window and what you can do from the terminal. If you are new, [use the window](WINDOW.md) or [make a first change](CAIRVIO-GUIDE.md#your-first-change) first. `cairvio help` lists every command.

| I want to | Go to |
| --- | --- |
| Find something to work on | [Cards and the board](#cards-and-the-board) |
| Work on two things at once | [Task folders](#task-folders) |
| Know whether a change is good | [Checks and review](#checks-and-review) |
| See what was planned and decided | [Plans and decisions](#plans-and-decisions) |
| Know what I can ask my agent | [Skills for your agent](#skills-for-your-agent) |
| See which agents work with it | [Agents](#agents) |
| Add tools for screens, tests or putting it online | [Modules](#modules) |
| Add my own skills and tools | [Plugins](#plugins) |
| Make a game | [Free tools for games](#free-tools-for-games) |
| Use a piece of one app in another | [Parts for every app](#parts-for-every-app) |

## Cards and the board

Your cards are on this computer or on GitHub. A project without a place on GitHub starts with Cairvio's own board, which needs no account and no internet.

| Command | What it does |
| --- | --- |
| `cairvio board --next` | Says what to do first, and why. |
| `cairvio board --add "Show an empty list" --label feature` | Adds a card. |
| `cairvio board --search "empty"` | Finds cards and changes nothing. |
| `cairvio board --where` | Says where the cards are. |
| `cairvio board --copy-from github`, then `cairvio board --use cairvio` | Moves from GitHub to the board on this computer. `--use github` goes back. Cards on GitHub need [GitHub's own command](https://cli.github.com), signed in with `gh auth login`. |

`cairvio code` says where your code goes. `cairvio code --to <address>` gives the project a place on GitHub, GitLab, Bitbucket, Azure DevOps or a server of your own, and `--here` keeps it on this computer. Nothing is sent before a push.

`cairvio arch --choices` shows the big choices of the project: what is hard to undo, what you chose and why.

## Task folders

Each task gets its own folder beside your project, with its own branch. So your project stays as it was, and two tasks don't get in each other's way.

```sh
cairvio work fix-empty-state   # makes the folder and says where it is
cairvio session --list         # finds it back
```

Start from the main folder, on `main`, with your settings committed. Use small letters, digits and hyphens in the name. When two tasks both run your app, give each its own port.

## Checks and review

The gate runs your tests and Cairvio's own checks. A check can see that a file grew too large, that two parts use each other in a circle, or that a key stands in your code. Whether the change is what you meant is for a reviewer and for you.

| Command | When |
| --- | --- |
| `cairvio gate` | After a change. It runs the tests that the change reaches, when it knows which ones those are, and all of them otherwise. |
| `cairvio gate --list` | To see which tests that would be. |
| `cairvio gate --all` | To run everything. |
| `cairvio gate --fresh` | When you think an old result hides a problem. |
| `cairvio gate --stops` | To see what each check has stopped so far. |
| `cairvio review --run` | To let a fresh agent look at the change. It also holds it against the plan and your decisions. This uses your plan with that agent. |
| `cairvio ship --check` | Before you merge. It says whether the change fits on `main`, and changes nothing. |

When a check fails, read the first one, solve it and run it again. [Settings](../GUIDE.md#how-strict-the-checks-are) says how to make a check stricter or looser.

If another task reached `main` first, bring those changes into your branch, solve what clashes, and check again.

## Plans and decisions

Cairvio remembers what was planned, what you decided and what was checked. That record is only on your computer, works without internet, and stays when a task folder goes. Nothing of it is put in your project or on GitHub, except a plan that is saved on a GitHub card.

| Command | What it shows or does |
| --- | --- |
| `cairvio history --card 42` | The plan of a card, what changed in it, the decisions and the checks. |
| `cairvio history --graph` | All decisions, and which one replaced which. |
| `cairvio history --export <file>` | Writes a backup. `--restore <file>` puts one back. If this project already has a record, that needs `--force`, which replaces what is there. |
| `cairvio board --decision 42 --approve <id>` | Says yes to something the agent proposed. `--reject <id>` says no. |

An agent that wants to do something else than you agreed has to propose it. That waits for you, and holds back the hand-over and the merge until you answer.

<details>
<summary>More about decisions, for who works from the terminal</summary>

- **Propose one:** `cairvio board --decision 42 --propose "..."`, with `--reason "..."`, `--location <file:line>`, `--supersedes <id>`, or `--idea` for a suggestion that holds nothing back. `--input-file <file>` and `--stdin` take it as JSON.
- **Link two:** `cairvio board --decision 42 --link <from-id> --assumes <to-id>`, or `--depends-on` or `--related`. When one of them is turned down or replaced, Cairvio marks what was built on it.
- **Change a plan for one session:** `cairvio board --plan-amend 42 --session <id> --text "..."`. This stays on your computer.
- **Take a newer plan from GitHub:** `cairvio board --plan-adopt 42 --session <id> --revision <rev-id>`.
- **Go on after a hold:** when `cairvio build:loop` can't read what the agent decided, it stops with a number. Look at the change, then run `cairvio build:loop --resume --ack-hold <holdId>`.
- **Written in a plan:** lines under `## Decisions`, as `- Choice — reason`, are taken over by themselves.
- **Where it is:** `~/.cairvio/projects/<project-id>/history.sqlite`. Delete that file to clear the record of one project. `CAIRVIO_HOME` moves the whole folder.

</details>

## Skills for your agent

A skill is a set of instructions that your agent follows in the chat. A command is something you run in a terminal. In the window you find the skills under everyday names, on a card and beside the box where you type.

`cairvio skill list` shows them all. Ask your agent, for example: "Read `cairvio skill show debug` and find out with me why the page stays empty after I clear the search." With [shortcuts](CAIRVIO-GUIDE.md#use-it-in-the-chat-of-your-agent) you type `/debug` or `$debug`.

### Decide what to make

| Skill | What it is for |
| --- | --- |
| `setup` | A tour of Cairvio in this project |
| `next` | What to do now |
| `idea` | Put an idea or a bug on the board |
| `tidy` | Clean up a full board |
| `advise` | Look at a big question from several sides |
| `shape` | Is this idea worth building, and what comes first? |
| `estimate` | What would this really take? |
| `spike` | Try something risky out first, and throw it away |
| `spec` | Write a plan without building it |

### Build and check

| Skill | What it is for |
| --- | --- |
| `work` | Take a card from plan to push |
| `build` | Build a plan you said yes to, or go on with it |
| `ui` | Design a screen, or look for a style. Needs the `ui` module |
| `debug` | Find out why something goes wrong |
| `check` | Run the checks and explain what failed |
| `review` | Look at finished work with fresh eyes |
| `ship` | Do the last checks and bring the work to `main` |

### Keep it healthy

| Skill | What it is for |
| --- | --- |
| `arch` | Choose how your app is put together |
| `anatomy` | See how one part works, and how to tidy it |
| `docs` | Bring the pages of your project up to date |
| `lesson` | Remember a correction for good |
| `plugin` | Turn your own way of working, or a tool, into a plugin |
| `models` | Choose which model does what |
| `secops` | Go through a security report |
| `launch` | Decide where your app runs |
| `market` | Find your first users, and set a price |
| `retro` | Look back at the work and pick one thing to do better |

`cairvio skill guides` lists texts that explain a subject, such as testing or where to run your app. `cairvio skill guide TESTING` opens one.

## Agents

Cairvio works with these agents. The stop points are what holds back a commit or a push until you say yes.

| Agent | Stop points | Good to know |
| --- | --- | --- |
| Claude Code | Yes | |
| Codex | Partly | Codex may ask its own question first. It wants you to trust the stop points once, under `/hooks`. |
| OpenCode | Yes | Needs OpenCode 1.3 or newer. |
| Antigravity | Yes | It lets a step through when a check takes more than 30 seconds, or when Node.js is missing. |
| Pi | Yes | In a project that you didn't trust in Pi, the project's own file is skipped. `cairvio computer --agents pi` holds everywhere. |

Stop points ask an agent to wait. They don't lock your computer, so keep the agent's own permissions on. `cairvio harness --matrix` prints the exact limits, and `cairvio harness --check` whether they are in place.

## Modules

A module adds tools, examples or starter files to a project. Take only what your app needs.

| Module | What it brings |
| --- | --- |
| `ui` | Drawing screens, one place for colours and sizes, and tests for screens |
| `testing` | A clock you can set in tests, and examples for standing in for other services |
| `security` | Checks on what comes in, safer requests to other sites, and their tests |
| `ai` | One place to call a model, with a limit on use and example cases |
| `map` | Pages that show how your app works and what happens with a request |
| `dev` | Scripts to start your app, and a check of your computer |
| `production` | Settings, logs, health checks and clear errors for an app that people rely on |
| `deploy` | What you need to put it online in a container |
| `cluster` | The same for Kubernetes, with Helm. Needs `deploy` |

```sh
cairvio module list
cairvio module add ui --dry-run   # shows what changes
cairvio module add ui             # with --scaffold you get the starter files too
cairvio module remove ui          # starter files stay
```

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
