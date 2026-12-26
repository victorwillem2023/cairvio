# Changelog

What changed in each Cairvio release, newest first. Downloads and installers are published on [GitHub Releases](https://github.com/victorwillem2023/cairvio/releases). Earlier releases (1.1.0 to 5.6.0) are kept in [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [6.12.0] - 2026-12-26

Voice wired to connected programs, 3D material painting and 2D-to-3D raising, plain-English stack advice and setup summary, who is working along on every page and in external apps, automatic branch protection, safe session discard, and faster releases.

### Highlights

- **Voice with connected programs (`app/`)**: speak to Cairvio to use tools offered by active plugins and connected MCP programs, start a new project in code, Godot or any starter plugin by voice, return to where you were after sending a prompt, and try deleting safely in practice mode.
- **Paint 3D materials and make drawings 3D**: paint rust, moss and wetness directly onto 3D models on the new Paint page, bake 2048px material textures with Blender unwrapping, and turn 2D map drawings into flat or built 3D `.glb` models.
- **Plain-English Stack Advisor and calmer setup**: new projects now pick a sensible stack automatically (TypeScript web, Expo, Python, Godot or starter plugin), explain why in plain English inside one collapsible "Your setup so far" card, write `docs/STACK.md`, and ask clearly for version 1.
- **Working together everywhere**: see who is working along in a collapsible overlay on every project page (outside the chat/prompt window) and in a floating overlay over external apps such as Blender, Unity, Unreal, REAPER or FL Studio.
- **Safer Git and cleaner sessions**: automatic local `pre-push` branch protection (with Settings UI and `cairvio protect --check`), one-click Safety buttons under *How it goes -> Safety*, safe session `--discard` and UI Discard with QuickVersion cleanup and isolated `package-lock.json` / data copies, and inline clickable GitHub, GitLab and file pills (`cairvio#6`).
- **Map groups, own-words choices, and auto-discovered free tools**: see when whole groups of parts meet on the project map, answer agent questions in your own words cleanly, and drop any valid free tool folder into `templates/plugins` without editing a hardcoded list.
- **Standalone fixes, release automation, and faster CI**: automated GitHub Releases workflow with extracted release notes, standalone `workflow/` path fixes, archived older changelog history (`docs/CHANGELOG-ARCHIVE.md`), and parallel sharded CI.

### What may stop you after updating

- **Pushing straight to `main` by force or deleting it**: `cairvio protect` now installs a local `pre-push` hook automatically when a project is set up or synced (without overwriting your own hook). Manage it in Settings -> Code and cards or with `cairvio protect --check`.
- **Projects upgraded from an earlier version**: run `cairvio sync` (or `cairvio update --to 6.12.0`) once in each project after updating `cairvio`.
- **Voice with plugins and external tools**: plugin tools only start after you press Talk and only for plugins you switched on; destructive actions still wait for your explicit yes.

### Updating

First update the `cairvio` command itself, with the Windows installer, Mac disk image, or `npm install --global <tarball>`. Then run `cairvio update --to 6.12.0` (or `cairvio sync`) in each project you want to upgrade.

## [6.11.0] - 2026-12-26

Drawing on your ideas wall and project map, player journey planning, team and studio tools, starting in any engine plugin, sound programs, a safer Save button, and talking to Cairvio (try-out).

### Highlights

- **Draw on the wall and the map (`app/`)**: sketch circles, lines and notes straight onto the ideas board and the project part map, and talk to your team roles right on the map and in the Godot bar. On the Journey page, plan the player's path through your game, spot what comes too early, and compare the plan against real player runs.
- **Voice (try-out)**: talk to Cairvio from your computer or your phone, with local speech recognition. Nothing listens until you press Talk. Voice is marked as a try-out in 6.11 while the full voice flow is built for 6.12.
- **Better idea reading and any engine plugin**: Cairvio reads your new-project idea more accurately before building, asks before adding Godot, and lets plugins start a project in other engines — starting with the free LÖVE plugin.
- **Teams and studios**: GitLab merge requests (with pipeline checks and team approvals), team file locks, shared team decisions and studio parts folders, a release branch beside main, story line IDs with translations and voice-recording tracking, asset size and licence checks, Unity/Godot/Unreal game checks, and read-only Jira and Linear plugins.
- **Music, sound programs, and more platforms**: Sound Lab with recorded instruments and AI listening, plugins for FL Studio, Synkopa, REAPER, FMOD and Wwise, exporting Godot games for Linux, Steam Deck and Mac (besides Windows), itch.io beside Steam, and AI players using a controller in Godot.
- **Safer Save button and first save**: pressing "Save it" only allows saving the exact work shown on screen (plus its normal doc and note updates), waits until the second reviewer finishes before showing "Save it" or "Needs you", gives clear first-save steps on a brand-new project, and keeps a yes in one project from counting in another.

### What may stop you after updating

- **Games in Unity, Godot or Unreal**: `cairvio sync` now recognises a Unity, Godot or Unreal game automatically, and then needs `cairvio gate --ok-loosened` once in your own terminal.
- **Team projects using `assets` or story `#id:` tags**: the `assets` setting and `#id:` tags in a story need Cairvio 6.11.0 on every computer of the team.
- **Projects upgraded from an earlier version**: run `cairvio sync` (or `cairvio update --to 6.11.0`) once in each project after updating `cairvio`.
- **Pressing "Save it"**: a Save button yes only covers the exact work shown when you pressed it (and normal finish notes/docs). Changes made afterwards or commits in another project wait for a new yes in that project.

### Updating

First update the `cairvio` command itself, with the Windows installer, Mac disk image, or `npm install --global <tarball>`. Then run `cairvio update --to 6.11.0` (or `cairvio sync`) in each project you want to upgrade.

## [6.10.0] - 2026-12-26

Your project as a map, the plan before anything is built, one design from the ideas board, and more to get a game ready for players.

### Highlights

- **Your project is a map (`app/`)**: every part has a page of its own and a step of its own, and can be opened again at any time. A script ties the parts to your real code and shows which ones meet. Pick a few parts for the next version, and the rest steps back.
- **How it works**: a map of the real code, over every repo of the project, from the whole down to the lines.
- **Plan first**: press it beside the box to see the plan before anything changes. "Change something first" puts a remark at each point.
- **Design**: with "Plan it first", Cairvio asks what sort of design you want before it draws the looks. Show what you like with a picture or a link, or brainstorm about it on the ideas board: what you keep there becomes one design. The first looks are more daring, and "Try it" lets you use them. The page of a part has "Brainstorm about this part" too.
- **Code or a program**: a new game says how it starts, from code or straight in Godot. Cairvio asks before it adds anything. A game can be made both ways, to play beside each other.
- **Real players**: let a real person play your game, and see where they stopped and what they said. For a Godot game, "Make a test version" makes one Windows file to send. Nothing is sent by itself.
- **Games**: Game map shows places, enemies and items from the game's own files. The Sounds page is a film strip of your scenes. The Godot plugin (1.6.0) checks old saves, translations, controllers, speed over time and rough 3D levels, and the new Steam plugin says what your store page and your finished game still miss. Shorts and ads also makes an ad or a trailer.
- **Your projects on every computer**: "Open another project" lists your GitHub too, once you connect it. Under Settings, Other computers, your boards and drawings can come along through a private place on your GitHub. That is off until you turn it on.
- **A Mac app (macOS 13.5 or newer)**: make the file yourself on a Mac, with `npm install` and `npm run dmg` in the `app` folder. It has no paid signature, so the first time you choose "Open Anyway" under System Settings, Privacy & Security.
- **Sign in to Claude**: sign in with a button wherever Cairvio needs it.
- **Decisions**: every talk knows what you decided in the others, and the Architecture page lists it. `cairvio status` says where the work stands.
- **Faster checks**: a failed check of the usual tools names only what failed, with file and line (`cairvio gate --said tests` shows all of it). The stop points rarely start git anymore, and big projects are read faster.
- **True on the screen**: What's next no longer offers a first card that other work already did, Proof says "no proof yet" and not that nothing was tried, and a check that couldn't read something says "not checked".
- **Gone**: "Change Cairvio" and "Make it my Cairvio".

### What may stop you after updating

- **Deleting ten files or more, or a whole table**: a Claude chat in the window asks you first. Other agents only do so when they ask for that command anyway. What tools make again, temporary files and what the agent just made itself don't count, and a script that deletes from the inside isn't seen.
- **Your desktop, a program that starts by itself, or a page in your own browser**: when a command of a Claude chat in the window touches one of these, it asks you first.
- **Sending what a try held back**: the agent tries your app in a hidden copy that saves and sends nothing. When it wants to send that with a command after all, a Claude chat asks you first.
- **A review without a picked reviewer** no longer stops the work: a fresh copy of the agent that builds does it, and that uses your plan with that agent. Pick another one under Settings, Agents. Pi can't do that, so pick a reviewer there.
- **Games in Godot, Unity and Unreal**: checks that can't read the game's code now say "off ... (not checked)" where they said "ok". Models, pictures and sounds without a licence entry are counted as not checked. Neither stops you.
- **The button is called "Save it"** now, where it said "commit". "commit it" and "done" still work.
- **Plugins you have already**: the new parts of Godot, Balance, and Shorts and ads come when you press "Renew" under Settings, Plugins. The plugin is off then, until you switch it on again in each project that uses it. Steam is new: add it there.

### Updating

First update the `cairvio` command itself, with the Windows installer or `npm install --global <tarball>`. Then run `cairvio update --to 6.10.0` in each project you want to upgrade.

## [6.9.0] - 2026-12-25

Pull requests, a card of its own for each new ask, a wall for ideas, and pages for the characters, sounds and balance of your game.

### Highlights

- **Pull requests**: choose under Settings, Code and cards, that finished work goes through a pull request on GitHub. Straight to main stays the default. An agent merges one only after your "merge it".
- **A new ask becomes a card (`app/`)**: something new you bring up in a talk gets a card with a talk of its own, and starts when what it needs is ready. In the bar on Godot, Cairvio asks first, and starts once your open game is on main.
- **The end of the work**: it is one box. The final check often already runs while you try the work, when your computer has room for it. The steps above the chat follow each new round, and a review or check that passed isn't done again while the change stays the same.
- **Models**: in a Claude chat, one agent builds each card. From your yes to the plan until the commit, the chat uses the model you set for that kind of work, unless you picked one for that chat yourself. Another installed agent can take over a chat, and each agent has its thinking levels.
- **Your project**: it says in three lines what it is, and agents hold new ideas against them. A closed session shows its pictures, its plan and what you said last.
- **Ideas**: throw them around on a wall and start a project from it, learn what players of games like yours say, and feel one idea in three playable ways.
- **Games**: the plugins Characters (with moves), Balance, and Music and sounds each bring a page. Do you have Music and sounds already? Update it under Settings, Plugins to get its page. Effects and materials of a Godot game can be kept on a shelf and used again; Balance is for Godot games too. You see what the agent does in Blender, Unity, Unreal and Godot.
- **Looks and films**: "Try a look" takes a photo or a screenshot, and the Shorts and ads plugin films your own web app.
- **Fewer steps**: looser rules and a new map can be accepted in Cairvio, without a terminal: it first shows what changes, and then you say yes. There are buttons for the next step under an answer. A button an agent made never counts as your yes.
- **Repairs**: a window that stopped opens again by itself, and a damaged list of projects comes back from a copy. Agents are told to test on a copy, not on what you typed in the app. What you typed while it was built is kept when the session closes.

### What may stop you after updating

- **A yes in the same sentence as new work**, such as "fix the title, then commit", no longer counts. Say "commit it" once you have seen the result.
- **Pull requests made by an agent**: opening one waits for your "push", and merging one for your "merge it". An agent can never approve one, or change how finished work gets on main. Do that in Settings or your own terminal.
- **Projects that already work with pull requests**: finishing waits for "done" and "push", and putting it on main waits for "merge it". One of them alone was enough before.
- **After five reviews of the same plan** Cairvio asks you whether it gets another one.
- **Going back to 6.8.0**: don't change an ideas wall there. The older version throws away its pictures, what you kept and the concept.

### Updating

First update the `cairvio` command itself, with the Windows installer or `npm install --global <tarball>`. Then run `cairvio update --to 6.9.0` in each project you want to upgrade.

## [6.8.0] - 2026-12-25

A first version from one sentence, your open app as something the agent can look at, Godot with Cairvio's bar on top, and one yes per plan.

### Highlights

- **Making something new (`app/`)**: "Just build it" makes a first version from one sentence, to play with and build on. With "Plan it first", Cairvio can look up whether your idea is worth building. A new project can start from parts you already have in your others.
- **Story and Brand**: Story is a plugin with cards, choices and reading it as a player. Every project has a Brand page for names, logos, slogans and what is still free.
- **Your open app**: the agent looks at it to answer you, and tries things in a hidden copy that can't save or send. "Try a look" lays a whole style over it before anything changes. Draw and keep several views, open a window on one part, and try small working versions on a card.
- **Less to do**: one yes per plan. Small choices are made for you, and one press changes them. One list shows everything that waits for you, over all projects. Cards that fit side by side start together, and the side of a finished app closes by itself. The window says when it can't save its list of projects and sessions.
- **One long chat per piece of work**: one chat and a model for each part of it. The ready lists also set "Harder work", so an older list shows "Fill it in for me".
- **Learning**: a correction you repeat becomes a rule after your yes, and a plugin that fits is offered.
- **Games**: "Open in Godot" puts Cairvio's bar on the real editor. It saves by itself and can be undone. Games in Unity and Unreal get their own checks and plugin. Your agent can make wind, water, rain, thunder and wood sounds, and at the end of a piece of work Cairvio has ideas for your game.
- **Together**: "Share" makes your app one page on claude.ai, after you looked at it and said yes. Agents of several projects take turns with heavy work.
- **Stop points (`src/`, `payload/`)**: they see more ways to remove guarded files, through another shell or a wildcard, and more ways to force a push. A change that only removes files is checked too.
- **How it works**: opens on a map, and you come closer from there to one step with its code.

### What may stop you after updating

- **Games in Unity, Unreal and Godot that you switch on or make with 6.8.0**: update Cairvio on every computer first. 6.7.0 and older stop on such a project with "unsupported language", and `cairvio setup --version` alone doesn't solve that. Godot projects you made earlier are fine.
- **Forced pushes with `+branch`, `-fu` or `--mirror`, and taking the main branch away online**: an agent can't do these any more, also not after your yes. Do them in your own terminal.
- **Removing another session's folder or the stop point files, through another shell or with a wildcard**: this went through before and is refused now. A commit or push between backticks waits for your word.
- **A change that only removes files**: `cairvio gate` runs the type check and the tests on it, so a forgotten import fails there.

### Updating

First update the `cairvio` command itself, with the Windows installer or `npm install --global <tarball>`. Then run `cairvio update --to 6.8.0` in each project you want to upgrade.

## [6.7.0] - 2026-12-24

Every step from the plan to your yes in one line, a page for each project, sessions you can close, and one list for who does what.

### Highlights

- **A session (`app/`)**: one line shows every step, where it stands still and the button that solves it. What shows each promise, the checks and the review stand beside the talk. Finished work is tried out of sight in a clean app that can't change your data.
- **Fewer rounds**: each promise says when it must still hold, the other agent looks for mistakes before the hand-over, and they are repaired first. After Stop nothing starts until you say something.
- **Closing sessions**: a cross in the side list and "Close" in the session. A finished one leaves by itself after ten minutes, never with work that isn't committed. "Closed" and Search bring it back.
- **Your project**: it opens on a page of its own with how it looks now, what to go on with and what was made last. Switching projects no longer ends in Settings, and "Open the app" shows the work of this session.
- **Who does what**: one list in Settings for plan, design, build, review and small jobs, with ready lists for your subscriptions. The message box shows the model.
- **Cards in the chat**: an agent asks its questions on one card with buttons, and "Add to the board" keeps an idea for later.
- **Found in your projects**: Cairvio finds parts worth using again, and only Save makes a copy.
- **A project without a first commit**: it says so, and one press makes it. Keys and passwords stay out.
- **Games**: Cairvio installs Godot on Windows and shows what Godot is doing. A plugin that asks for your yes, like Godot before it starts a game, now reaches you. The AI player waits for a slow start and keeps its keys held.
- **Looks**: everything that loads or works moves in the colours of the logo.

### Updating

Run `cairvio setup --version 6.7.0 --from <tarball>`, `cairvio update --to 6.7.0`, and `cairvio sync` in projects you want to upgrade.

## [6.6.0] - 2026-12-24

Point and draw on your live app, the big choices first, and an agent that asks for the plugin it misses.

### Highlights

- **Your app beside the chat (`app/`)**: drag the line between the two. "Point" stands in the message box too, and "Draw" draws on the live app itself; the Studio is a button beside it. Menus no longer open under the app.
- **Choices that are hard to undo**: before a project is made, Cairvio asks the one to three that matter, and keeps them with their why under Architecture. `cairvio arch --choices` lists them.
- **Plugins**: an agent uses what is there first, and asks for one when it is stuck. Your yes switches it on for that project only.
- **Going on by itself**: the time a session goes on can't get lost anymore, and has a Stop. A helper that keeps making the same mistake is stopped too.
- **Saving on Windows**: projects and sessions are saved also when Windows holds the file for a moment, and app files are made again from PowerShell 7.
- **Games**: a Godot game becomes one Windows program (`.exe`) with one command, without the full download of Godot's parts.

### Updating

Run `cairvio setup --version 6.6.0 --from <tarball>`, `cairvio update --to 6.6.0`, and `cairvio sync` in projects you want to upgrade.

## [6.5.0] - 2026-12-24

The agent answers while it works, stop points in PowerShell, game tools, and a bin for projects.

### Highlights

- **Talking to the agent (`app/`)**: it answers a message during its work and then goes on, and the page says when it read you and what it does now. Pictures and files go along with your words. The page keeps the history of what you asked, and finished sessions go to sleep by themselves.
- **Stop points in PowerShell (`src/`, `payload/`)**: a commit or a push that Claude Code runs through its PowerShell tool on Windows waits for your word too. A project gets this with `cairvio update`, a computer with `cairvio computer`.
- **Games**: a project in Godot starts, opens and finishes like any other. Free tools for Blender, Godot, Unity, Unreal, levels and music are ready to add, and an agent can play a Godot game and find what makes it slow.
- **Plugins per project (`src/plugins.mjs`)**: one you switch on is for that project. "All projects" is a second step, and what was on stays on where it was.
- **Projects**: repos that belong together show as one group. `cairvio code` sets where the code and the cards live. A project can be thrown away, with an undo and a bin.
- **Localhost apps (`cairvio session --rest`)**: an app that Cairvio or Claude started closes after three unused hours, and opens again at the same address.
- **Agents**: Claude, Codex, OpenCode, Antigravity or Pi, and a model of your own. `cairvio parts` keeps parts of apps to use again, and each handed-over change gets a proof page.
- **Repairs**: two commands at the same moment wait for each other on Windows, a finish no longer opens the app for a change of only texts or tests in a prototype, and `cairvio gate --stops` says what each check stopped.

### What may stop you after updating

- **Commits and pushes in PowerShell**: they went through without your word before, and now they wait for it.

### Updating

Run `cairvio setup --version 6.5.0 --from <tarball>`, `cairvio update --to 6.5.0`, `cairvio computer` once, and `cairvio sync` in projects you want to upgrade.

## [6.4.0] - 2026-12-23

Cairvio as a program for Windows, one Cairvio folder in your project, your cards on your own computer, and plugins.

### Highlights

- **The Cairvio window (`app/`)**: an installer for Windows that brings the `cairvio` command, the stop points and, when they are missing, Git and Node.js. Pick a card and follow it from plan to done, draw screens, see your app on your phone, and back up what git doesn't keep.
- **Agent files once on the computer (`src/computer.mjs`)**: `cairvio computer` puts the stop points and skills in each agent's own folder, and `"agentFiles": "computer"` in `cairvio.json` keeps them out of the project. Your own steps for the skills can stand in `.cairvio/project/`, and `"map": { "out": false }` keeps no `docs/MAP.md`; `cairvio map --find` makes the map when you ask.
- **Use what you already use (`src/uses.mjs`, `src/services.mjs`)**: `init` asks where your cards are, which agents you use and where the checks run. Cairvio's own board keeps the cards on this computer, without an account or network; GitHub stays a choice.
- **Plugins**: a folder with your own skills and tools that you add and switch on. A plugin can't loosen the stop points or the gate.
- **Stricter protections**: the stop points know a hook folder that is moved or removed, other spellings of a session folder, and the `cairvio` command itself; they start faster. The gate sees a check that was swapped for nothing, and a test or a type error that is left out.
- **Node.js 24 and checks**: Node.js 24 is enough; a plain JavaScript project can run its checks right after switching on; type checks are found in more kinds of project; the browser checks draw maps on GitHub.

### What may stop you after updating

- **`gate`**: a test or type error that was left out of the checks, or a check command that does nothing, now fails.
- **`map --check`**: with `"map": { "out": false }`, a `docs/MAP.md` that is still there has to be deleted.

### Updating

Run `cairvio setup --version 6.4.0 --from <tarball>`, `cairvio update --to 6.4.0`, and `cairvio sync` in projects you want to upgrade.

## [6.3.0] - 2026-12-23

Restore standalone Cairvio gate protections, test picking, browser checks, starter setups, and guard rails.

### Highlights

- **Gate accept commands & loosened checks (`bin/cairvio.mjs`, `src/commands.mjs`, `payload/workflow/tools/gate.mjs`, `lib/policy.mjs`, `stop-shell.mjs`)**: accepts `--update-baseline`, `--ok-loosened`, `--unrecorded`, `--allow-growth "<reason>"`, and `--take <parts>`; shares `unacceptedLoosenings()` between `gate` and `--ok-loosened` (including new baseline sections); names `cairvio gate --ok-loosened` in failure text; and blocks `--ok-loosened` from agents in the stop-point hook.
- **Full project settings & orphaned baseline detection (`src/project-settings.mjs`, `src/project.mjs`, `src/config.mjs`, `src/runtime.mjs`, `schemas/project.schema.json`, `lib/loosened.mjs`)**: restores all project settings tools still read (`ratchets`, `naming`, `seams`, `shapes`, `functions`, `untested`, `width`, `copies`, `quality`, `starts`, `performance`, `testSeconds`, `testsNaming`, `ui`, `scope`, `data`, etc.) from one shared list tested against the schema, and fails both `gate` and `doctor` if `.cairvio/baseline.json` records counted rules or a module map missing from settings.
- **Browser startup checks (`src/runtime.mjs`, `src/tool.mjs`, `payload/workflow/tools/starts.mjs`, `gate.mjs`)**: enables `starts`, `speed`, and `style drift` when the `ui` module is enabled, sets `process.argv[1]` before importing gate helpers in `src/tool.mjs`, fails `starts` when critical walks exist with no start command, and prints `"the app opens on ..."` in gate output.
- **Reachable test picking (`src/runtime.mjs`, `src/lifecycle.mjs`, `src/preview.mjs`, `payload/workflow/tools/gate.mjs`, `lib/reviewstate.mjs`)**: adds optional `commands.testFiles` (auto-set by `init`/`new` for Node's test runner), stops forcing `--all` on every gate run, routes `gate --list` through the gate's own selection, and keeps `cairvio review` from accepting a partial gate in `pilot`/`production`.
- **Update, CI, starters, guides, rules, guard rails, AI retry, and self-tests**: `cairvio update` runs `sync` with the new runtime, rolls back on failure, stops on hand-edited managed blocks, and merges backups for one-step `cairvio restore`; `cairvio init --ci` generates a pinned, checksum-verified workflow covering npm and Python; TypeScript and Python starters pass out of the box; `payload/docs` and `starter/docs` are packed and readable via `cairvio skill guide` / `cairvio skill template spec`; non-Claude agents write rules to `AGENTS.md` (with `CLAUDE.md` pointer when both are enabled); stop-points protect hook files and refuse `eject`/`restore` from agents; the AI wrapper uses `client.messages.create` and bills tokens on every failed parse; and `usage`, `config show`, `init`, `pack-cairvio`, `.gitignore`, and `selftest` are fixed.

### What may stop you after updating

- **`loosened` and `doctor`**: fail if `.cairvio/baseline.json` records ratchets, seams, shapes, quality, or a module map that `cairvio.json` / `.cairvio/arch-modules.json` no longer contains (restore the missing rules, or accept intentional removals with `cairvio gate --ok-loosened` in your own terminal).
- **`starts`, `speed`, and `style drift` (with `ui` module)**: previously disabled or no-oped in standalone mode; they now execute for real and fail on missing assets, broken critical walks, or critical walks with no start command.
- **`review` (in `pilot` / `production` phases with `commands.testFiles`)**: a plain `cairvio gate` now runs only reached tests, so `cairvio review` requires `cairvio gate --all` or `cairvio gate --ship`.
- **`update` / `sync --check`**: `cairvio update` now refuses to overwrite hand-edited managed blocks in `.gitignore`, `CLAUDE.md`, or `AGENTS.md`.

### Updating

Run `cairvio update --to 6.3.0` (from 6.2.6, also run `cairvio sync` once after updating).

## [6.2.6] - 2026-12-22

Opus 5.6 workflow tuning, Anthropic schema retry billing, and Claude 5.6 / Fable 5.2 guidance.

### Highlights

- **Testing cap, independent verification, and narrow review reads (`starter/CLAUDE.md`, `src/glue.mjs`, `payload/.claude/skills/build/SKILL.md`, `payload/workflow/tools/lib/reviewer.mjs`)**: caps redundant test re-runs and benchmarks (run affected tests once per edit, `gate` once at the end; check deeper only for hard-to-reproduce bugs or risky changes), adds an agent-claim verification rule that keeps approved plans, stop-points, and evidenced review blockers binding, and adds narrow-search guidance for read-only reviews.
- **Anthropic structured-output retry with accurate token accounting (`modules/ai/starter/src/server/ai.ts`, `modules/ai/starter/tests/ai.test.ts`)**: retries `stop_reason === 'schema_enforcement_failed'` inside `callModel` while accumulating and settling billed input/output tokens across every attempt so retries cannot bypass spending caps.
- **Claude 5.6 & Fable 5.2 model docs and tier mapping (`MODELS.md`, `TOKENS.md`, `spec.md`, `lib/agents.mjs`)**: documents canonical `claude-opus-5-6`, `claude-sonnet-5-6`, `claude-fable-5-2`, and `claude-haiku-5-5` roles with medium-effort Opus 5.6 defaults and cross-family review guidance, and maps `fable` to the `plan` tier.

### Updating

Run `cairvio setup --version 6.2.6 --from <tarball>`, `cairvio update --to 6.2.6`, and `cairvio sync` in projects you want to upgrade.

## [6.2.5] - 2026-12-22

Loop and review token accounting and automated prompt trimming.

### Highlights

- **Loop, review, and session cost token accounting (`lib/buildrunner.mjs`, `tools/build-loop.mjs`, `lib/host-opencode.mjs`, `lib/buildstate.mjs`, `lib/reviewer.mjs`, `lib/reviewstate.mjs`, `tools/sessioncost.mjs`, `lib/sessioncost.mjs`, `lib/sessionfiles.mjs`)**: normalizes and aggregates token counts (including OpenCode `part.tokens` and nested cache counters), `promptChars`, and measured/unmeasured call counts across initial builds, repairs, escalations, and reviews; mirrors sanitized usage events into the shared git common directory so they survive worktree removal; tracks unclassified totals without misbilling and marks `build:loop` as used for `--unused`.
- **Automated review and repair prompt trimming (`lib/reviewer.mjs`, `lib/buildrunner.mjs`, `lib/buildtasks.mjs`, `payload/.claude/skills/build/try-it.md`)**: switches inline review diffs from `--unified=8` to `--unified=3`, excludes lockfile noise for tool-capable reviewers while scanning full base-to-tree diffs locally for secrets (including nested lockfiles and non-ASCII paths), uses incremental re-review diffs when scope is unchanged and the reviewer has tools (preserving full diffs for tool-less `pi`), filters unrelated file bullets out of targeted repair prompts, and shrinks `build/try-it.md` by ~3.7 KB.

### Updating

Run `cairvio setup --version 6.2.5 --from <tarball>` and `cairvio update --to 6.2.5` in projects you want to upgrade.

## [6.2.4] - 2026-12-21

Standalone skill command rendering, lean planning reads, plain-English owner replies, and CLI `--` tolerance.

### Highlights

- **Standalone skill/guide rendering and CLI `--` tolerance (`src/skills.mjs`, `src/commands.mjs`, `tests/skill-render.test.mjs`)**: rewrites legacy 5.x `npm run`, `node workflow/scripts/*`, `node workflow/tools/*`, `workflow/levels.json`, `workflow/names.json`, `workflow/guides/*.md`, and `.claude/skills/*` references inside `cairvio skill show` and `cairvio skill guide` into standalone Cairvio 6.x commands while preserving project npm scripts; `resolveCommand()` now tolerates redundant npm-style leading `--` separators.
- **Lean planning reads and subagent discipline (`/work`, `/spec`)**: guides planning to start from `git grep -l` / `docs/MAP.md`, read only decision-shaping files (never dumping truncated search outputs or whole-repo inventories), and wait on narrowly scoped research subagents without duplicating reads, polling status, or killing them mid-run.
- **Plain-English owner replies and script-size cleanup (`src/glue.mjs`, `WORDS.md`, `starter/CLAUDE.md`, `/work`, `/spec`, `/review`, `try-it.md`, `session-list.mjs`, `scripts/quality/decision-review.mjs`)**: tightens `plain` reply rules across managed instructions and skills to keep file paths, symbols, flags, and check lists in saved GitHub plans (or `"details"`), and splits `session-list.mjs` and `scripts/quality/decision-review.mjs` to keep scripts under the 400-line limit.

### Updating

Run `cairvio setup --version 6.2.4 --from <tarball>` and `cairvio update --to 6.2.4` in projects you want to upgrade.

## [6.2.3] - 2026-12-21

Close final three decision-review edge cases (revision isolation, buildrunner verdict sanitization, and mid-body `**Touches:**`).

### Highlights

- **Revision isolation (`lib/history-session.mjs`, `lib/history-decisions.mjs`, `lib/history-store.mjs`)**: excludes approved session-local decisions from earlier revisions out of `effectiveDecisions` after adopting a newer plan, and rejects superseding obsolete session-local replacements from prior revisions inside write transactions (while keeping stale pending proposals visible to reject).
- **Legacy verdict sanitization (`lib/buildrunner.mjs`)**: wraps returned review entries in `sanitizeReviewEntryForOutput()` so pre-6.2.2 `linkedProposalStatement` values cannot leak through `build:loop --json`.
- **Mid-body `**Touches:**` unwrapping (`lib/reviewcontext.mjs`)**: extracts paths from mid-body `**Touches:**` lines without stripping prose when `savePlan()` omitted a trailing footer, preventing false-positive reconciliation stops while still catching mid-body path drift.

### Updating

Run `cairvio setup --version 6.2.3 --from <tarball>` and `cairvio update --to 6.2.3` in projects you want to upgrade.

## [6.2.2] - 2026-12-21

Close seven remaining adversarial decision-review findings (PR identity, live plan drift, transactional revision validation, privacy, holds, unclear reviews, and draft scope).

### Highlights

- **Tracked PR identity (`lib/history-session.mjs`, `session-pr.mjs`, `lib/reviewstate.mjs`)**: detects durable tracked sessions in SQLite by PR URL or active topic even if `branch.<topic>.kitSessionId` is deleted or swapped, blocking open PR merges and readiness checks instead of falling back to legacy card-only checks.
- **Live plan drift, transactional revision validation, and privacy (`lib/reviewcontext.mjs`, `lib/history-decisions.mjs`, `lib/history-store.mjs`, `lib/reviewer.mjs`, `lib/reviewstate.mjs`, `tools/review.mjs`)**: compares live GitHub board plans (prose and declared paths) against active local revisions even before local capture; stamps and validates active adopted revisions inside SQLite write transactions so stale pre-adoption proposals cannot be approved; strips private proposal text (`linkedProposalStatement`, raw fallback statements/reasons) from verdicts, legacy `workflow-review.json` files, and card-only fallback summaries.
- **Build-loop holds, unclear assessments, and draft scope (`lib/buildrunner.mjs`, `tools/build-loop.mjs`, `lib/history-diff.mjs`, `lib/history-render.mjs`)**: requires explicit `--ack-hold <holdId>` to clear failed-proposal/malformed-report holds and passes live review keys so dirty reviewer findings stay blocking; suppresses clean headlines when any assessment is `unclear` or evidence is incomplete; excludes unapproved draft card paths and amendment-only paths from approved scope baselines.

### Updating

Run `cairvio setup --version 6.2.2 --from <tarball>` and `cairvio update --to 6.2.2` in projects you want to upgrade.

## [6.2.1] - 2026-12-21

Hardening fixes for decision review, PR merge gating, session isolation, privacy, and recovery.

### Highlights

- **PR merge guard (`session-pr.mjs`, `lib/reviewstate.mjs`)**: open PR merges now require the verified local session worktree (same repo, branch, session, clean working tree, matching PR head and tree) and pass `requireReview()` before calling `gh pr merge`, while preserving already-merged recovery.
- **Session-scoped decisions, privacy, and explicit plan adoption (`lib/history-store.mjs`, `lib/history-decisions.mjs`, `lib/history-session.mjs`, `lib/reviewcontext.mjs`, `lib/history-render.mjs`, `board.mjs --plan-adopt`)**: local decision replacements stay scoped to their session without mutating sibling baselines, concurrent supersession races are rejected in-transaction, private local statements/reasons stay out of external reviewer prompts and default handover output, newer approved board plans require explicit `cairvio board --plan-adopt` reconciliation, and combined multi-card sessions compare scope against the union of all active cards' approved paths.
- **Freshness, atomic evidence recovery, repair limits, and build-loop gating (`lib/reviewer.mjs`, `lib/reviewstate.mjs`, `lib/history-diff.mjs`, `lib/buildrunner.mjs`, `tools/build-loop.mjs`)**: rejects `supported` assessments without a valid file location, suppresses stale/dirty clean summaries, persists `pendingEvidence` atomically with frozen event/revision IDs and flushes before reuse without re-running review, preserves spent repair counts across scope changes, and blocks `build:loop --resume` and cached passes until unresolved owner decisions are decided.

### Updating

Run `cairvio setup --version 6.2.1 --from <tarball>` and `cairvio update --to 6.2.1` in projects you want to upgrade.

## [6.2.0] - 2026-12-21

Decision-change capture, independent review assessment, handover gating, and `agy` reviewer fix.

### Highlights

- **Departure capture & partitioned session view (`lib/history-decisions.mjs`, `lib/history-session.mjs`, `board.mjs --decision`, `lib/buildrunner.mjs`, `lib/host-opencode.mjs`, `lib/host-pi.mjs`, `/work`, `/spec`, `/build`)**: adds retry-safe `proposeDecision` / `resolveDecision` helpers distinguishing material `departure` proposals from optional `idea` suggestions, private JSON input channels (`--input-file` / `--stdin`) and `--location` support on `cairvio board --decision`, structured `cairvio-decision-report` capture for automated OpenCode/Pi build loops, and per-card partitioned session views (`cardViews` / `sessionLevel`) fixing multi-card first-card assumptions.
- **Independent review decision assessment & `agy` fix (`lib/reviewcontext.mjs`, `lib/reviewer.mjs`, `lib/reviewstate.mjs`, `tools/review.mjs`, `/review`)**: passes reviewable approved decisions with stable references (`D1`, `D2`, …) to the independent reviewer while withholding builder proposals and private local amendments; validates bounded `decisionAssessment` results against the reviewed Git tree; shares freshness re-checks, owner-finding enforcement, and SQLite evidence capture across `cairvio review` and `build:loop`; fixes `agy` reviewer invocation (`--sandbox --disable-slash-commands` instead of `--mode plan`) so non-interactive reviews print JSON cleanly.
- **Handover summary, readiness gates, and resolution flow (`lib/history-diff.mjs`, `lib/history-render.mjs`, `lib/reviewstate.mjs`, `try-it.md`)**: renders a compact ≤100-char decision summary (one clean line when unchanged, concrete owner question and copy-pasteable approve/reject commands when disputed) at handover, direct finish, PR completion, and early review stops; holds cards out of *Waiting for your check* until unresolved material departures are resolved; allows fresh `recheck` after explicit owner resolution while preserving repair limits and unrelated blockers.

### Updating

Run `cairvio setup --version 6.2.0 --from <tarball>` and `cairvio update --to 6.2.0` in projects you want to upgrade; existing repos pinned to `6.1.0` keep working unchanged.

## [6.1.0] - 2026-12-20

Local plan history, durable decision ledger, cross-session links, product decision graph, and local export/restore.

### Highlights

- **Local plan history and offline review (`cairvio history`, `lib/history-id.mjs`, `history-plan.mjs`, `history-store.mjs`, `history-capture.mjs`, `history-session.mjs`, `history-diff.mjs`, `history-render.mjs`, `history-finish.mjs`)**: stores immutable local plan revisions, workflow-recorded approvals, private local amendments (`cairvio board --plan-amend`), durable session IDs, pre-check gate/review evidence, and verified direct/PR/partial/dropped delivery outcomes in `<CAIRVIO_HOME>/projects/<project-id>/history.sqlite` using built-in `node:sqlite`. Works offline across languages, across linked worktrees and subprojects, and survives worktree cleanup without adding files to your repository.
- **Durable decision ledger and plan convention (`lib/history-decisions.mjs`, `board.mjs --decision`, `/work`, `/spec`)**: automatically extracts explicit `## Decisions` (`- Choice — reason`) and inline decision markers from saved plans, amendments, and working specs, keeping pending `agent_suggestion` entries strictly distinct from `workflow_recorded` approvals. Adds offline local CLI actions (`cairvio board --decision <card> --propose | --approve | --reject | --supersedes`).
- **Cross-session decision links and stale assumption detection (`board.mjs --decision --link`, `history-diff.mjs`)**: connects decisions across sessions with `assumes`, `depends_on`, or `related`, flags explicitly linked stale assumptions when referenced decisions are rejected or superseded (including transitive chains), and reports concurrent shared-file overlaps as advisory pointers only.
- **Product decision graph, checksummed export/restore, and benchmark (`cairvio history --graph | --export | --restore`, `lib/history-graph.mjs`, `history-transfer.mjs`, `history-benchmark.mjs`)**: adds text and JSON Before/After product decision views, atomic SHA-256 checksummed local backup/restore, and a deterministic benchmark harness across unseen ground-truth changes and benign refactors.
- **Standalone runtime polish (`src/runtime.mjs`, `gate.mjs`, `review.mjs`, `pilot.mjs`, `models.mjs`, `lib/buildchecks.mjs`, `lib/sessionclaims.mjs`, `lib/shippass.mjs`)**: fixes per-worktree gate pass keys, `.cairvio/specs` and `.cairvio/levels.json` resolution in linked worktrees, user model config loading in standalone `review`/`models`, and standalone CLI dispatch for built-in checks in `build:loop`.

### Updating

Run `cairvio setup --version 6.1.0 --from <tarball>` and `cairvio update --to 6.1.0` in projects you want to upgrade; existing repos pinned to `6.0.0` keep working unchanged.

## [6.0.0] - 2026-12-20

Cairvio standalone CLI, exact per-project version pins, layered config, modular runtime, and safe 5.x adoption.

### Highlights

- **Standalone CLI and exact version pinning (`bin/cairvio.mjs`, `src/versions.mjs`, `src/setup.mjs`, `src/update.mjs`, `scripts/pack-cairvio.mjs`)**: install Cairvio once per machine (`cairvio setup [--from PATH]`) and pin an exact `X.Y.Z` release in each repository's `cairvio.json`. Multiple repositories on the same machine can pin different versions simultaneously; Cairvio never silently substitutes `latest`. Packed distributions (`npm run pack:cairvio`) exclude internal tests, `install.mjs`, and `migrations/`.
- **Layered configuration and owner controls (`defaults/config.json`, `schemas/*.schema.json`, `src/config.mjs`, `src/config-cli.mjs`)**: splits settings into personal (`~/.cairvio/config.json`), shared project (`cairvio.json`), and owner-only (`.cairvio/levels.json`) scopes with schema validation, file/key/line errors, provenance (`cairvio config explain`), secret redaction, and agent-environment write protection.
- **Shared planning, atomic backup, and recovery (`src/engine.mjs`, `src/restore-cli.mjs`)**: all mutating commands (`init`, `new`, `sync`, `update`, `module`, `adopt`, `eject`) validate destinations (including symlinks), lock the worktree, persist a pre-write recovery backup outside the repo, and support `cairvio restore` (even without a valid `cairvio.json`) with later-edit conflict detection.
- **Multi-agent integrations without duplicating skills (`src/integrations/*.mjs`, `src/skills.mjs`, `src/glue.mjs`, `src/lifecycle.mjs`)**: serves skills and guides directly from the pinned runtime (`cairvio skill list|show|guides|guide`), manages hooks and `.gitignore` blocks deterministically via `.cairvio/glue.json` and `cairvio sync --check` (wired into `gate`, `doctor`, and CI), and adds `cairvio init` (TS, Python, Go, Rust), `cairvio new` (TS, Python), and `cairvio eject`.
- **Package-owned modules and safe 5.x migration (`src/modules.mjs`, `src/module-loader.mjs`, `src/adopt.mjs`, `docs/CAIRVIO-GUIDE.md`)**: `cairvio module list|add|remove|run` keeps module runtime tools, checks, skills, and guides in the package and makes starter templates opt-in via `--scaffold`. `cairvio adopt [--dry-run | --apply] [--update-home]` migrates 5.x installs safely, moving baselines and waiting specs into `.cairvio/`, deleting only hash-verified unchanged machinery, preserving user edits/hooks/scripts, and rolling back automatically on failure.

### Updating

New repos run `cairvio init` or `cairvio new`; existing 5.x repos can stay on the 5.x maintenance installer or migrate safely with `cairvio adopt --dry-run` then `cairvio adopt --apply`.
