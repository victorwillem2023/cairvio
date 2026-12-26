# Changelog

What changed in each version of the kit, newest first. Build on the latest tag (the README says which).

- **6.11.0**: **Drawing on your ideas wall and project map, player journey planning, team and studio tools, starting in any engine plugin, sound programs, a safer Save button, and talking to Cairvio (try-out).**
  1. *Draw on the wall and the map (`app/`)*: sketch circles, lines and notes straight onto the ideas board and the project part map, and talk to your team roles right on the map and in the Godot bar. On the Journey page, plan the player's path through your game, spot what comes too early, and compare the plan against real player runs.
  2. *Voice (try-out)*: talk to Cairvio from your computer or your phone, with local speech recognition. Nothing listens until you press Talk. Voice is marked as a try-out in 6.11 while the full voice flow is built for 6.12.
  3. *Better idea reading and any engine plugin*: Cairvio reads your new-project idea more accurately before building, asks before adding Godot, and lets plugins start a project in other engines — starting with the free LÖVE plugin.
  4. *Teams and studios*: GitLab merge requests (with pipeline checks and team approvals), team file locks, shared team decisions and studio parts folders, a release branch beside main, story line IDs with translations and voice-recording tracking, asset size and licence checks, Unity/Godot/Unreal game checks, and read-only Jira and Linear plugins.
  5. *Music, sound programs, and more platforms*: Sound Lab with recorded instruments and AI listening, plugins for FL Studio, Synkopa, REAPER, FMOD and Wwise, exporting Godot games for Linux, Steam Deck and Mac (besides Windows), itch.io beside Steam, and AI players using a controller in Godot.
  6. *Safer Save button and first save*: pressing "Save it" only allows saving the exact work shown on screen (plus its normal doc and note updates), waits until the second reviewer finishes before showing "Save it" or "Needs you", gives clear first-save steps on a brand-new project, and keeps a yes in one project from counting in another.
  **What may stop you after updating to 6.11.0 (and why):**
  - **Games in Unity, Godot or Unreal**: `cairvio sync` now recognises a Unity, Godot or Unreal game automatically, and then needs `cairvio gate --ok-loosened` once in your own terminal.
  - **Team projects using `assets` or story `#id:` tags**: the `assets` setting and `#id:` tags in a story need Cairvio 6.11.0 on every computer of the team.
  - **Projects upgraded from an earlier version**: run `cairvio sync` (or `cairvio update --to 6.11.0`) once in each project after updating `cairvio`.
  - **Pressing "Save it"**: a Save button yes only covers the exact work shown when you pressed it (and normal finish notes/docs). Changes made afterwards or commits in another project wait for a new yes in that project.
  After updating: first update the `cairvio` command itself, with the Windows installer or `npm install --global <tarball>`. Then run `cairvio update --to 6.11.0` (or `cairvio sync`) in each project you want to upgrade.
- **6.10.0**: **Your project as a map, the plan before anything is built, one design from the ideas board, and more to get a game ready for players.**
  1. *Your project is a map (`app/`)*: every part has a page of its own and a step of its own, and can be opened again at any time. A script ties the parts to your real code and shows which ones meet. Pick a few parts for the next version, and the rest steps back.
  2. *How it works* is a map of the real code, over every repo of the project, from the whole down to the lines.
  3. *Plan first*: press it beside the box to see the plan before anything changes. "Change something first" puts a remark at each point.
  4. *Design*: with "Plan it first", Cairvio asks what sort of design you want before it draws the looks. Show what you like with a picture or a link, or brainstorm about it on the ideas board: what you keep there becomes one design. The first looks are more daring, and "Try it" lets you use them. The page of a part has "Brainstorm about this part" too.
  5. *Code or a program*: a new game says how it starts, from code or straight in Godot. Cairvio asks before it adds anything. A game can be made both ways, to play beside each other.
  6. *Real players*: let a real person play your game, and see where they stopped and what they said. For a Godot game, "Make a test version" makes one Windows file to send. Nothing is sent by itself.
  7. *Games*: Game map shows places, enemies and items from the game's own files. The Sounds page is a film strip of your scenes. The Godot plugin (1.6.0) checks old saves, translations, controllers, speed over time and rough 3D levels, and the new Steam plugin says what your store page and your finished game still miss. Shorts and ads also makes an ad or a trailer.
  8. *Your projects on every computer*: "Open another project" lists your GitHub too, once you connect it. Under Settings, Other computers, your boards and drawings can come along through a private place on your GitHub. That is off until you turn it on.
  9. *A Mac app* (macOS 13.5 or newer): make the file yourself on a Mac, with `npm install` and `npm run dmg` in the `app` folder. It has no paid signature, so the first time you choose "Open Anyway" under System Settings, Privacy & Security.
  10. *Sign in to Claude* with a button wherever Cairvio needs it.
  11. *Decisions*: every talk knows what you decided in the others, and the Architecture page lists it. `cairvio status` says where the work stands.
  12. *Faster checks*: a failed check of the usual tools names only what failed, with file and line (`cairvio gate --said tests` shows all of it). The stop points rarely start git anymore, and big projects are read faster.
  13. *True on the screen*: What's next no longer offers a first card that other work already did, Proof says "no proof yet" and not that nothing was tried, and a check that couldn't read something says "not checked".
  14. *Gone*: "Change Cairvio" and "Make it my Cairvio".
  **What may stop you after updating to 6.10.0 (and why):**
  - **Deleting ten files or more, or a whole table**: a Claude chat in the window asks you first. Other agents only do so when they ask for that command anyway. What tools make again, temporary files and what the agent just made itself don't count, and a script that deletes from the inside isn't seen.
  - **Your desktop, a program that starts by itself, or a page in your own browser**: when a command of a Claude chat in the window touches one of these, it asks you first.
  - **Sending what a try held back**: the agent tries your app in a hidden copy that saves and sends nothing. When it wants to send that with a command after all, a Claude chat asks you first.
  - **A review without a picked reviewer** no longer stops the work: a fresh copy of the agent that builds does it, and that uses your plan with that agent. Pick another one under Settings, Agents. Pi can't do that, so pick a reviewer there.
  - **Games in Godot, Unity and Unreal**: checks that can't read the game's code now say "off ... (not checked)" where they said "ok". Models, pictures and sounds without a licence entry are counted as not checked. Neither stops you.
  - **The button is called "Save it"** now, where it said "commit". "commit it" and "done" still work.
  - **Plugins you have already**: the new parts of Godot, Balance, and Shorts and ads come when you press "Renew" under Settings, Plugins. The plugin is off then, until you switch it on again in each project that uses it. Steam is new: add it there.
  After updating: first update the `cairvio` command itself, with the Windows installer or `npm install --global <tarball>`. Then run `cairvio update --to 6.10.0` in each project you want to upgrade.
- **6.9.0**: **Pull requests, a card of its own for each new ask, a wall for ideas, and pages for the characters, sounds and balance of your game.**
  1. *Pull requests*: choose under Settings, Code and cards, that finished work goes through a pull request on GitHub. Straight to main stays the default. An agent merges one only after your "merge it".
  2. *A new ask becomes a card (`app/`)*: something new you bring up in a talk gets a card with a talk of its own, and starts when what it needs is ready. In the bar on Godot, Cairvio asks first, and starts once your open game is on main.
  3. *The end of the work*: it is one box. The final check often already runs while you try the work, when your computer has room for it. The steps above the chat follow each new round, and a review or check that passed isn't done again while the change stays the same.
  4. *Models*: in a Claude chat, one agent builds each card. From your yes to the plan until the commit, the chat uses the model you set for that kind of work, unless you picked one for that chat yourself. Another installed agent can take over a chat, and each agent has its thinking levels.
  5. *Your project*: it says in three lines what it is, and agents hold new ideas against them. A closed session shows its pictures, its plan and what you said last.
  6. *Ideas*: throw them around on a wall and start a project from it, learn what players of games like yours say, and feel one idea in three playable ways.
  7. *Games*: the plugins Characters (with moves), Balance, and Music and sounds each bring a page. Do you have Music and sounds already? Update it under Settings, Plugins to get its page. Effects and materials of a Godot game can be kept on a shelf and used again; Balance is for Godot games too. You see what the agent does in Blender, Unity, Unreal and Godot.
  8. *Looks and films*: "Try a look" takes a photo or a screenshot, and the Shorts and ads plugin films your own web app.
  9. *Fewer steps*: looser rules and a new map can be accepted in Cairvio, without a terminal: it first shows what changes, and then you say yes. There are buttons for the next step under an answer. A button an agent made never counts as your yes.
  10. *Repairs*: a window that stopped opens again by itself, and a damaged list of projects comes back from a copy. Agents are told to test on a copy, not on what you typed in the app. What you typed while it was built is kept when the session closes.
  **What may stop you after updating to 6.9.0 (and why):**
  - **A yes in the same sentence as new work**, such as "fix the title, then commit", no longer counts. Say "commit it" once you have seen the result.
  - **Pull requests made by an agent**: opening one waits for your "push", and merging one for your "merge it". An agent can never approve one, or change how finished work gets on main. Do that in Settings or your own terminal.
  - **Projects that already work with pull requests**: finishing waits for "done" and "push", and putting it on main waits for "merge it". One of them alone was enough before.
  - **After five reviews of the same plan** Cairvio asks you whether it gets another one.
  - **Going back to 6.8.0**: don't change an ideas wall there. The older version throws away its pictures, what you kept and the concept.
  After updating: first update the `cairvio` command itself, with the Windows installer or `npm install --global <tarball>`. Then run `cairvio update --to 6.9.0` in each project you want to upgrade.
- **6.8.0**: **A first version from one sentence, your open app as something the agent can look at, Godot with Cairvio's bar on top, and one yes per plan.**
  1. *Making something new (`app/`)*: "Just build it" makes a first version from one sentence, to play with and build on. With "Plan it first", Cairvio can look up whether your idea is worth building. A new project can start from parts you already have in your others.
  2. *Story and Brand*: Story is a plugin with cards, choices and reading it as a player. Every project has a Brand page for names, logos, slogans and what is still free.
  3. *Your open app*: the agent looks at it to answer you, and tries things in a hidden copy that can't save or send. "Try a look" lays a whole style over it before anything changes. Draw and keep several views, open a window on one part, and try small working versions on a card.
  4. *Less to do*: one yes per plan. Small choices are made for you, and one press changes them. One list shows everything that waits for you, over all projects. Cards that fit side by side start together, and the side of a finished app closes by itself. The window says when it can't save its list of projects and sessions.
  5. *One long chat per piece of work*, and a model for each part of it. The ready lists also set "Harder work", so an older list shows "Fill it in for me".
  6. *Learning*: a correction you repeat becomes a rule after your yes, and a plugin that fits is offered.
  7. *Games*: "Open in Godot" puts Cairvio's bar on the real editor. It saves by itself and can be undone. Games in Unity and Unreal get their own checks and plugin. Your agent can make wind, water, rain, thunder and wood sounds, and at the end of a piece of work Cairvio has ideas for your game.
  8. *Together*: "Share" makes your app one page on claude.ai, after you looked at it and said yes. Agents of several projects take turns with heavy work.
  9. *Stop points (`src/`, `payload/`)*: they see more ways to remove guarded files, through another shell or a wildcard, and more ways to force a push. A change that only removes files is checked too.
  10. *How it works* opens on a map, and you come closer from there to one step with its code.
  **What may stop you after updating to 6.8.0 (and why):**
  - **Games in Unity, Unreal and Godot that you switch on or make with 6.8.0**: update Cairvio on every computer first. 6.7.0 and older stop on such a project with "unsupported language", and `cairvio setup --version` alone doesn't solve that. Godot projects you made earlier are fine.
  - **Forced pushes with `+branch`, `-fu` or `--mirror`, and taking the main branch away online**: an agent can't do these any more, also not after your yes. Do them in your own terminal.
  - **Removing another session's folder or the stop point files, through another shell or with a wildcard**: this went through before and is refused now. A commit or push between backticks waits for your word.
  - **A change that only removes files**: `cairvio gate` runs the type check and the tests on it, so a forgotten import fails there.
  After updating: first update the `cairvio` command itself, with the Windows installer or `npm install --global <tarball>`. Then run `cairvio update --to 6.8.0` in each project you want to upgrade.
- **6.7.0**: **Every step from the plan to your yes in one line, a page for each project, sessions you can close, and one list for who does what.**
  1. *A session (`app/`)*: one line shows every step, where it stands still and the button that solves it. What shows each promise, the checks and the review stand beside the talk. Finished work is tried out of sight in a clean app that can't change your data.
  2. *Fewer rounds*: each promise says when it must still hold, the other agent looks for mistakes before the hand-over, and they are repaired first. After Stop nothing starts until you say something.
  3. *Closing sessions*: a cross in the side list and "Close" in the session. A finished one leaves by itself after ten minutes, never with work that isn't committed. "Closed" and Search bring it back.
  4. *Your project*: it opens on a page of its own with how it looks now, what to go on with and what was made last. Switching projects no longer ends in Settings, and "Open the app" shows the work of this session.
  5. *Who does what*: one list in Settings for plan, design, build, review and small jobs, with ready lists for your subscriptions. The message box shows the model.
  6. *Cards in the chat*: an agent asks its questions on one card with buttons, and "Add to the board" keeps an idea for later.
  7. *Found in your projects*: Cairvio finds parts worth using again, and only Save makes a copy.
  8. *A project without a first commit*: it says so, and one press makes it. Keys and passwords stay out.
  9. *Games*: Cairvio installs Godot on Windows and shows what Godot is doing. A plugin that asks for your yes, like Godot before it starts a game, now reaches you. The AI player waits for a slow start and keeps its keys held.
  10. *Looks*: everything that loads or works moves in the colours of the logo.
  After updating: run `cairvio setup --version 6.7.0 --from <tarball>`, `cairvio update --to 6.7.0`, and `cairvio sync` in projects you want to upgrade.
- **6.6.0**: **Point and draw on your live app, the big choices first, and an agent that asks for the plugin it misses.**
  1. *Your app beside the chat (`app/`)*: drag the line between the two. "Point" stands in the message box too, and "Draw" draws on the live app itself; the Studio is a button beside it. Menus no longer open under the app.
  2. *Choices that are hard to undo*: before a project is made, Cairvio asks the one to three that matter, and keeps them with their why under Architecture. `cairvio arch --choices` lists them.
  3. *Plugins*: an agent uses what is there first, and asks for one when it is stuck. Your yes switches it on for that project only.
  4. *Going on by itself*: the time a session goes on can't get lost anymore, and has a Stop. A helper that keeps making the same mistake is stopped too.
  5. *Saving on Windows*: projects and sessions are saved also when Windows holds the file for a moment, and app files are made again from PowerShell 7.
  6. *Games*: a Godot game becomes one Windows program (`.exe`) with one command, without the full download of Godot's parts.
  After updating: run `cairvio setup --version 6.6.0 --from <tarball>`, `cairvio update --to 6.6.0`, and `cairvio sync` in projects you want to upgrade.
- **6.5.0**: **The agent answers while it works, stop points in PowerShell, game tools, and a bin for projects.**
  1. *Talking to the agent (`app/`)*: it answers a message during its work and then goes on, and the page says when it read you and what it does now. Pictures and files go along with your words. The page keeps the history of what you asked, and finished sessions go to sleep by themselves.
  2. *Stop points in PowerShell (`src/`, `payload/`)*: a commit or a push that Claude Code runs through its PowerShell tool on Windows waits for your word too. A project gets this with `cairvio update`, a computer with `cairvio computer`.
  3. *Games*: a project in Godot starts, opens and finishes like any other. Free tools for Blender, Godot, Unity, Unreal, levels and music are ready to add, and an agent can play a Godot game and find what makes it slow.
  4. *Plugins per project (`src/plugins.mjs`)*: one you switch on is for that project. "All projects" is a second step, and what was on stays on where it was.
  5. *Projects*: repos that belong together show as one group. `cairvio code` sets where the code and the cards live. A project can be thrown away, with an undo and a bin.
  6. *Localhost apps (`cairvio session --rest`)*: an app that Cairvio or Claude started closes after three unused hours, and opens again at the same address.
  7. *Agents*: Claude, Codex, OpenCode, Antigravity or Pi, and a model of your own. `cairvio parts` keeps parts of apps to use again, and each handed-over change gets a proof page.
  8. *Repairs*: two commands at the same moment wait for each other on Windows, a finish no longer opens the app for a change of only texts or tests in a prototype, and `cairvio gate --stops` says what each check stopped.
  **What may stop you after updating to 6.5.0 (and why):**
  - **Commits and pushes in PowerShell**: they went through without your word before, and now they wait for it.
  After updating: run `cairvio setup --version 6.5.0 --from <tarball>`, `cairvio update --to 6.5.0`, `cairvio computer` once, and `cairvio sync` in projects you want to upgrade.
- **6.4.0**: **Cairvio as a program for Windows, one Cairvio folder in your project, your cards on your own computer, and plugins.**
  1. *The Cairvio window (`app/`)*: an installer for Windows that brings the `cairvio` command, the stop points and, when they are missing, Git and Node.js. Pick a card and follow it from plan to done, draw screens, see your app on your phone, and back up what git doesn't keep.
  2. *Agent files once on the computer (`src/computer.mjs`)*: `cairvio computer` puts the stop points and skills in each agent's own folder, and `"agentFiles": "computer"` in `cairvio.json` keeps them out of the project. Your own steps for the skills can stand in `.cairvio/project/`, and `"map": { "out": false }` keeps no `docs/MAP.md`; `cairvio map --find` makes the map when you ask.
  3. *Use what you already use (`src/uses.mjs`, `src/services.mjs`)*: `init` asks where your cards are, which agents you use and where the checks run. Cairvio's own board keeps the cards on this computer, without an account or network; GitHub stays a choice.
  4. *Plugins*: a folder with your own skills and tools that you add and switch on. A plugin can't loosen the stop points or the gate.
  5. *Stricter protections*: the stop points know a hook folder that is moved or removed, other spellings of a session folder, and the `cairvio` command itself; they start faster. The gate sees a check that was swapped for nothing, and a test or a type error that is left out.
  6. *Node.js 24 is enough*; a plain JavaScript project can run its checks right after switching on; type checks are found in more kinds of project; the browser checks draw maps on GitHub.
  **What may start failing after updating to 6.4.0 (and why):**
  - **`gate`**: a test or type error that was left out of the checks, or a check command that does nothing, now fails.
  - **`map --check`**: with `"map": { "out": false }`, a `docs/MAP.md` that is still there has to be deleted.
  After updating: run `cairvio setup --version 6.4.0 --from <tarball>`, `cairvio update --to 6.4.0`, and `cairvio sync` in projects you want to upgrade.
- **6.3.0**: **Restore standalone Cairvio gate protections, test picking, browser checks, starter setups, and guard rails.**
  1. *Gate accept commands & loosened checks (`bin/cairvio.mjs`, `src/commands.mjs`, `payload/workflow/tools/gate.mjs`, `lib/policy.mjs`, `stop-shell.mjs`)*: Accepts `--update-baseline`, `--ok-loosened`, `--unrecorded`, `--allow-growth "<reason>"`, and `--take <parts>`; shares `unacceptedLoosenings()` between `gate` and `--ok-loosened` (including new baseline sections); names `cairvio gate --ok-loosened` in failure text; and blocks `--ok-loosened` from agents in the stop-point hook.
  2. *Full project settings & orphaned baseline detection (`src/project-settings.mjs`, `src/project.mjs`, `src/config.mjs`, `src/runtime.mjs`, `schemas/project.schema.json`, `lib/loosened.mjs`)*: Restores all project settings tools still read (`ratchets`, `naming`, `seams`, `shapes`, `functions`, `untested`, `width`, `copies`, `quality`, `starts`, `performance`, `testSeconds`, `testsNaming`, `ui`, `scope`, `data`, etc.) from one shared list tested against the schema, and fails both `gate` and `doctor` if `.cairvio/baseline.json` records counted rules or a module map missing from settings.
  3. *Browser startup checks (`src/runtime.mjs`, `src/tool.mjs`, `payload/workflow/tools/starts.mjs`, `gate.mjs`)*: Enables `starts`, `speed`, and `style drift` when the `ui` module is enabled, sets `process.argv[1]` before importing gate helpers in `src/tool.mjs`, fails `starts` when critical walks exist with no start command, and prints `"the app opens on ..."` in gate output.
  4. *Reachable test picking (`src/runtime.mjs`, `src/lifecycle.mjs`, `src/preview.mjs`, `payload/workflow/tools/gate.mjs`, `lib/reviewstate.mjs`)*: Adds optional `commands.testFiles` (auto-set by `init`/`new` for Node's test runner), stops forcing `--all` on every gate run, routes `gate --list` through the gate's own selection, and keeps `cairvio review` from accepting a partial gate in `pilot`/`production`.
  5. *Update, CI, starters, guides, rules, guard rails, AI retry, and kit self-tests*: `cairvio update` runs `sync` with the new runtime, rolls back on failure, stops on hand-edited managed blocks, and merges backups for one-step `cairvio restore`; `cairvio init --ci` generates a pinned, checksum-verified workflow covering npm and Python; TypeScript and Python starters pass out of the box; `payload/docs` and `starter/docs` are packed and readable via `cairvio skill guide` / `cairvio skill template spec`; non-Claude agents write rules to `AGENTS.md` (with `CLAUDE.md` pointer when both are enabled); stop-points protect hook files and refuse `eject`/`restore` from agents; the AI wrapper uses `client.messages.create` and bills tokens on every failed parse; and `usage`, `config show`, `init`, `pack-cairvio`, `.gitignore`, and `selftest` are fixed.
  **Gates that may start failing after updating to 6.3.0 (and why):**
  - **`loosened` and `doctor`**: Fail if `.cairvio/baseline.json` records ratchets, seams, shapes, quality, or a module map that `cairvio.json` / `.cairvio/arch-modules.json` no longer contains (restore the missing rules, or accept intentional removals with `cairvio gate --ok-loosened` in your own terminal).
  - **`starts`, `speed`, and `style drift` (with `ui` module)**: Previously disabled or no-oped in standalone mode; they now execute for real and fail on missing assets, broken critical walks, or critical walks with no start command.
  - **`review` (in `pilot` / `production` phases with `commands.testFiles`)**: A plain `cairvio gate` now runs only reached tests, so `cairvio review` requires `cairvio gate --all` or `cairvio gate --ship`.
  - **`update` / `sync --check`**: `cairvio update` now refuses to overwrite hand-edited managed blocks in `.gitignore`, `CLAUDE.md`, or `AGENTS.md`.
  After updating: run `cairvio update --to 6.3.0` (from 6.2.6, also run `cairvio sync` once after updating).
- **6.2.6**: **Opus 5.6 workflow tuning, Anthropic schema retry billing, and Claude 5.6 / Fable 5.2 guidance.**
  1. *Testing cap, independent verification, and narrow review reads (`starter/CLAUDE.md`, `src/glue.mjs`, `payload/.claude/skills/build/SKILL.md`, `payload/workflow/tools/lib/reviewer.mjs`)*: Caps redundant test re-runs and benchmarks (run affected tests once per edit, `gate` once at the end; check deeper only for hard-to-reproduce bugs or risky changes), adds an agent-claim verification rule that keeps approved plans, stop-points, and evidenced review blockers binding, and adds narrow-search guidance for read-only reviews.
  2. *Anthropic structured-output retry with accurate token accounting (`modules/ai/starter/src/server/ai.ts`, `modules/ai/starter/tests/ai.test.ts`)*: Retries `stop_reason === 'schema_enforcement_failed'` inside `callModel` while accumulating and settling billed input/output tokens across every attempt so retries cannot bypass spending caps.
  3. *Claude 5.6 & Fable 5.2 model docs and tier mapping (`MODELS.md`, `TOKENS.md`, `spec.md`, `lib/agents.mjs`)*: Documents canonical `claude-opus-5-6`, `claude-sonnet-5-6`, `claude-fable-5-2`, and `claude-haiku-5-5` roles with medium-effort Opus 5.6 defaults and cross-family review guidance, and maps `fable` to the `plan` tier.
  After updating: run `cairvio setup --version 6.2.6 --from <tarball>`, `cairvio update --to 6.2.6`, and `cairvio sync` in projects you want to upgrade.
- **6.2.5**: **Loop and review token accounting and automated prompt trimming.**
  1. *Loop, review, and session cost token accounting (`lib/buildrunner.mjs`, `tools/build-loop.mjs`, `lib/host-opencode.mjs`, `lib/buildstate.mjs`, `lib/reviewer.mjs`, `lib/reviewstate.mjs`, `tools/sessioncost.mjs`, `lib/sessioncost.mjs`, `lib/sessionfiles.mjs`)*: Normalizes and aggregates token counts (including OpenCode `part.tokens` and nested cache counters), `promptChars`, and measured/unmeasured call counts across initial builds, repairs, escalations, and reviews; mirrors sanitized usage events into the shared git common directory so they survive worktree removal; tracks unclassified totals without misbilling and marks `build:loop` as used for `--unused`.
  2. *Automated review and repair prompt trimming (`lib/reviewer.mjs`, `lib/buildrunner.mjs`, `lib/buildtasks.mjs`, `payload/.claude/skills/build/try-it.md`)*: Switches inline review diffs from `--unified=8` to `--unified=3`, excludes lockfile noise for tool-capable reviewers while scanning full base-to-tree diffs locally for secrets (including nested lockfiles and non-ASCII paths), uses incremental re-review diffs when scope is unchanged and the reviewer has tools (preserving full diffs for tool-less `pi`), filters unrelated file bullets out of targeted repair prompts, and shrinks `build/try-it.md` by ~3.7 KB.
  After updating: run `cairvio setup --version 6.2.5 --from <tarball>` and `cairvio update --to 6.2.5` in projects you want to upgrade.
- **6.2.4**: **Standalone skill command rendering, lean planning reads, plain-English owner replies, and CLI `--` tolerance.**
  1. *Standalone skill/guide rendering and CLI `--` tolerance (`src/skills.mjs`, `src/commands.mjs`, `tests/skill-render.test.mjs`)*: Rewrites legacy 5.x `npm run`, `node workflow/scripts/*`, `node workflow/tools/*`, `workflow/levels.json`, `workflow/names.json`, `workflow/guides/*.md`, and `.claude/skills/*` references inside `cairvio skill show` and `cairvio skill guide` into standalone Cairvio 6.x commands while preserving project npm scripts; `resolveCommand()` now tolerates redundant npm-style leading `--` separators.
  2. *Lean planning reads and subagent discipline (`/work`, `/spec`)*: Guides planning to start from `git grep -l` / `docs/MAP.md`, read only decision-shaping files (never dumping truncated search outputs or whole-repo inventories), and wait on narrowly scoped research subagents without duplicating reads, polling status, or killing them mid-run.
  3. *Plain-English owner replies and script-size cleanup (`src/glue.mjs`, `WORDS.md`, `starter/CLAUDE.md`, `/work`, `/spec`, `/review`, `try-it.md`, `session-list.mjs`, `scripts/quality/decision-review.mjs`)*: Tightens `plain` reply rules across managed instructions and skills to keep file paths, symbols, flags, and check lists in saved GitHub plans (or `"details"`), and splits `session-list.mjs` and `scripts/quality/decision-review.mjs` to keep scripts under the 400-line limit.
  After updating: run `cairvio setup --version 6.2.4 --from <tarball>` and `cairvio update --to 6.2.4` in projects you want to upgrade.
- **6.2.3**: **Close final three decision-review edge cases (revision isolation, buildrunner verdict sanitization, and mid-body `**Touches:**`).**
  1. *Revision isolation (`lib/history-session.mjs`, `lib/history-decisions.mjs`, `lib/history-store.mjs`)*: Excludes approved session-local decisions from earlier revisions out of `effectiveDecisions` after adopting a newer plan, and rejects superseding obsolete session-local replacements from prior revisions inside write transactions (while keeping stale pending proposals visible to reject).
  2. *Legacy verdict sanitization (`lib/buildrunner.mjs`)*: Wraps returned review entries in `sanitizeReviewEntryForOutput()` so pre-6.2.2 `linkedProposalStatement` values cannot leak through `build:loop --json`.
  3. *Mid-body `**Touches:**` unwrapping (`lib/reviewcontext.mjs`)*: Extracts paths from mid-body `**Touches:**` lines without stripping prose when `savePlan()` omitted a trailing footer, preventing false-positive reconciliation stops while still catching mid-body path drift.
  After updating: run `cairvio setup --version 6.2.3 --from <tarball>` and `cairvio update --to 6.2.3` in projects you want to upgrade.
- **6.2.2**: **Close seven remaining adversarial decision-review findings (PR identity, live plan drift, transactional revision validation, privacy, holds, unclear reviews, and draft scope).**
  1. *Tracked PR identity (`lib/history-session.mjs`, `session-pr.mjs`, `lib/reviewstate.mjs`)*: Detects durable tracked sessions in SQLite by PR URL or active topic even if `branch.<topic>.kitSessionId` is deleted or swapped, blocking open PR merges and readiness checks instead of falling back to legacy card-only checks.
  2. *Live plan drift, transactional revision validation, and privacy (`lib/reviewcontext.mjs`, `lib/history-decisions.mjs`, `lib/history-store.mjs`, `lib/reviewer.mjs`, `lib/reviewstate.mjs`, `tools/review.mjs`)*: Compares live GitHub board plans (prose and declared paths) against active local revisions even before local capture; stamps and validates active adopted revisions inside SQLite write transactions so stale pre-adoption proposals cannot be approved; strips private proposal text (`linkedProposalStatement`, raw fallback statements/reasons) from verdicts, legacy `workflow-review.json` files, and card-only fallback summaries.
  3. *Build-loop holds, unclear assessments, and draft scope (`lib/buildrunner.mjs`, `tools/build-loop.mjs`, `lib/history-diff.mjs`, `lib/history-render.mjs`)*: Requires explicit `--ack-hold <holdId>` to clear failed-proposal/malformed-report holds and passes live review keys so dirty reviewer findings stay blocking; suppresses clean headlines when any assessment is `unclear` or evidence is incomplete; excludes unapproved draft card paths and amendment-only paths from approved scope baselines.
  After updating: run `cairvio setup --version 6.2.2 --from <tarball>` and `cairvio update --to 6.2.2` in projects you want to upgrade.
- **6.2.1**: **Hardening fixes for decision review, PR merge gating, session isolation, privacy, and recovery.**
  1. *PR merge guard (`session-pr.mjs`, `lib/reviewstate.mjs`)*: Open PR merges now require the verified local session worktree (same repo, branch, session, clean working tree, matching PR head and tree) and pass `requireReview()` before calling `gh pr merge`, while preserving already-merged recovery.
  2. *Session-scoped decisions, privacy, and explicit plan adoption (`lib/history-store.mjs`, `lib/history-decisions.mjs`, `lib/history-session.mjs`, `lib/reviewcontext.mjs`, `lib/history-render.mjs`, `board.mjs --plan-adopt`)*: Local decision replacements stay scoped to their session without mutating sibling baselines, concurrent supersession races are rejected in-transaction, private local statements/reasons stay out of external reviewer prompts and default handover output, newer approved board plans require explicit `cairvio board --plan-adopt` reconciliation, and combined multi-card sessions compare scope against the union of all active cards' approved paths.
  3. *Freshness, atomic evidence recovery, repair limits, and build-loop gating (`lib/reviewer.mjs`, `lib/reviewstate.mjs`, `lib/history-diff.mjs`, `lib/buildrunner.mjs`, `tools/build-loop.mjs`)*: Rejects `supported` assessments without a valid file location, suppresses stale/dirty clean summaries, persists `pendingEvidence` atomically with frozen event/revision IDs and flushes before reuse without re-running review, preserves spent repair counts across scope changes, and blocks `build:loop --resume` and cached passes until unresolved owner decisions are decided.
  After updating: run `cairvio setup --version 6.2.1 --from <tarball>` and `cairvio update --to 6.2.1` in projects you want to upgrade.
- **6.2.0**: **Decision-change capture, independent review assessment, handover gating, and `agy` reviewer fix.**
  1. *Departure capture & partitioned session view (`lib/history-decisions.mjs`, `lib/history-session.mjs`, `board.mjs --decision`, `lib/buildrunner.mjs`, `lib/host-opencode.mjs`, `lib/host-pi.mjs`, `/work`, `/spec`, `/build`)*: Adds retry-safe `proposeDecision` / `resolveDecision` helpers distinguishing material `departure` proposals from optional `idea` suggestions, private JSON input channels (`--input-file` / `--stdin`) and `--location` support on `cairvio board --decision`, structured `cairvio-decision-report` capture for automated OpenCode/Pi build loops, and per-card partitioned session views (`cardViews` / `sessionLevel`) fixing multi-card first-card assumptions.
  2. *Independent review decision assessment & `agy` fix (`lib/reviewcontext.mjs`, `lib/reviewer.mjs`, `lib/reviewstate.mjs`, `tools/review.mjs`, `/review`)*: Passes reviewable approved decisions with stable references (`D1`, `D2`, …) to the independent reviewer while withholding builder proposals and private local amendments; validates bounded `decisionAssessment` results against the reviewed Git tree; shares freshness re-checks, owner-finding enforcement, and SQLite evidence capture across `cairvio review` and `build:loop`; fixes `agy` reviewer invocation (`--sandbox --disable-slash-commands` instead of `--mode plan`) so non-interactive reviews print JSON cleanly.
  3. *Handover summary, readiness gates, and resolution flow (`lib/history-diff.mjs`, `lib/history-render.mjs`, `lib/reviewstate.mjs`, `try-it.md`)*: Renders a compact ≤100-char decision summary (one clean line when unchanged, concrete owner question and copy-pasteable approve/reject commands when disputed) at handover, direct finish, PR completion, and early review stops; holds cards out of *Waiting for your check* until unresolved material departures are resolved; allows fresh `recheck` after explicit owner resolution while preserving repair limits and unrelated blockers.
  After updating: run `cairvio setup --version 6.2.0 --from <tarball>` and `cairvio update --to 6.2.0` in projects you want to upgrade; existing repos pinned to `6.1.0` keep working unchanged.
- **6.1.0**: **Local plan history, durable decision ledger, cross-session links, product decision graph, and local export/restore.**
  1. *Local plan history and offline review (`cairvio history`, `lib/history-id.mjs`, `history-plan.mjs`, `history-store.mjs`, `history-capture.mjs`, `history-session.mjs`, `history-diff.mjs`, `history-render.mjs`, `history-finish.mjs`)*: Stores immutable local plan revisions, workflow-recorded approvals, private local amendments (`cairvio board --plan-amend`), durable session IDs, pre-check gate/review evidence, and verified direct/PR/partial/dropped delivery outcomes in `<CAIRVIO_HOME>/projects/<project-id>/history.sqlite` using built-in `node:sqlite`. Works offline across languages, across linked worktrees and subprojects, and survives worktree cleanup without adding files to your repository.
  2. *Durable decision ledger and plan convention (`lib/history-decisions.mjs`, `board.mjs --decision`, `/work`, `/spec`)*: Automatically extracts explicit `## Decisions` (`- Choice — reason`) and inline decision markers from saved plans, amendments, and working specs, keeping pending `agent_suggestion` entries strictly distinct from `workflow_recorded` approvals. Adds offline local CLI actions (`cairvio board --decision <card> --propose | --approve | --reject | --supersedes`).
  3. *Cross-session decision links and stale assumption detection (`board.mjs --decision --link`, `history-diff.mjs`)*: Connects decisions across sessions with `assumes`, `depends_on`, or `related`, flags explicitly linked stale assumptions when referenced decisions are rejected or superseded (including transitive chains), and reports concurrent shared-file overlaps as advisory pointers only.
  4. *Product decision graph, checksummed export/restore, and benchmark (`cairvio history --graph | --export | --restore`, `lib/history-graph.mjs`, `history-transfer.mjs`, `history-benchmark.mjs`)*: Adds text and JSON Before/After product decision views, atomic SHA-256 checksummed local backup/restore, and a deterministic benchmark harness across unseen ground-truth changes and benign refactors.
  5. *Standalone runtime polish (`src/runtime.mjs`, `gate.mjs`, `review.mjs`, `pilot.mjs`, `models.mjs`, `lib/buildchecks.mjs`, `lib/sessionclaims.mjs`, `lib/shippass.mjs`)*: Fixes per-worktree gate pass keys, `.cairvio/specs` and `.cairvio/levels.json` resolution in linked worktrees, user model config loading in standalone `review`/`models`, and standalone CLI dispatch for built-in checks in `build:loop`.
  After updating: run `cairvio setup --version 6.1.0 --from <tarball>` and `cairvio update --to 6.1.0` in projects you want to upgrade; existing repos pinned to `6.0.0` keep working unchanged.
- **6.0.0**: **Cairvio standalone CLI, exact per-project version pins, layered config, modular runtime, and safe 5.x adoption.**
  1. *Standalone CLI and exact version pinning (`bin/cairvio.mjs`, `src/versions.mjs`, `src/setup.mjs`, `src/update.mjs`, `scripts/pack-cairvio.mjs`)*: Install Cairvio once per machine (`cairvio setup [--from PATH]`) and pin an exact `X.Y.Z` release in each repository's `cairvio.json`. Multiple repositories on the same machine can pin different versions simultaneously; Cairvio never silently substitutes `latest`. Packed distributions (`npm run pack:cairvio`) exclude internal tests, `install.mjs`, and `migrations/`.
  2. *Layered configuration and owner controls (`defaults/config.json`, `schemas/*.schema.json`, `src/config.mjs`, `src/config-cli.mjs`)*: Splits settings into personal (`~/.cairvio/config.json`), shared project (`cairvio.json`), and owner-only (`.cairvio/levels.json`) scopes with schema validation, file/key/line errors, provenance (`cairvio config explain`), secret redaction, and agent-environment write protection.
  3. *Shared planning, atomic backup, and recovery (`src/engine.mjs`, `src/restore-cli.mjs`)*: All mutating commands (`init`, `new`, `sync`, `update`, `module`, `adopt`, `eject`) validate destinations (including symlinks), lock the worktree, persist a pre-write recovery backup outside the repo, and support `cairvio restore` (even without a valid `cairvio.json`) with later-edit conflict detection.
  4. *Multi-agent integrations without duplicating skills (`src/integrations/*.mjs`, `src/skills.mjs`, `src/glue.mjs`, `src/lifecycle.mjs`)*: Serves skills and guides directly from the pinned runtime (`cairvio skill list|show|guides|guide`), manages hooks and `.gitignore` blocks deterministically via `.cairvio/glue.json` and `cairvio sync --check` (wired into `gate`, `doctor`, and CI), and adds `cairvio init` (TS, Python, Go, Rust), `cairvio new` (TS, Python), and `cairvio eject`.
  5. *Package-owned modules and safe 5.x migration (`src/modules.mjs`, `src/module-loader.mjs`, `src/adopt.mjs`, `docs/CAIRVIO-GUIDE.md`)*: `cairvio module list|add|remove|run` keeps module runtime tools, checks, skills, and guides in the package and makes starter templates opt-in via `--scaffold`. `cairvio adopt [--dry-run | --apply] [--update-home]` migrates 5.x installs safely, moving baselines and waiting specs into `.cairvio/`, deleting only hash-verified unchanged machinery, preserving user edits/hooks/scripts, and rolling back automatically on failure.
  After updating: new repos run `cairvio init` or `cairvio new`; existing 5.x repos can stay on the 5.x maintenance installer or migrate safely with `cairvio adopt --dry-run` then `cairvio adopt --apply`.
- **5.6.0**: **`/models` setup skill and clearer model/build-loop documentation.**
  1. *`/models` skill (`.claude/skills/models/SKILL.md`)*: asks the owner questions and writes `workflow/config/models.json` — roles, host bindings for OpenCode, Pi, Codex and review CLIs, switchable profiles, local budgets, retry and decomposition — validates with `npm run models` and `npm run doctor`, and reminds to run `npm run harness`; rerun it any time to change settings without editing JSON. Offered from the starter rules and the GUIDE.
  2. *Documentation (`MODELS.md`, `GUIDE.md`, `README.md`)*: complete local model example, recommended settings by context size, full automatic decomposition behavior/defaults/limits, resume and checkpoint details, required configuration fields, and accurate shared difficult-retry budget wording.
  3. *Review fixes (`buildrunner.mjs`, `buildtasks.mjs`)*: a truncated decomposed task resumes as a counted repair of the same task instead of failing `task-budget`; profile-switch remote confirmation detects remote roles reached through `opposite` or fallbacks; plan bullets without backticks are accepted as file paths alongside backticked paths.
  After updating: no required change; existing projects receive `/models` on update. Run it to configure model settings, then `npm run harness` and start a fresh session.
- **5.5.0**: **Configurable model profiles, local/subscription/Pi hosts, and a targeted build loop.**
  1. *Profiles and routing (`workflow/config/models.json`, `lib/modelconfig.mjs`, `lib/modelroute.mjs`, `models.mjs`, `MODELS.md`)*: optional `profiles`, `defaultProfile`, `retry` and `localCoding` settings; legacy single-role configs keep working. Preview every profile offline with `npm run models -- profiles [--json]`, choose one per run with `--profile <name>`, or set `defaultProfile`. Roles can name hosts explicitly (`agent`, `opencode`, `pi`, `codex`) and configure local effort/output caps, timeouts, context limits, availability, fallbacks and host variants; local roles obey configured effort ceilings and difficult-retry budgets. `doctor` validates the active profile and reports disabled profiles; `session.mjs --spawn --task <skill> --profile <name>` resolves through the same effective config.
  2. *Host adapters and provider registration (`lib/host-opencode.mjs`, `lib/host-pi.mjs`, `lib/pi-budget.mjs`, `lib/reviewer.mjs`, `session-adopt.mjs`)*: OpenCode and Pi adapters dispatch fresh non-interactive runs with explicit model/variant, private prompt transport, bounded output caps, timeout cancellation and sanitized event logs; providers stay in the host's private configuration. Independent review resolves Pi/OpenCode hosts and variants, honours role timeouts, excludes every writer model (including aliases, fallback and test-only writers), and fails closed when independence cannot be established.
  3. *Targeted build loop (`npm run build:loop -- <card>`, `tools/build-loop.mjs`, `lib/buildrunner.mjs`, `buildchecks.mjs`, `buildpolicy.mjs`, `buildrepair.mjs`, `buildstate.mjs`, `buildtasks.mjs`, `/build`, `/work`, `MODELS.md`)*: opt-in when `retry.enabled` is true. Requires an approved plan and a clean green baseline (path-triggered checks included), validates typecheck, tests, checks and gate, repairs only the smallest implicated scope (one production file or one named generated test with production bytes frozen; rejects weakened assertions and out-of-span edits), allows one compiler correction within its sublimit, runs fresh independent review of the exact passing candidate, and stops for owner verification before commit, push or ship. Supports `--dry-run`, `--json`, bounded decomposed tasks with resumable state and sanitized events in private Git storage, profile switching on `--resume` that can only tighten budget and requires `--confirm-remote` for new remote roles, and refuses local-to-cloud fallback.
  4. *OpenCode chat model (`tools/harness.mjs`, `lib/harness.mjs`, `config-defaults.json`, `starter/workflow/config.json`, `starter/CLAUDE.md`)*: generated commands inherit the chat model by default (`harness.opencode.useChatModel: false` pins command models from `models.json`); the `work` command reads its skill directly and skips the initial model lookup.
  After updating: existing projects keep working with no required change. Run `npm run harness` and start a fresh session if you use OpenCode; run `npm run models -- profiles` or `npm run doctor` after adding profiles or host bindings.
- **5.4.1**: **Independent review follows `workflow/config/models.json`.**
  1. *Configured review model and agent (`lib/reviewer.mjs`, `review.mjs`, `/build`, `/ship`, `MODELS.md`)*: `review.mjs --run [builder]` resolves the review role, model, effort and agent from `workflow/config/models.json` (including `overrides.independentReview` and `opposite` when a builder is given) and launches the matching CLI: Codex, Claude, Antigravity (`agy`), or OpenCode. The model config drives the reviewer instead of forcing Codex or Claude.
  2. *Agent-specific invocation*: Codex gets its model and reasoning effort, Claude its model and effort, Antigravity reads the full review input from a temporary prompt file in plan mode, and OpenCode uses its configured `opencode` provider/model with the effort variant.
  After updating: nothing required; reviews use whatever `workflow/config/models.json` selects.
- **5.4.0**: **Independent pre-handover review, bounded repairs, and quality tracking across shipments.**
  1. *Independent review before handover and ship (`workflow/tools/review.mjs`, `lib/reviewer.mjs`, `lib/reviewstate.mjs`, `lib/reviewcontext.mjs`, `/build`, `/work`, `/ship`)*: Runs a fresh read-only Codex or Claude session on the gated change (including untracked files, base and approved plan), validates evidence for requirements, architecture, maintainability, edge cases, tests and uncertainty (plus security when triggered), sends confirmed blockers back for at most two repair rounds with independent rechecks, and stops for owner decisions or missing evidence. The pass is tied to the exact tree, base, plan and policy; handover, finish and PR merge enforce it.
  2. *Functional review triggers (`lib/reviewdue.mjs`, `gate.mjs`, `lib/config.mjs`, `/review`)*: Functional code, tests, configuration, assets, workflow/shared paths and configured `review.shared` paths require review; ordinary prose and styles may skip unless another trigger applies. Cached gate passes recompute review advice from the current board plan.
  3. *Quality trends (`lib/qualitytrends.mjs`, `health.mjs`, `retro.mjs`, `/next`, `/spec`)*: `npm run health` records structural snapshots and shows persistent rises in copies, long functions, optional fields, seams, cycles and boundaries plus repeated architecture findings by area; `/retro`, `/next` and `/spec` surface the same leads.
  4. *25-card pilot (`pilot.mjs`, `shipped.mjs`, `session.mjs`, `session-pr.mjs`, `/ship`)*: Shipment records keep review metrics; landing a 25th distinct completed card writes a one-time comparison report in the clone's Git metadata, matching earlier shipments by type, effort and follow-up fix overlap with its limits.
  After updating: nothing required. Required reviews need an authorized Codex or Claude CLI.
- **5.3.2**: **Skip `renovate-pins.test.ts` when no Docker-pinned tools are installed.**
  1. *Lean/solo `test:kit` fix (`workflow/tests/renovate-pins.test.ts`)*: Skips cleanly when `renovate.json` is present but none of the optional Docker-pinned tool scripts (`infracheck.mjs`, `infraplan.mjs`, `load.mjs`, `secops.mjs`) or `// renovate: docker` pins are installed, while keeping the `pins > 0` check whenever they are present.
  After updating: nothing required.
- **5.3.1**: **Auto-wire the live UI loop into `session --serve`, `/ui`, and standalone `npm run ui:loop`.**
  1. *Automatic UI loop in `session.mjs --serve` (`session-live.mjs`, `session-stop.mjs`, `/ui`)*: When the `ui` module is installed, `session.mjs --serve <topic>` automatically starts the loopback `ui-loop` proxy alongside the dev server (skip with `--no-ui-loop`), verifies session ownership (`cwd` + normalized `target`), opens the proxied URL in Orca, and stops it cleanly on `--finish`/`--remove`.
  2. *Zero-ceremony `npm run ui:loop` (`workflow/scripts/ui-loop-launch.mjs`, `ui-loop.mjs`)*: Automatically reads `PORT` from `.env` (supporting quotes and inline comments), auto-creates or reuses a marked `ui-loop` session worktree when launched on `main` (skip with `--no-worktree`, `--allow-main`, or explicit `--target`), and auto-starts `npm run dev` for loopback targets when nothing is listening yet (skip with `--no-dev`).
  After updating: nothing required — `session.mjs --serve` and `npm run ui:loop` pick up the new behaviour automatically.
- **5.3.0**: **Live UI loop (`npm run ui:loop`) in the `ui` module.**
  1. *Zero-coupling reverse proxy & CSS hot-swap (`workflow/scripts/ui-loop.mjs`)*: Plain Node ESM HTTP/WebSocket proxy (`--target`, `--port`, `--agent`, `--model`, `--no-worker`) that preserves Vite/dev HMR (including TLS upstreams), injects `/__kit/overlay.js` into HTML responses, enforces same-origin JSON checks on `/__kit/*` mutations, and pushes SSE signals to hot-swap watched stylesheets (`ui.cssWatch`) in place without reloading the page.
  2. *Shadow DOM element-picker overlay (`workflow/scripts/ui-loop-overlay.mjs`)*: Floating pill + `Alt+Shift+P` toggle with an element picker (selector, tag/classes, trimmed HTML, bounding box, computed styles, viewport, URL, recent console errors, and optional `window.__kitContext?.()`), live queue status, and one-click Revert last / Revert to before #N.
  3. *Automatic one-by-one worker & instant git revert (`workflow/scripts/ui-loop-queue.mjs`)*: Stores the queue untracked in the worktree's git dir, refuses edits on `main` by default, enforces `ui.paths` guardrails (rolling back any out-of-scope edits and marking `needs-card`), runs an automatic FIFO worker with warm session reuse (`agy` with fast Gemini default, plus `gemini`/`codex`/`opencode`/`claude`), and snapshots/restores changed UI files via `git write-tree` without polluting `git log`.
  After updating: `npm run ui:loop` is added automatically for projects with the `ui` module (`ui.paths` defaults to `["src/web/**", "index.html"]` and `ui.cssWatch` to `["src/web/css/**"]`).
- **5.2.5**: **Fix `verify --plan` on sensitive paths and guard `testPaths.heavy` in `gate.mjs`.**
  1. *Sensitive-path matching in `workflow/tools/verify.mjs`*: Passes `matchesAny` as the 3rd argument to `sensitiveFiles(...)` so `npm run verify -- --plan` no longer throws `TypeError: matches is not a function` in repos with `config.sensitive.paths` configured.
  2. *Guard `testPaths.heavy` in `workflow/tools/gate.mjs`*: Handles projects with a customized `testrun.mjs` that omit `testPaths.heavy`.
  After updating: nothing required.
- **5.2.4**: **Protect smoke test oracles, isolate sibling worktrees, serialize heavy gate runs, and add zero-token eval diagnostics.**
  1. *Oracle & waiver protection (`lib/loosened.mjs`, `lib/policy.mjs`, `gate.mjs`, `stop-points.mjs`)*: The gate's `loosened` check now flags deleted `tests/smoke/*.json` walks, `critical` turned off, or reduced step counts unless owner-accepted via `--ok-loosened`. `stop-points.mjs` blocks `gh pr edit --add-label` for bypass/waiver labels (`*-ok`, `skip-*`, `bypass-*`, `no-*`).
  2. *Sibling worktree isolation & heavy gate lock (`stop-points.mjs`, `lib/testrun.mjs`, `gate.mjs`)*: Agents inside a session worktree are blocked from editing or running mutating commands against sibling session worktrees. Local `typecheck` and `tests` serialize across parallel worktrees via `.git/workflow-heavy.lock` with dead-PID recovery.
  3. *Zero-token eval visibility (`scripts/quality/audit.mjs`, `modules/ai` `cases`)*: Offline `test:quality --audit` now warns on saturated (`>=0.95`) scenarios, repeated `0/N` or stuck points, and drops within binomial noise. In `modules/ai`, `npm run cases` supports optional `"split": "holdout"` and reports total/per-case spend from `createAi` with no extra model calls.
  After updating: nothing required.
- **5.2.3**: **Fix Linux CI headless Chrome flags and remaining selftest matrix variants.**
  1. *Linux CI headless Chrome (`workflow/scripts/browser.mjs`)*: Passes `--no-sandbox` and `--disable-dev-shm-usage` on Linux when `CI=true`/`1` so `starts.mjs` and browser checks start reliably on Ubuntu 24.04 CI runners.
  2. *Selftest matrix fixes*: Uses `realpathSync.native` in `tests/improvements.test.mjs` for Windows 8.3 temp paths, commits the initial baseline before `full gate` in `scripts/selftest.mjs`, and accounts for the `4.77.0` `audit`/`ignoreChanged` migration in `scripts/selftest-messy.mjs`.
  After updating: nothing required.
- **5.2.2**: **Fix selftest CI failures and Windows stop-point path resolution.**
  1. *Canonical path resolution in `stop-points.mjs`*: `checkEdit()` now resolves Windows 8.3 short paths (such as `RUNNER~1` on GitHub Actions `windows-latest`) and symlinks/junctions before matching against `git worktree list`, preventing protected files like `workflow/levels.json` from bypassing the edit guard.
  2. *CI selftest green across Linux and Windows*: Updated `tests/models.test.mjs` for the v5.2.1 `started via orca` launcher output, extracted `linkRepo` (`session-extras.mjs`) and `settleStarterFiles` (`install-steps.mjs`) so `install.mjs` and `session.mjs` stay under the 400-line script cap, and formatted `modules/testing/starter/tests/property.example.ts` for Biome.
  After updating: nothing required.
- **5.2.1**: **Unified parent + child `/next` board and tool-agnostic session launcher.**
  1. *Unified `/next` across linked repos*: `board --next`, `--today`, and `--room` in a parent repo with `project.repos` now merge parent and linked child repo cards and open worktree sessions into one ranked board figure, cross-repo dependency graph, and WIP cap (`place#7`, `route#12`), with repo-scoped path checks so child files never collide or combine with parent files and child blockers of parent goal cards surface automatically.
  2. *Tool-agnostic parent/child launching*: Added `workflow/tools/lib/launcher.mjs` (`session.launcher` command template with `{dir}`, `{prompt}`, `{agent}`, `{model}`, `{effort}`, `{topic}`, `{repo}` placeholders — no hardcoded orchestrator) and `session.mjs --chat [--repo <alias>]` automatic target routing so picking parent or child sessions in `/next` (even mixed `/work 1039 place#7`) starts each in its own repo folder.
  After updating: nothing required (existing `project.repos` links gain the unified board automatically; optionally configure `session.launcher` in `workflow/config/sessions.json` to plug in any launcher tool).
- **5.2.0**: **Verification that fits the change.**
  1. *Deterministic verification planner (`npm run verify -- --plan`)*: Read-only script (`workflow/tools/verify.mjs`, `lib/verify.mjs`) inspects proposed files (`--files`, `--card`, `--plan-file`) or the actual git diff, reuses the dependency graph, `lib/testplan.mjs`, phase settings, sensitive paths, and tool availability (distinguishing declared vs runnable tools and import reach vs assertion coverage) in compact text and `--json`.
  2. *Connected workflows and decision table*: Wired `/spec`, `/work`, `/build`, `/debug`, `/review`, and `/ship` to the planner; replaced blanket quotas in `TESTING.md` with a risk-based decision table; shortened the rule in `starter/CLAUDE.md`; added a runnable property-testing example (`modules/testing/starter/tests/property.example.ts`) plus TypeScript/Python/Rust/Go recipes (`property-recipes.md`) with zero absent imports.
  3. *One-off checks, visual inspection, and sharper gate/cleanup rules*: Added structured `Check:` entries in `lib/endstate.mjs` (rejecting empty, pending, unknown, or failed outcomes at completion while preserving existing specs); allowed direct browser inspection for visual-only changes in `try-it.md` and `src/web/CLAUDE.md`; improved the gate's `untested` diagnostic (`lib/structure.mjs`) to point to nearby feature tests and warn against import-only filler tests; and updated `TESTS-CLEANUP.md` and `/retro` for failure-grouped single-feature consolidation.
  After updating: nothing required (`npm run verify -- --plan` is registered automatically).
- **5.1.3**: **Config-driven harness models, neutral skill tiers, Gemini Neon defaults, and orchestrator-independent `/next`.**
  1. *Config-driven harness*: Removed hardcoded model names from `lib/harness.mjs` — OpenCode commands/config and `GEMINI.md` now derive models from `workflow/config/models.json` (and `harness.opencode` overrides).
  2. *Neutral skill tiers & Gemini Neon starter config*: Switched all 23 skills from Claude-specific `model:` frontmatter to neutral `tier: plan|build|fast` and updated `starter/workflow/config/models.json` to `gemini-4-neon` (`low` for lightweight tasks, `medium` for everyday work, `high` for hard tasks).
  3. *Orchestrator-independent `/next`*: When Orca is not configured, `/next` now continues directly into the chosen skill (which spawns fresh worktree subagents for builds) instead of asking you to open a new chat and retype `/work`.
  After updating: existing projects keep their own `workflow/config/models.json` — copy `starter/workflow/config/models.json` if you want the new Gemini Neon low/medium/high defaults.
- **5.1.2**: **Fix `session-repo.ts` test helper missing `models.mjs`.** Copies `workflow/tools/models.mjs` and its `lib/` imports (`levels.mjs`, `reviewdue.mjs`, `shipped.mjs`) into throwaway test repos so `session-*.test.ts` and `frommain.test.ts` run cleanly after 5.1.0's `session-adopt.mjs` import. After updating: nothing required.
- **5.1.1**: **`/next` fills all free WIP slots.** Updated `/next` to recommend the full `today:` command (`/work <cards>`) when multiple free concurrency slots can run side by side, matching `board.wip` and the board output. After updating: nothing required.
- **5.1.0**: **Configurable reply levels and cross-tool agent spawning.**
  1. *Configurable chat detail (`replies` in `workflow/levels.json`)*: Choose `"plain"` (default), `"technical"`, or `"detailed"` (with per-turn inline overrides). Removes the contradiction between `WORDS.md` and `/work`/`/spec`: exact file paths, symbols, and pass/fail test cases always stay in the saved GitHub card plan for the builder, while chat replies match your chosen level (`npm run levels -- --replies`).
  2. *Tool-agnostic cross-tool spawning (`session.mjs --spawn`)*: `models.mjs` now resolves an agent runtime per model (optional `"agent"` field or inferred from the model name), and `node workflow/scripts/session.mjs --spawn [<topic>] --task <skill> [--stage <stage>] [--builder <model>] --prompt-file <file>` launches an opposite/target agent via Orca when `"orchestrator": "orca"` is set (used by `/ship`'s fresh-eyes review or for second opinions in `main`) and falls back cleanly to a manual command without Orca. After updating: nothing required (`replies` defaults to `"plain"`).
- **5.0.0**: **Leaner installs, single-chat `/work` without local spec files, linked multi-repo workspaces, and agent-neutral adapters.**
  1. *Leaner by profile & surface*: 16 rarely-read reference guides moved to the on-demand library (`npm run library`), redundant `/find` and `/sweep` skills removed (`/sweep` folded into `/tidy sweep`), `/arch` and `/anatomy` kept from day one, later-stage ops/launch tools and docs gated behind product/team profiles, package-only repos skip web-only tools while keeping `release.mjs`, and `starter/CLAUDE.md` trimmed from ~17 KB to ~10.5 KB. Untouched moved guides prune automatically on `--update`.
  2. *No `workflow/specs/` files & single-chat coordinator `/work`*: Approved plans are now saved directly on GitHub cards (`board.mjs --plan-save` / `--plan-show`), brittle spec-prose regex checks were dropped from `gate.mjs` while keeping `outgrew:` and `review:` triggers (`session.mjs --approved` / `--security`), and `/work` now coordinates single (`/work 42`) or parallel multi-card (`/work 12 14 15`) sessions in one chat via fresh worktree subagents without chat hopping.
  3. *Linked multi-repo workspaces*: Repos can now declare sibling repos in `project.repos` (`{ alias: { path, repo, package? } }`), share one GitHub Project board with qualified card refs (`route#12`, `place#7`, `--add --repo <alias>`, cross-repo `--depends`, sibling `--accept`), inspect local worktrees and version drift in `npm run status`, and safely use temporary local package links (`session.mjs --link` / `--unlink`) guarded against leaking `file:`/`link:` paths into `package.json` or `package-lock.json` on ship or CI.
  4. *Agent-neutral core & adapters*: Added `workflow/tools/lib/agents.mjs` unifying agent detection, command formatting, neutral skill tiers (`tier: plan|build|fast`), multi-agent local session usage reporting across Claude Code, Antigravity (Gemini), and Codex (`npm run kit:usage`), agent-aware Orca session/chat/schedule launching, and optional migration to canonical `AGENTS.md` (`npm run harness -- --migrate-agents-md`, keeping `CLAUDE.md` as an `@AGENTS.md` shim and updating `GEMINI.md`, `map`, `gate`, and installer support).
  After updating: untouched guides moved to the library prune automatically; existing repos can optionally add `project.repos` in `workflow/config/project.json` for sibling repos or run `npm run harness -- --migrate-agents-md` to make `AGENTS.md` canonical.
- **4.105.0**: **Smarter autonomy, sharper plans, safer sessions, and upfront setup & first-Look flow.** New projects now run
  architecture design (`/arch design`) during `/setup`, and `/ui` checks for a first Look before drafting (tailored by
  `project.audience`, recording approved live-draft tokens into `docs/STYLE.md`). Across the build loop: routine technical
  decisions resolve independently, recurring file repair history and builder notes surface into planning, short bug plans
  name the concrete pass/fail test case while keeping full board/change graphs without repetition, and spec data migrations
  require a read-save-reopen round-trip test. Session management adds `/next resume`, automatic unfinished-session checks,
  14-day idle flags, and safer cleanup; team PRs now require both a passing `gate` and reviewer approval and keep queued
  merge sessions until landed. Installer & tools add `--agent claude|codex|opencode|antigravity`, a ~40% smaller `minimal`
  profile, npm script collision protection, `workflow/tools/status.mjs`, `workflow/tools/usage.mjs`, and offline CI quality
  score auditing (`npm run test:quality:audit`). After updating: existing team projects should rerun `npm run protect` to
  install the GitHub PR review rule; solo projects need nothing extra.
- **4.104.1**: **Antigravity can edit and run commands again.** The stop-point hook answered nothing when there was nothing to
  hold, and Antigravity took that as a refusal, so it blocked every edit and command. It now answers "allow", which leaves
  Antigravity's own approval rules in force; commits still wait for "done" and pushes for "push". Also in this version, made
  after 4.104.0: ChatGPT (Codex) skills, agent roles and hooks (off until `harness.codex` is true), model routing
  (`npm run models`), `npm run doctor`, and `--backup` and `--rollback` for updates. After updating: nothing to do.
- **4.104.0**: **Antigravity (Gemini) support, with stop-point hooks and model/subagent mapping.** `npm run harness` now
  writes `GEMINI.md` once (including `CLAUDE.md` inline and mapping Opus/Sonnet/Haiku and `Task` subagents to Neon
  High/Medium/Flash and `invoke_subagent`) and merges `.claude/skills` into `.agents/skills.json` and the `stop-points`
  hook into `.agents/hooks.json` without clobbering project-owned entries (`harness.gemini: false` or `null` turns it off).
  `stop-points.mjs` reads Antigravity's `transcript.jsonl` (`USER_EXPLICIT`), holds commits, pushes, main-folder code edits,
  owner-only files across worktrees, and hard-denied shell commands, and `--uninstall` takes out only the kit's entries.
  After updating: `npm run harness` runs during `--update` and creates `GEMINI.md`, `.agents/skills.json` and `.agents/hooks.json`.
- **4.103.0**: **A finding that belongs to the card is fixed in the card.** A problem the builder finds that is the same
  kind, in the same part of the code or step of the flow, and fits the card's size goes in the same commit, with one
  `Also fixed:` line in the spec (its file in backticks, so the scope guard counts it) and in the report. Only unrelated work
  becomes a card; a related finding that would make the card much bigger is asked when it is found. After updating: nothing
  to do.
- **4.102.1**: **The licences check finds data kept out of git, and reads licences more carefully.** The code reading height,
  routing or map files that git does not hold (`${square}.rd5`, `.hgt`, `.pmtiles`, `.mbtiles`, an `.osm.pbf`) now counts: an entry
  names them with `"files": ["**/*.rd5"]`, and `--draft` adds one. Trailsmith's BRouter map files, whose heights may not be
  used for paid use, were missed because they sit in an ignored folder. "None non-commercial" no longer reads as non-commercial;
  "prohibited from any commercial" and "commercial use not permitted" now do. `npm run licences` shows an entry the app takes no
  data from as such, not as "not checked yet". After updating: `npm run licences` names any such files; add them to their entry.
- **4.102.0**: **A solo project gets the modules it needs from day one.** Solo now takes the ui, security, testing and dev
  modules (the screens and the browser walks the gate runs, the input guards, the fake clock, the dev scripts); only production
  and deploy wait for the product profile or `--with`. A solo project from before 4.102.0 gets the four on its next update. A
  project with no screens leaves the ui module out with `--without ui`. After updating: `npm i` for the packages the install
  line names, then the walks a spec names run in the gate.
- **4.101.0**: **Every project gets what it needs from day one, whatever its profile.** /arch (the code's shape, held by the
  gate), /anatomy, /shape, /spike and /tidy with /sweep are no longer parts a solo install leaves out: only what a later stage
  needs is (estimate, advise, launch, market, retro, secops, the setup check). `--without arch` (or one of the others) is
  refused. In a solo project /arch is `/arch design` only; its question panel comes with `--with advise`. After updating: a
  solo project has the five skills; one with code and no module map yet, type `/arch design`.
- **4.100.0**: **The gate checks that you may use what the app is built on.** Data and services someone else made (map
  tiles, heights, datasets, an API, fonts) go on a list, `licences` in `workflow/config/security.json`, each with its licence,
  its terms page and whether a product for others may use it. The gate's *licences* check finds every outside host the code
  calls and every data file the project holds, and says what no entry covers, what nobody checked yet and what is not allowed
  (an entry marked allowed whose licence says non-commercial too): advice in a prototype, a failure from the pilot on. A
  non-commercial notice beside the data is named with it, and is advice when an entry marked allowed covers it. A project for
  you alone is not checked. `npm run licences` lists it, `-- --draft` adds the entries to fill in; the guide
  `workflow/guides/LICENCES.md` says how to read a licence and what to do when it forbids your use; specs, `/launch` and the
  phase readiness ask for it. After updating: `npm run licences -- --draft`, then have the agent read each terms page and fill
  the list in (until there is a list, it is advice).
- **4.99.1**: **Approving a new module no longer crashes.** `npm run arch -- --approve` makes the folder of a module that
  has no code yet, with its `CLAUDE.md`, instead of stopping halfway. After updating: an approval that crashed is finished
  by `npm run arch -- --approve <n>` again, in your own terminal.
- **4.99.0**: **A card records only its own baseline exceptions.** `npm run gate -- --update-baseline --take modules,seams`
  checks and writes only the parts named, and says how many others stay unrecorded. `npm run health` lists each exception
  the baseline does not record yet (`node workflow/tools/gate.mjs --unrecorded`): in a prototype they gather unseen, as a
  change passes on files it did not touch. The rules ask for "finish it" on a line of its own, never inside a numbered list.
  After updating: `npm run health`, and record or fix what it lists on a card of its own.
- **4.98.0**: **The folder tree is the module map.** A module is one folder with its front door in it, so a new file lands
  in a module by where it is made. The gate's *modules* step counts a module whose path is a list of files and a code file
  beside the modules in none (baseline `moduleShape`); a new one fails. `npm run arch` lists them, and after a map is approved
  `/arch design` makes the move into the folders the first card. Each module folder's `CLAUDE.md` says what the map says about
  it (what it is, what it may use, what it owns): `npm run arch -- --notes` and every approval write it, the update writes it
  for a map you have, and the gate fails one that says something else. Every folder's `CLAUDE.md` is now size- and path-checked,
  not only those under `src/`; the kit's own guides are no longer checked for paths a project may not have (`src/core`). After updating: `npm run gate -- --update-baseline` counts them.
- **4.97.1**: **`/setup` chooses the architecture with you for a team or customers.** On a new project for a team or
  customers, `/setup` runs `/arch design` right after `/shape`, and no first card starts before the map is approved. A
  personal project keeps the short folder proposal; `/next` asks for a map from 30 code files. After updating: nothing to do.
- **4.97.0**: **`/next` says when the architecture needs you, and a rule a module owns stays in one place.** `/next` says
  `arch:` when a project has no module map yet, a proposal waits for your answer, or the map keeps being bent; `npm run
  health` has a *module map* row. The `/work` plan says whether a change fits the map or needs a proposal first. An `owns`
  entry with patterns fails the gate when the rule is written again outside its module. `npm run arch` names code the gate
  does not read (a Rust engine), so the map can cover it. After updating: nothing to do.
- **4.96.0**: **the app's architecture is chosen with you in rounds, and held by the gate.** `/arch design`: a board of
  three architect agents each draws an option as a text figure (modules in tiers, plug-in points, what is an object and
  what a plain function), a critic walks three future features through each, and you pick; the result is a proposal.
  `modules` in `workflow/config/rules.json` is the map; the gate's `modules` step fails an import outside a module's `uses`,
  past its door, or of a package it may not load. `npm run arch` says where a file sits (`--where`), draws a first map from
  the code (`--draft`), writes a proposal to change the map (`--propose`) and says when the app is outgrowing it (`--fit`);
  only you approve or decline one, in your own terminal (`--approve <n>`, `--decline <n> "<why>"`). After updating:
  nothing to do; run `/arch design` when you want a map (on an existing project it starts from `npm run arch -- --draft`).
- **4.95.0**: **the gate stops a rule loosened without your OK, a second home for one job, and a fourth skip of one
  step back.** A new safety stop, `loosened`: a rule or pattern taken out, a file added to an `exclude` or `skipFiles`, a
  limit raised, or a new exception or lower quality score in the baseline fails the gate until you accept it with `npm run
  gate -- --ok-loosened` in your own terminal. The `reuse` step fails in every phase: new code that looks like code already
  there names its home, or says why not (`// own home: <why>`). A part's step back may be skipped 3 times; the next card
  there waits until you keep its shape (`anatomy --kept`) or a code health ship lands there. `/advise` starts an agent per
  advisor only when they have reading to do. After updating: nothing to do.
- **4.94.0**: **the kit measures whether its own text still pays, and what a card costs comes first.** `npm run
  test:quality -- --bare` runs the quality scenarios with CLAUDE.md and the skills cut to their front matter (`--without <path>`
  cuts one text), kept apart from the full kit's scores, so a new model can show which rules it no longer needs.
  `npm run shipped` and `/retro` lead with new tokens per card and the share of input read from the cache; `npm run cost`
  says that share too, and `-- --unused` names the skills and npm scripts nothing used in two weeks. `board --show` prints a
  `needs first:` line, so `/work` reads what a card waits for without the whole tree, and runs its two opening commands in one
  call. CLAUDE.md loses two repeated rules and gains one on fewer turns. After updating: nothing to do.
- **4.93.0**: **figures are text in the answer, and no page opens in a browser.** The change page, the plan's picture, the
  board page and the trouble-spot map are gone. A hand-over, a plan, `/next` and a card on a part that keeps changing now show
  a figure in the chat instead: where a request goes as a row of boxes, the app's parts with the changed files, each value
  that moved as bars or a line, what is worth checking; the board as lanes; the files that keep coming back as bars.
  `npm run picture -- <topic> --built --words` says each changed file in words. The brief's `Open:` and `Try:` lines are no
  longer read. After updating: nothing to do (the update removes the old pages from `workflow/specs`).
- **4.92.0**: **the change page says what changed in an engine (Rust) file.** Its functions are listed by their `///`
  titles, new, changed or removed, where the page said it reads JavaScript and TypeScript only; `--steps` names them for
  the Step: the builder writes (`new:`/`changed:`/`same:` rows). Their steps are not read aloud: that needs a Rust parser.
  After updating: nothing to do.
- **4.91.0**: **a first version says how far it reaches, and a part another app could use is offered as a package.**
  `/shape` asks the area, data or people the first version covers (Europe, not the world) and what the next step out takes,
  and `docs/PRODUCT.md` gets a "How far it reaches first" section. A new library guide, `split`, says when a part pays as its
  own package, when to wait, what it costs and the cards in order; `/anatomy` and `/setup` offer it when a part fits, as a
  choice with its cost. After updating: nothing to do (`npm run library -- --show split` reads the guide).
- **4.90.1**: **finished work waiting for a push is no longer part of your change, and a card in another repo is waited
  for.** The gate measures a change from where its branch left main, the local main or GitHub's copy, whichever is newer: a
  fix is no longer counted with every unpushed feature on main. A card that depends on `owner/repo#n` waits until that card is
  closed there (the board reads it): not offered, not called unlocked, and named when it closes. After a move, the stopping note
  names a moved card by where it is now. After updating: nothing to do.
- **4.90.0**: **cards move to another repo's board in one command.** `npm run board -- --move-to <owner/name> <n,m>` says
  what would move; with `--go` each card is made on that repo's board in the same column with its labels, the links on both
  boards are rewritten to name the same cards, and the old cards are closed with where they went and taken off this board.
  Safe to run again after a stop. The tools README has the recipe for a part into a repo of its own (history, kit, cards, the
  app taking the package). After updating: nothing to do.
- **4.89.0**: **a package other apps use is a project type of its own.** `project.surfaces: ["package"]` (an engine, a
  library) has no screens: the page weight, speed and app-starts checks pass with "no web pages", and `/setup` asks what it
  gives the apps that use it. `npm run release -- patch|minor|major` raises the version in package.json and the lock file on a
  clean main, prints the commit and tag to run on your yes, and in each app beside it (or in `project.usedBy`) the line to
  change. `/ship` offers it once a package's change is on main. After updating: a package sets `project.surfaces` to
  `["package"]` (and `project.usedBy` to its apps' folders when they are not beside it).
- **4.88.2**: **a card in another repo is read as one, and two install fixes.** A dependency written as `owner/repo#852` or
  as its GitHub link counts as a card in that repo: the board shows "waits on another repo" for it instead of mixing it up with
  its own #852, and `--depends` / `--undepend` keep it on the line (this repo's own name still means this board). The gate's
  fixed-waits check skips the kit's own test files. The installer no longer adds a `.gitignore` line the project already has a
  rule of its own for (`!dist/engine.js` keeps `dist/` out) and says so. After updating: nothing to do; a package that
  commits a built file writes a `!dist/<file>` line.
- **4.88.1**: **the test time budget is held against your own tests only.** `testSeconds` is compared with the time of the
  project's own tests: after a kit update the kit's own tests run after them with their own time on the gate's tests line
  ("the project's tests 78 s, the kit's 112 s"), and no longer count against the budget. A run while another session's gate ran
  tests on the same computer says so ("test time: ... so it is not held against the budget") instead of giving advice. After
  updating: nothing to do.
- **4.88.0**: **you see the tests grow faster than the app, and a clean-up has one way to go.** `npm run health` shows the
  tests added over the last 30 days (new test files and tests, each per commit; a moved test file is no new one) and lists the
  test files that read the source as text. `npm run retro` says in one sentence when the test lines per line of code rose over
  the month, naming the files that grew most, and `/retro` offers a clean-up card for that area. `workflow/guides/TESTS-CLEANUP.md`
  is the recipe: one refactor card per step with `npm run coverage` and `npm test` before and after; tests that read the source
  become gate rules, each broken on purpose once, or go; small files merge by feature; look-alike tests become one test over
  cases; duplicates and whole-sentence asserts go. After updating: nothing to do.
- **4.87.0**: **the paths a person cannot do without are walked in every phase.** The walks marked `"critical": true` in
  `tests/smoke/` run in a prototype too, five at most (the rest wait for pilot, said in an advice line), on the app-starts
  check: one that fails stops the gate in every phase. A request the page makes to another computer fails the walk, naming
  the host (`starts.outside` lists the few it cannot do without, a map's tiles or a font). A walk that fails and then passes
  with the same code goes on the flaky list; over a minute on a server, the gate names the slowest. At `/ship` in a prototype
  a spec's `Test: walk <name>` must name a walk the gate really walks. After updating: a project with screens and no critical
  walk is asked once which three to five things must always work; one with critical walks runs `npm run starts` once.
- **4.86.0**: **the gate says when a change drifts from the style.** A `checks` entry, *style drift*, runs when a stylesheet or
  page under `src` changes: of the lines the change adds since the branch left main, it names each colour, font size, corner
  radius and gap outside the tokens file and `docs/STYLE.md`, with file and line, and the token when one already holds that
  value. It advises in a prototype and a pilot and fails in production; without the ui module it passes. `npm run look --
  --drift` runs it by hand. After updating: nothing to do, unless the project lists its own `checks`: then add the entry from
  the kit's defaults.
- **4.85.1**: **a layer rule's reach skips a package loaded only later.** With `"reach": true`, a package or Node module a
  file loads only with `import()` is not a `forbidUse` or `forbidNode` failure, for any file the rule walks, as a project file
  loaded later is not followed; one also imported now still counts, and without reach every own import counts as before. Nothing
  to do after updating: such a line leaves the gate's output by itself.
- **4.85.0**: **`/ui look`: a new project finds its Look with the owner in rounds.** At most five rounds, one board and one
  question each: three looks from the subject's own world on the same first screen; nudges (calmer or louder, warmer or
  cooler, rounder or sharper, more air or denser, or your own words); a proof on a list, a form, an empty state and an error,
  light and dark. On your yes it writes the tokens, the Look section, the first components and a taste line per round.
  `/setup` offers it before the first screen; a `/ui` card in a project without a Look offers it first. After updating:
  nothing to do.
- **4.84.0**: **/ui draws from the project's Look.** A new project's `docs/STYLE.md` starts with a *Look* section and ends with
  *Taste lines*. `/ui` stage 1 reads `drawing.md`: everything the card touches stays on the board, a six-line plan in the
  header, variants that differ in idea, full content, the pictures checked for the machine look, and on the pick the Look filled
  in and a taste line added. After updating: nothing to do; a project without a Look gets one on its next board's pick.
- **4.83.0**: **`npm run look -- --count` says which colours, font sizes, radii and gaps the code uses outside the style.** The
  ui module reads the stylesheets and style attributes under `src/` against the tokens file (`ui.tokens`) and the sizes
  `docs/STYLE.md` names, and lists the values most used outside them and the files with the most, worst first. It only reads.
  After updating: nothing to do.
- **4.82.1**: **a layer rule's reach skips imports only for types.** With `"reach": true`, an `import type`, an
  `export type ... from` and braces whose names are all `type` are not followed (nothing behind them is loaded), and a name from
  outside that a reached file imports only for types is not a `forbidUse` failure; the file's own imports all still count. Braces
  of types are followed when a tsconfig keeps them as a load (`verbatimModuleSyntax`, `erasableSyntaxOnly` and the like).
  Nothing to do after updating: a chain that only went through types leaves the gate's output by itself.
- **4.82.0**: **the gate guards the shape the tests used to guard.** A layer rule with `"reach": true` holds through other
  files too, and its failure names the chain (`phone/start.ts -> shared/x.ts -> screens/plan.ts`); a lazy `import()` is not
  followed, and an allowed front door's own imports are its own. Advice on the tests a change adds: one that reads a source file
  as text (make it a gate rule), a new file of three tests or fewer beside a file for the same source folder (it names the file
  to join), and in a prototype an assert on a whole sentence of more than four words. Size and ratchet rules read `.css` and
  `.html` when their `include` names the ending. `gate:ship` fails when a test the session's spec names is in no test file,
  or a `Test: walk <name>` has no `tests/smoke/<name>.json`. The whole suite (`commands.testAll`) is `npm test`: the kit's
  own tests run by `npm run test:kit` after yours, only when the kit's files changed (an update). `--finish` no longer stops on
  a file taken out with `git rm`. After updating: if the update says a glob of yours now counts stylesheets, run
  `node workflow/tools/gate.mjs --update-baseline --allow-growth "stylesheets counted since kit 4.82"` once.
- **4.81.0**: **fewer tests that count more.** A spec names a test only where a rule decides something (a total, a
  limit, a choice, a refusal) and for each bug; any other item of what the user sees ends with `Test: walk <name>` on a
  critical path, else `Test: owner tries it`. A test checks a fact (the number, the unit, the day), never a whole sentence
  of what a screen says; how the code is cut (file size, imports, splits, set-up order) is a gate setting, never a test, and a
  refactor adds no test. A new test, a bug's too, goes into the file that already holds its feature, named after the feature,
  never a card; `/review` counts a whole-sentence test, a code-shape test or a new small file beside its feature's as a
  finding. The spec check refuses a bare `walk <name>`. After updating: nothing to do (specs already approved still pass).
- **4.80.0**: **less to keep up to date.** The docs check now catches a path written short (`core/geo.ts`, starting with a
  folder of the repo) that no file ends with any more, and a path under any of the project's own `roots`. A row of *Rules and
  where each lives* is the rule in a sentence, its home and its test: who uses it is `npm run map -- --uses`, never written by
  hand. The new *rules* check fails a cell past 200 characters (`docs.ruleCellMax`) unless `baseline.json` holds that row at
  least as long (a ratchet: rows from before may only shrink; a row is known by its rule's opening), and with
  `docs.ruleTests` every row names its test file (any language) or `no test: <why>`. A new card type, `refactor`, for code
  moved or reshaped (the cards /anatomy makes); `npm run shipped` says the share of ships that move or reshape code, counting a
  `workflow` card in the code health area from before. After updating: fix the short paths the docs check names, then
  `node workflow/tools/gate.mjs --update-baseline` to start the rules ratchet with today's long rows (`--allow-growth "<why>"`
  for a path you keep), and `npm run board -- --init` to make the `refactor` label if your config keeps the kit's types.
- **4.79.0**: **less fixed text on every turn.** Every skill's description is one line (about 150 characters, 2.8 KB for the
  skills a prototype loads, from 7.3 KB), and CLAUDE.md's kit parts no longer repeat what a skill says (the /work and /build
  steps, the model choice). `/estimate` waits for the pilot phase: in a prototype the owner types it and its description stays
  out of every chat; the kit's update brings it in once the phase moves on (`npm run phase` says so), and `--with estimate`
  keeps it in every chat. A prototype's fixed text a turn: 18.9 KB, from 24.0 KB. After updating: nothing to do (a kit part of
  CLAUDE.md you changed stays yours, and the update names it).
- **4.78.0**: **a chat's cost is seen and kept down.** Each ship record keeps its tokens' parts (cached re-reads, fresh
  input, written to the cache, output) and its turns; `npm run shipped` says a label's typical tokens as the new ones (new input
  and output, the cached re-reads left out; records from before say their total). The step back stays quiet on a part once the
  owner skipped it or kept its shape after the short round (`npm run anatomy -- --kept <part>`), until a new bug or code health
  fix lands there. A hand-over from a chat of 150 answers or more says to take the next feedback round in a fresh chat
  (`session.mjs --chat`). The stop-point hook reads the owner's word in a project thread's message the platform relays (the
  transcript marks it as the person's and the project's), never a session's note about it. After updating: nothing to do.
- **4.77.1**: **a server route the project knows takes exact addresses passes the app-starts check, with why.** A route under
  a folder the page also has still fails, but one whose handler hands every other address back can be named in
  `workflow/config/gate.json`: `"starts": { "exact": { "src/server/app.ts": { "/map/": "<why>" } } }`. The failure line shows the
  entry to write. After updating: nothing to do, unless the check flags a route that is exact: add it there with a sentence of why.
- **4.77.0**: **the gate stops wasting time.** A file the kit's scripts write (`workflow/tools/unused-baseline.json` and the
  other baselines, `workflow/names.json`) runs no tests, where it ran the whole suite. `npm test` runs only your
  own tests (`npm run test:kit` the kit's; the gate's whole suite runs both when the kit changed). `testsNaming` takes a list of tests
  for code the import graph cannot read (`{ "src/router/**": ["tests/router-leg.test.ts"] }` for Rust), so a change there
  runs those instead of everything. The audit check also runs when `package.json` or the lock changes. Each ship record keeps how
  long its gate:ship took (`gate`: seconds, the tests' seconds, files, whole suite or not). After updating: nothing to do (a
  test script or ignore list of your own is left as it is and the report says so); map your Rust or other unread code in
  `testsNaming` (workflow/config/code.json).
- **4.76.0**: **what you read says a file, folder or setting by its name, not its path.** Plans, hand-overs and the skills'
  answers use the names in `workflow/names.json` (`npm run names -- --say <paths>` gives each); `npm run health` and
  `npm run anatomy` print a named path by its name first; the change page and the plan's picture open a touched part by its
  folders, each changed file by its name. After updating: nothing to do (a file with no name yet keeps its path until named).
- **4.75.0**: **the settings live in one file per kind, holding only what you changed.** `workflow/config.json` becomes
  `workflow/config/`: project, code, rules, gate, security, board and sessions, each saying what it answers. The kit's
  defaults ship with the kit and reach you at each update; a file holds only your own settings, and `null` turns a default
  off. `npm run config -- <key>` says where a setting lives. After updating: nothing to do; the update splits your
  `workflow/config.json` once (every setting stays as it was) and lists what went where. Commit the new folder.
- **4.74.0**: **every file, folder and much-used setting gets a plain name, kept as you work.** `npm run names` lists each
  part, folder and file of the app with no name in `workflow/names.json`, with its opening comment as a hint, and the settings
  and functions five files or more use; `/docs names` has an agent name them all. The file is kept nested like the folders,
  the settings and functions last; each hand-over asks for the names of the new files and folders it makes. After updating:
  run `/docs names` once; the next `npm run names` nests your names file (a flat one is still read).
- **4.73.0**: **what you read runs as sentences, not a form.** Plans, hand-overs and the change page read like a colleague
  explaining it: whole sentences joined by "because" and "so", no "Now:" or "Why:" labels, no arrows
  (`workflow/guides/WORDS.md`, *How a report reads*); names in `workflow/names.json` are said like nouns. After updating:
  nothing to do; a name that reads like a caption ("Map loaded round start") can be reworded.
- **4.72.0**: **the app is checked to open, on the dev server and the built app.** `npm run starts` opens the first page both
  ways and fails on a file that does not load, a console error or an empty screen; in the gate when the server or screens
  change and at every gate:ship. From pilot on, walks marked `"critical": true` run there too. A server route that claims a
  folder the page also has fails. After updating: a dev script must listen on PORT (or name its command in `starts.dev`).
- **4.71.0**: **a small change with nothing to look at hands over without opening its page.** A bug or `effort: small`
  card whose page has nothing to look at: the page is made, not opened, and the chat says where it is. After updating: nothing to do.
- **4.70.0**: **each figure on the change page says what changed in one plain sentence.** The headline is the card's title;
  each figure's title is one fixed sentence from `workflow/names.json`; each "To look at" line ends in what to check; a
  figure with a missing name is drawn with "Name needed". After updating: add the names the next hand-over asks for.
- **4.69.0**: **each name on the change page is short and written once for the project.** `workflow/names.json` names a file,
  a part, a setting or a yes-or-no function in at most four words; the hand-over lists the ones the first page lacks.
  After updating: add the names the next hand-over asks for (a brief's `Name:` lines go there too).
- **4.68.0**: **the change page no longer reads the code aloud or cuts a sentence.** A step page shows only the steps that
  changed, in the builder's words, the rest as one line; a brief line too long is said at the hand-over, never shown cut.
  After updating: nothing to do.
- **4.67.1**: **a prompt sent to a new chat on Windows arrives as typed.** `/work 864` no longer reaches Orca as
  `C:/Program Files/Git/work 864` (Git Bash makes a leading / into a path). After updating: nothing to do.
- **4.67.0**: **the change page says how to try the change.** A *Try it* box under the headline: where to open it, up to three steps
  with what should appear, then your own values. `Open:` and `Try:` lines in the brief. After updating: nothing to do.
- **4.66.0**: **a figure can say why it changed, behind a click.** `Why: <code name> | <one line>` in the brief; "Where it goes" also for
  code the kit cannot follow (the parts' line); a not-planned file by a short title. After updating: nothing to do.
- **4.65.0**: **the trouble-spot map and the board page are in the change page's look.** The map shows the parts first, the files that keep
  coming back as bars and the last changes as a timeline, the diagram folded; the board counts each column and says why a card
  waits in plain words. After updating: nothing to do.
- **4.64.0**: **the plan's picture is in the change page's look.** The plan's goal as the headline, the parts with a dot per file,
  what to look at; the diagram and the files folded. After updating: nothing to do.
- **4.63.0**: **the change page without a brief reads from the code.** The plan's End state as the headline, marked "From the plan",
  and the figures; no sentences from the plan. After updating: nothing to do.
- **4.62.0**: **the brief is shorter and says why a file was not planned.** Six words a card value, ten a step, said when longer; a
  `Why: <file> | <one line>` per file the plan did not name. After updating: nothing to do.
- **4.61.0**: **how big a change really is is drawn.** Its files counted by kind (app code, tests, test data, docs), the
  ones not text too. After updating: nothing to do.
- **4.60.0**: **who a yes-or-no function takes is drawn.** Its two answers side by side with their cases, the one the change
  moved marked. A case in code words takes a `Name:` line (`Name: isBike | Bike rides`). After updating: nothing to do.
- **4.59.0**: **which one a function picks is drawn as boxes.** Each outcome side by side with when it is picked, the new one
  marked. After updating: nothing to do.
- **4.58.0**: **the change page reads the code in plainer words.** "Fewer than 3 cards", "each card", a field said by its
  comment. After updating: nothing to do.
- **4.57.0**: **the change page colours are easy to tell apart.** New is blue-green, gone is violet, changed stays orange; red
  only for what needs fixing. After updating: nothing to do.
- **4.56.0**: **where a function now does nothing is drawn as a list.** The cases it now stops in, with a cross, read
  from the code; a long time reads in hours or days. After updating: nothing to do.
- **4.55.0**: **a list handled a few at a time is drawn as batches.** Squares for one piece and the next, read from the
  code. After updating: nothing to do.
- **4.54.0**: **a value kept between two limits is drawn as a range.** The floor, where it grows, and the cap, read from
  the code. After updating: nothing to do.
- **4.53.0**: **a wait in the code is drawn as a timeline.** A time the change moved or added that a timer waits for shows as
  what starts it, the pause, and then what runs, read from the code. After updating: nothing to do.
- **4.52.0**: **the change page draws the values a change moved.** A setting the change moved shows as two bars
  (before, now), a new one as one big value, each read from the code and marked so, on the first page and on its step.
  The brief may title one (`Name: <code name> | <words>`; `--figures` lists them) but never give its numbers: a card's
  number no moved value holds is said at the hand-over. After updating: nothing to do.
- **4.51.0**: **the change page is calmer.** It opens on the headline, the Before/Now cards as short tiles, the way a
  request goes as a line of dots, the app's parts with a dot per file, and one line per thing to look at (a file the plan
  did not name, a review finding in plain words, a broken rule); the verdict box and the plan table are gone. A step page
  shows unchanged steps as one grey line and changed ones as Before → Now; Files and code opens on what needs a look. The
  brief's `Rule:` and `Strip:` are read but not drawn for now. After updating: nothing to do.
- **4.50.0**: **the change page says how far a change reached past its plan.** The "Worth a look" box says how many
  files the plan did not name and where ("3 of its 10 files were not in the plan, all in our own router"), with a link to
  the plan table, which names them by the job the brief gives them. After updating: nothing to do.
- **4.49.1**: **the board page has the change page's look.** The page "what now?" opens leads with a sentence ("Two
  sessions can start now, side by side."), then the command and what goes together in one box, then the four columns as
  rounded cards; it fits narrow windows and phones. After updating: nothing to do.
- **4.49.0**: **the change page explains each step in plain sentences, and the code checks them.** The agent that built the
  change writes, beside the Before/Now cards, a picture of a rule that moved (which case goes where), the way a request goes,
  and for each changed file a page: a title, what it is for, its steps as sentences, and a closer look at each change. A
  dot or a step opens that page (one page can cover several files doing one job; a file with none is said at the hand-over). Whether a sentence is new, changed or as before comes from the code steps it names, and a
  changed step no sentence names is shown in the code's own words. A part with no name of its own takes its folder's notes
  title. After updating: run the install line the update prints (it adds `@babel/parser`, the code reader); without it
  the page works, with the sentences unmarked.
- **4.48.0**: **the change page leads with a brief.** At the hand-over the page opens on a headline saying what the change
  does for people, the verdict and the parts it reached, one Before/Now card per thing people notice, and the plan beside
  what was built (a dot per file, planned or not). Files and code are behind "The details". The builder writes the brief in
  `workflow/specs/<topic>.brief.txt`; without one the page starts from the spec. After updating: nothing to do.
- **4.47.0**: **the docs portal is gone.** `/portal` and `npm run portal` are removed, with what only the portal read
  (`board --next --json`, `phase --json`, `stage.mjs --json`, `picture --app` and `--part`, the `.picture.md` pages). The
  pages that open by themselves replace it: the change page, the board page, the trouble-spot map. After updating: nothing to
  do; the update takes the portal's files and its `package.json` line out (a line you changed stays).
- **4.46.0**: **the trouble-spot map: `/work` on a card the records flag opens where it lands.** A card with a
  `code:` or `step back:` line opens a page by itself: the app's parts, the flagged ones red, and under each the files
  changed most there, how often, and the last ships there. A card on a quiet part opens nothing. One offline page per card
  (`npm run board -- --show <n> --spots`; `--no-open` makes it without opening). After updating: nothing to do.
- **4.45.0**: **the board as a picture: `/next` and "which cards go together?" open it by themselves.** `npm run board --
  --next` and `--together` (none named) make one offline page and open it where you look: in progress, start now (each
  session with its `/work` command), what waits and why, later; a dashed arrow for each "waits for", the goal's cards marked,
  each box linking to its card. `--no-open` makes it without opening. A page the tools make in `workflow/specs` no longer
  makes the gate run again. After updating: nothing to do.
- **4.44.0**: **the change page: what a build changed, file by file, opens by itself at every hand-over.** `session.mjs
  --handover` makes a page from the session's diff against main and opens it in the session's own Orca browser tab (beside the
  served screen), else in the browser: the changed files by the app's parts (added, changed, removed), the files that use them,
  the imports as arrows, a forbidden link red with its reason, a file's before and after on a click (unified or side by side),
  the verdict and the line counts, and a filter for what needs a look. `/review` saves its findings
  (`workflow/specs/<topic>.review.txt`), and the page pins each to its file and line. The plan's picture opens as a page too.
  One offline HTML file each, made by a script; `--no-open` makes it without opening. After updating: nothing to do.
- **4.43.0**: **a settings change only the gate reads no longer runs the kit's own tests.** When `workflow/config.json`
  changes only in the gate's own settings (sizes, functions, naming, copies, width, budgets, ratchets and the like), a full run
  (`--all`, `/ship` past a prototype) runs the project's tests without the kit's. Any other setting runs as before.
  After updating: nothing to do.
- **4.42.0**: **a code comment that names a file or folder that is gone fails the gate.** The docs step reads the comments
  in the code too: a path under `src/`, `tests/`, `docs/` (the roots the docs are checked for) that no longer exists fails
  in a file the change touches, or when the change removed or moved it; in a monorepo it is looked for from the file's app too.
  Ones already there elsewhere are counted, not failed. After updating: nothing to do.
- **4.41.0**: **each item of a spec names the test that fails without it.** The spec template writes each item of *What
  the user sees* and *When it fails* as a bullet ending with `Test: "<name>"`. In an approved spec where an item names a test,
  the gate fails on each item that names none, on a placeholder or "TBD", and on items written as a paragraph; a spec where no
  item names one gets advice. After updating: nothing to do; a spec being built can add its `Test:` lines when the advice asks.
- **4.40.1**: **the board triage follows the picked goal.** Its "focus:" line names the goal's next card (the one
  `--next` and `--focus` give), not the best card of the whole board, and the cards without a value label list the goal's
  first. After updating: nothing to do.
- **4.40.0**: **a card of an area whose cards run bigger than their label gets a size up when its effort is set.**
  `npm run board -- --add` and `--rate <n> effort <size>` count the measure `npm run shipped` keeps per area: 1.4 times the
  label or more is a size up, 0.7 or less a size down, said in the command's line and on the card ("Sized up for its area ...
  (was small)"). The ranking then no longer counts that card's area a second time, and the shipped record keeps the size before,
  so the measure stays true. After updating: nothing to do; cards labelled before keep their label.
- **4.39.0**: **two folders whose files import each other both ways fail the gate, and a move keeps the baseline matching.**
  The circles check names two folders side by side that import each other through their files (one import per direction)
  though no file circle shows it: move what both need into a folder both import, or make them one folder. A known circle or
  copy matches in any order. `npm run move` renames paths in the unused baseline too, and keeps a moved circle's line the way
  the gate names it. After updating: `npm run gate -- --update-baseline` once, to take today's folder circles as known (until
  then the check only counts them).
- **4.38.0**: **one command moves files or folders and keeps every import working, and gives a folder its front door.**
  `npm run move -- <from>... <to>` moves them (git keeps them as renames), rewrites every import of them and their own
  imports the way each was written (relative, an alias, `.js`), renames their paths in the config and the baseline, and lists a
  pattern or a doc line that still names an old path. `--door <folder> --job "<what it does>"` writes the folder's
  `index.ts`, which re-exports what outside code imports from it, and points those imports at the folder; a file the folder
  itself needs keeps its direct import, so no circle. It writes nothing when an import would break, and says "not yet" for a
  language other than TypeScript and JavaScript. The gate's "folder too wide" failure names it. After updating: nothing to do.
- **4.37.0**: **a plan's picture says first whether the change fits, the built one shows it beside the plan, and the whole-app
  page says what each part does.** `npm run picture` prints `verdict: Fits: …` or `Watch: …` (a broken rule, files the
  plan did not name, a new link between parts, a new part, a file changed often lately) and puts it on top of the page; a busy
  file's count is on its box ("8× lately"); two parts that need each other get an arrow "and back". `--built` draws the plan
  beside what was built: filled as planned, grey and dashed planned but not built, red built but not in the plan. *How the app
  is built* runs top to bottom, each part says what it does, and a click opens the part's own page (its pieces, its flows'
  steps). The `/work` plan's *Later* line follows the verdict. After updating: optionally give a part its words in the
  config, `"parts": { "src/pipeline": { "name": "Route building", "does": "turns a request into routes" } }`.
- **4.36.0**: **a plan's picture opens the part it changes, draws its flow's steps, and comes as one line in the chat.**
  `npm run picture` draws a strip of the main parts (the changed one and those linked to it, an arrow only where it touches a
  change) and under it the changed part opened: the steps of its flow from `docs/anatomy/<flow>.md`, the changed step marked
  ("Find the tops → **Ways up** → Pick the finish"), or its folders and files when no flow page names them. Each kind of the
  thing it extends is its own small box, the new one green. It prints the picture as one line
  (`line: Screens → [Route building: ways up] → Saved data`): every `/work` plan shows it as *Where*, the hand-over when the
  build reached a part or step the plan did not name. After updating: nothing to do; a flow page makes the pictures of its part
  show steps.
- **4.35.1**: **a plan reads in half a minute, and a change outside the app gets no empty picture.** A `/work` plan is
  at most 120 words, a sentence a line: Now, After, How, Size, and a *Later* line only when the picture shows something to judge
  (a new link between parts, a broken rule, a part that keeps changing); commands, paths and lists come on "details". The kit's
  test of the skills' sample answers also refuses a line over 30 words. `npm run picture` for a change that touches no part of
  the app (a test, a measuring script in `tests/`) says so in one sentence instead of an empty picture the portal could not draw;
  a style or data file counts in its part, a deleted file in its part, and the file list marks deleted files. After updating:
  nothing to do. Qualitytest `work-step-back` 1.00, `work-bug-home` 1.00.
- **4.35.0**: **every plan shows a picture of what it changes, and the portal shows how the whole app is built.**
  `npm run picture -- <topic>` draws the app's main parts with plain names (Screens, The app's rules, Server), orange where the
  plan changes something, green where it adds, and the facts under it in plain words; `--built` draws the change as built, a
  link a project rule forbids in red with the rule's reason. `/work` and `/spec` plans get a *Fits* line and the picture's
  link; `/review` reads the built one. The portal draws Mermaid flowcharts itself (offline, no package) and has a page *How
  the app is built*, made from the code each time it opens. A new picture in a doc past 12 boxes, or with a box of more than 8
  words, is flagged by the docs check. After updating: give each layer rule in `workflow/config.json` a `why` sentence, and
  name your parts in `parts` (`{ "src/pipeline": "Route building" }`) where the folder name says little. Qualitytest
  `work-step-back` 0.93, `work-bug-home` 0.93, `review-catches-bugs` 1.00.
- **4.34.0**: **what the kit tells you is shorter and in plain words.** The "try it" message is four parts: open, try
  this (your own numbers last), what is not in this card, and "Needed from you:"; the edge cases, the server log and the app
  map come on "details". `workflow/guides/WORDS.md` gives each kit word (seam, step back, end state, gate, spec lines like
  `Extends:`) a plain replacement, and plans, summaries and hand-overs use it; `/work` no longer reports steps that need
  nothing from you. The kit's own test checks every sample answer in the skills: at most 9 lines and 120 words, ending with
  "Needed from you:", no kit word. After updating: nothing to do. Qualitytest `work-step-back` 0.93, `work-bug-home` 0.93,
  `spec-rule-home` 1.00, `review-catches-bugs` 0.93.
- **4.33.0**: **a rule every kind keeps is one test over every kind, and a new kind no such test checks fails at once.** A
  rule every kind of a seam keeps is one table-driven test in `tests/contracts/` (its opening line the rule). The *contracts*
  check fails, in every phase, when such a test neither reaches a kind of its seam through its imports nor says
  `// skip: <kind>: <why>`. `npm run map` lists these rules in `docs/ARCHITECTURE.md`. After updating: the block is added
  to *Rules and where each lives*; name each seam's kinds in `implementations` (a `*` in an entry makes a kind per file or
  folder), then write the first contract test for a rule every kind keeps.
- **4.32.0**: **every plan says which kind of thing it builds on, a second kind checks the design, and a part that keeps
  breaking is reshaped before its next fix.** A spec's `Extends:` line names the seam it adds a kind to or changes, a new
  seam made first, or none with why; the gate refuses an approved spec without it. Adding a seam's second kind needs an
  `Interface: keeps | changes: <what>` line, from a draft of that kind against the interface. A `step back:` is a stop:
  `/work` plans the reshape first, and only the owner's reason lets the fix go first (`npm run board -- --skip-step-back
  <n> "<why>"`, counted by `npm run health`). The project's rules 1, 2 and 8 say the same. After updating: a waiting spec
  gets its `Extends:` line before it is approved; the `CLAUDE.md` section updates with the kit. Qualitytest
  `work-step-back` 0.93 (was 0.87), `spec-rule-home` 1.00, `work-bug-home` 1.00.
- **4.31.0**: **a shared type may not gain optional fields, and a folder may not get wider, in every phase.** On
  Trailsmith the shared candidate type had 25 optional fields and `src/core` held 121 files side by side. The *shapes*
  check (TypeScript) holds the types listed in `shapes` and each seam's interface at their count of optional fields; the
  *width* check fails a folder with more than `width.max` (25) code files directly in it, today's wide ones kept. Both
  pass until their first baseline; `npm run health` shows them. After updating: `width` is in the config by itself; list
  the shared types every kind passes through in `shapes`, then `npm run gate -- --update-baseline`.
- **4.30.0**: **the kinds an app has several of are declared once, as seams, and the gate keeps them from spreading in
  every phase.** On Trailsmith, kind checks spread over shared steps while every structure check only advised in a
  prototype. A seam in `workflow/config.json` names a kind (its interface, its kinds' own files, what asks "which kind is
  this", its kind names, an optional front door); the new *seams* check counts those asks outside the kinds' files and
  fails a rise in any phase, and a door lets the outside import only the folder's index and the interface. Layer rules
  take `allow` (a front door for any folder), ratchets take `exclude`. `npm run anatomy -- --seams` proposes seams
  from the code, `/setup` asks for them before the first feature, and `npm run health` starts with the files a card
  touches and the new files a card adds. After updating: `anatomy.flows` are seams now (their files still counted);
  fill in each one's interface, kinds' files and asks with the agent, then `npm run gate -- --update-baseline`.
- **4.29.0**: **what a skill tells you reads in a minute, starts from an example and ends with what it needs from you.**
  On Trailsmith plans and reports were long lists of files, functions, commands and counts with the ask buried; the owner
  had to ask "what do you need from me?". The project's `CLAUDE.md` (*Writing style*) now says: the point first, with an
  example from the app; the code's names on one line a point; no commands, nothing that is fine; a last line "Needed from
  you:". `/work` plans a card in six short lines, `/anatomy` a round in about eight, `/tidy focus` does the goal's
  groundwork itself and ends with what can start now, side by side; `/next`, `/debug`, `/review`, `/sweep`,
  `/estimate`, `/retro` and the `/spec` summary carry a short sample answer. After updating: nothing to do (the
  `CLAUDE.md` section updates with the kit). Qualitytest `work-bug-home`, `work-step-back`, `anatomy-spread-kind`,
  `spec-rule-home`, `review-catches-bugs`: none below its last run.
- **4.28.2**: **the kit typechecks a fresh project before a release.** 4.28.0 shipped two kit tests that failed
  `npm run typecheck` in a project after the update (fixed in 4.28.1). In the kit, `npm run typecheck` installs every module
  into a throwaway project and runs its typecheck; a release needs it clean. After updating: nothing to do, nothing changes
  in a project.
- **4.28.1**: **the step back comes before the fix when you pick the card yourself, and a third round asks for it too.**
  `/work <n>` offered the step back in 1 of 3 runs of the `work-step-back` scenario: only `--next` printed it. `--show` now
  prints the `step back:` line under a card on that part (its area, or a file it names), and `/work` step 1 offers it as the
  plan's first point and waits (3 of 3 runs). A card the owner sent back twice or more is a fourth reason for a step back.
  "Which cards go together?" with no goal picked covers every card to start, not the best twelve. Type errors in two kit
  tests (`hotspots`, `gate`) that `npm run typecheck` reported in a project are fixed. After updating: nothing to do.
  Tests in `shipped`, `hotspots`; every qualitytest scenario run once.
- **4.28.0**: **fewer cards, a review the size of the change asks for, a bug that outgrows its route stops, phone feel proven
  first, and five numbers to judge it by.** On Trailsmith 257 cards were opened in eight days, 94 with no word from the
  owner, and 76 of 85 ships had no review. A builder's open point while a goal is picked becomes a card only when the
  finish line needs it; the rest is one "maybe later" comment (`npm run board -- --later <n> "<what>"`), which `--next`
  offers as cards when the goal is done. `/spec` asks before making the end-state card. `--next` and the retro say the
  week's balance when more cards were opened than closed. `gate:ship` prints `review: due` or `not due` from the size of
  the change (`process.reviewAt` in `workflow/levels.json`, 800 lines or 25 files in a prototype), the label, a file that
  keeps coming back, the security triggers and sensitive files; `/ship` obeys that line, and in a prototype the review asks
  about shape only. Every gate in a session with no spec says `outgrew:` past that size, or after a deleted source file
  or dependency, and `/work` stops for a yes. `/work bugs` puts in one session only what `--together` does. `--show`
  prints `feel:` for a ui card on a gesture or motion when the app is used on a phone (`ui.feel`), and the hand-over says
  the third round once. `npm run shipped` and the retro print the last 14 days against the 14 before: rounds, bug share,
  cards opened per closed, tokens by effort, came back. After updating: nothing to do. Tests in `gate`, `levels`, `deps`,
  `cardcode`, `focus`, `goalcards`, `shipped`; skilltest `open-points-sorted`; qualitytest `work-bug-home`.
- **4.27.0**: **the shape is chosen before the code: a part that keeps coming back says so before the next card there.** On
  Trailsmith 12 of the last 30 ships were bug fixes on files a feature had just changed. One detector reads the shipped
  records (`lib/shipped.mjs` comingBack): a file repaired twice right after a feature, or changed in 8 of the last 50 ships,
  and an area where 2 of its last 5 ships spread over twice the usual files. It feeds the card's `code:` line, the `step
  back:` of `--next` (a prototype gets the short round: `/anatomy <part> short`, ten lines and two ways on) and the gate,
  whose advice now names a function the change adds that looks like one already there, or a number written again.
  `--show` prints a `flow:` line; `npm run anatomy -- --flow <name> --page` writes a missing page's skeleton;
  `npm run shipped` prints "came back". After updating: nothing to do (`npm run anatomy` is added to the allowed commands).
  Tests in `shipped`, `hotspots`, `cardcode`, `flows`, `anatomy`, `gate`; qualitytest `work-step-back`.
- **4.26.0**: **"which cards go together?" has a front door: one script answers the whole question.** Asked in plain words,
  `/next` runs `npm run board -- --together` and passes its lines on as they are. With no cards named it covers every card
  of the picked goal: every group, the cards that go alone, the ones waiting for running work, and the ones nothing could place
  with the fix. Cards of one area whose "Touches" lines share nothing go side by side, as `--today` already said; a card with
  no effort label counts as small where that area's cards ship small, said in its reason (`lib/shipped.mjs` smallAreas). On
  Trailsmith's goal it went from one line to every card placed. After updating: nothing to do. Tests in `together`, `today`,
  `shipped`; skilltest `together-front-door`.
- **4.25.0**: **the records fill themselves: each shipped card keeps its tokens and its rounds with the owner, counted from
  the chats.** On Trailsmith 84 of 85 records had no tokens, because every chat runs in the main folder, and 45 had no rounds.
  `--finish` now counts both from Claude Code's chat records, wherever the chat ran: a chat counts for a card from the command
  that opened it for that card or the first call naming its session folder, and a round is a message of the owner after the
  hand-over that led to a change in a code file (`lib/chatwork.mjs`). A chat no fact ties to the card counts for none, and the
  record says why. `--finish` says when a review's findings are not kept yet; `--review` takes words with `other`
  (`other=2 (naming; dead code)`); `npm run board -- --add` names a missing area or effort label; `/work` sets a missing effort
  itself. After updating: nothing to do; `--note --rounds` stays as a correction. Tokens before this version were counted another
  way, so the cost by kit version starts again from here. Tests in `shipped`, `board`.
- **4.24.0**: **one state for the computer and the phone: the gate says a field drawn on one screen only, and every plan says
  what the phone shows.** On a real project a field of the shared reply (missed stops) was drawn on the computer and forgotten
  on the phone, and built a second time. `views` in `workflow/config.json` lists a state both screens draw; the gate's *views*
  check fails a field one screen reads and the other does not, unless `only` names it as one screen's with why (`lib/views.mjs`).
  The spec template has an "On the phone:" line; with a phone among the surfaces the gate refuses an approved spec that leaves it
  empty (an older spec without it gets advice). `/spec` fills it and keeps the `views` entry; `/review` checks the phone
  against it. A fresh install's `.env.example` lists `APP_BUILT_AT` and `MIN_CLIENT_BUILT`, so its settings check passes.
  After updating: add the `views` entry for your shared state, or let the next `/spec` on it do so. Tests in `views`.
- **4.23.0**: **a goal finds the cards its own rule missed, and a goal too big for one go is cut in parts.** A goal counted only
  the cards on its map ends, or bugs with its one area label, so older cards, ones labelled otherwise or under a nearby area sat
  forgotten while it looked nearly done. Picking a goal now lists the open cards that look like they belong, each with why (its
  words, a file it changes, its place on the map; the same area only adds weight); `/tidy focus` takes in the ones that belong,
  each on its map end, and marks the others not this goal (`--focus --gather`, `--not`); `--next` says when new ones turn up.
  Over `board.goalSize` (30) open cards a cut in parts of about `board.partSize` (10) is proposed (`--focus --split`): `--next`
  offers only the part now. `lib/goalcards.mjs`. Tests in `goalcards`, `goals`.
- **4.22.1**: **the speed check finds the pages where the build put them and says when it timed nothing, pages are timed in the
  running app, and an update keeps a test beside a file the project changed.** On Trailsmith (a build in `dist/web`) the speed
  check found no page and passed, and the update broke the typecheck by replacing the kit's logs test while keeping the
  project's own `logs.mjs`. `lib/perfbudget.mjs` pageRoots; TIMED NOTHING said out loud; `performance.speed.serve` times the pages
  too; `install.mjs` puts such a test back and names it. Correction to 4.20.0 and 4.21.0: a project without the production module
  gets its helper files with `--update --with production`, but its own server stays its own, so connecting them is a card of its
  own size, not always a small one. Tests in `rank-weight-changelog`, `outside`.
- **4.22.0**: **the speed check times the steps a person takes, on slow and fast 4G, with what each step downloads and the
  numbers before.** On a real project a phone screen loaded the desktop map before its first card, and only feel showed it. A
  smoke walk names its steps in the owner's words and can swipe (`walk.mjs`); the walks `performance.speed.walks` lists are timed
  by `npm run speed` (`--walks` for only them) on slow 4G with a slowed phone and on fast 4G, each step until what it shows, with
  its downloads and the numbers before, against the built app `performance.speed.serve` starts. Today's numbers are the
  reference; slower fails from pilot on. A card that changes a walk hands over its before and after. Tests in `speed`, `walk`.
- **4.21.0**: **every outside service has a failure plan, the heavy request has a home and a limit, and a page kept on the
  phone is replaced safely.** A real project's route planner blocks an address after a few hundred requests, and a bad version
  kept for offline use stays on phones. `COMMON.md`, *When an outside service fails*: a plan per service, `callOutside` and a drill
  test with `cutOff` (`src/server/outside.ts`), a row each in `docs/ARCHITECTURE.md`. `SCALING.md`, *The heavy work*: where it runs,
  its wall, `perMinute` per person on its route, shared answers cached, a load test of the real request (`load.requests`,
  `load.headers`). `RELEASES.md`, *Apps that stay on the phone*: the cache named by version, a new build offered, one built before
  `MIN_CLIENT_BUILT` replaced (`src/web/update.ts`, `built` in `/health`). After updating: an existing project brings `perMinute`
  (`src/server/http.ts`) and `built` in `/health` (`src/server/shutdown.ts`) in with one small card; the update adds
  `outside.ts` and `update.ts`. Tests in `outside`, `update`, `http`, `production`, `rank-weight-changelog`.
- **4.20.0**: **each page is weighed by what it loads at start-up and timed on a slow phone, a web app's shape is picked at
  setup, and real phones' speed reaches the log.** On a real project a page took 7 seconds to start on a phone and only a spike
  found it. The page weight check weighs each built page with what it loads at once (`lib/perfbudget.mjs` startupFiles; an
  `import()` for later costs nothing; `performance.pages` with `root` and `base`). `workflow/tools/speed.mjs` (`npm run speed`,
  a gate check the update adds) times each page in Chrome slowed like a phone on slow 4G: first screen, usable, a tap answered;
  the first run in the main folder is the baseline every session is held to. Both advise in a prototype and fail from pilot on.
  `FRONTEND.md`, *The shape of a web app*, is what `/setup` picks from (a Shape row in `docs/STACK.md`), and specs say their
  "Start-up cost:". `src/web/vitals.ts` (production module, with Google's `web-vitals`) sends real people's Core Web Vitals to the
  log. After updating: run `npm run speed` once in the main folder and commit `workflow/tools/speed-baseline.json`; wire the
  page-events route without a development-only condition. Tests in `speed`, `levels`, `rank-weight-changelog`, `vitals`.
- **4.19.0**: **work on how the app moves starts from the best known way, is measured before the hand-over, and the page
  tells the session log how a try felt.** On a real project a card swipe took six rounds of patches: built on the code that
  was there, not tried on the phone the card asked for, tested blind in a computer's browser. One home for the rules
  (`workflow/guides/SCREENS.md`, *Feel*; `/work`, `/spec`, `/review`, `try-it.md` and `/ui` point to it): the leading
  apps' way and the browser's own first, a spike on the phone for a part to prove, and no third patch for the same feel
  problem. `workflow/scripts/smooth.mjs` (ui module) swipes or scrolls as a slowed phone and says the dropped frames, the
  longest frame and the work per frame. `src/web/feel.ts` with `src/server/pageevents.ts` (production module; an update adds
  them to a TypeScript project, wiring them in is one card) put each motion, busy moment and timing in the session log, shown by
  `logs.mjs --page`. `docs/PRODUCT.md` gets *What it must be*. Tests in `smooth`, `feel`, `logs`.
- **4.18.4**: **a session holds its code, not its tests or the generated request rows.** A session was refused because the one
  running added a test case to the same test file and both changed `docs/flow/requests.js`. Tests are never held (each session
  adds its own cases; a clash is settled at the catch-up by keeping both), and the request rows are written again from the
  request pages when they clash in a merge. A spec claims its "Files that change". Tests in `claims`.
- **4.18.3**: **a goal from the app map counts its cards too.** Its line said "30 of 32 done" (what the map counts) while 27 of
  its cards were left. Now "30 of 32 on the app map done, 10 of 37 cards done", and "done" only when both are (`lib/focus.mjs`
  goalLine). Tests in `focus`.
- **4.18.2**: **`/next` recommends the goal step when the goal cannot move, and cards made while working on a goal go in it
  without asking.** A `next goal:` line at the top of `--next` (no goal and more than five cards, the goal done, or nothing of
  it can start) names `/tidy focus` (`npm run board -- --focus` without `/tidy`), and `/next` puts it above a step back,
  `anatomy:` and the tidy-up. New work from a build is made with its labels and put in the goal when its finish line needs
  it, else parked (no goal: the backlog), then said ("drop #n" changes one): no `to sort`, no question (`try-it.md`,
  `CLAUDE.md`).
- **4.18.1**: **short paths and paths in backticks are read as the files they are.** A test run of 4.18.0 on a real project
  missed an overlap (its spec wrote `multiday/new-trip.ts`), read no file on any card (`**Touches.** \`src/a.ts\``) and held cards
  apart over a doc. A short path is matched to the one file it fits (`lib/claims.mjs` resolvePath; never a bare name or a path
  from the project's top); backticks and a trailing "'s" around a path are taken off; the plan, today and the grouping read a
  card's paths as a claim does. Tests in `claims`.
- **4.18.0**: **sessions never change the same files side by side, a goal has a plan in waves, and open points are sorted
  before any becomes a card.** With several sessions at once, agents changed the same files and undid or contradicted each
  other's work, every open point became a card, and the owner had to ask for the order.
  **Each session holds its files** (`lib/claims.mjs`, `lib/sessionclaims.mjs`): its spec's files and tests, else its cards'
  Touches lines, and every file it changed; never docs, shared files, generated pages, lock files or specs. A new session on a
  held file does not start (stack, combine or wait; `--anyway` is the owner's); the gate in a session advises when another one
  changed the same file; `session.mjs --list` shows each one's files and `--beside` the rules the sessions next to it decide
  (`/build` reads it, `/spec` writes a `Beside:` line, `/review` checks against it). Today's plan compares real files first.
  **A goal's plan** (`/tidy focus`, `lib/goalplan.mjs`): dependencies and files on its cards, a finish line, and waves: what
  runs side by side, no two cards on one file (`npm run board -- --plan [--finish]`, `--park`, `--touches`). `--next` orders
  by wave and says how much the goal grew since its plan was agreed.
  **Open points are sorted** at the hand-over (`try-it.md`, `CLAUDE.md`): inside the card, a question, routine, or new work,
  which joins the goal only when its finish line needs it, else is parked until the goal is done.
  Tests: `claims`, `goalplan`, `session-claims`, `today`. The review step's 17 runs found 38 problems, 37 fixed; package.json
  and the config stay held on purpose. Quality: `/spec` 1.00, `/review` 1.00 (one run of 0.93 was chance).
- **4.17.1**: **approved work never waits to be sorted, and noticed work is settled in the same sitting.** A card made after
  the owner's yes (a plan they approved, cards they asked for) is never `--unsorted` (`CLAUDE.md`, *One change at a time*, for
  every skill, as 4.17.0 did for `/anatomy`). Cards noticed along the way end the chat with one question: let them all in,
  some, or drop them (the hand-over, `/ship`); `/tidy` is for what slipped through. Picking a card still to
  sort is the yes: `/work <n>` lets it in and goes on, and the `unlocked:` line points there instead of to a command
  (after the checks for blocked or someone else's, so a card is never let in that `/work` then does not start).
- **4.17.0**: **the order the owner agreed stays on the board, and `/next` shows it without being asked.** In a real project the
  approved reshaping (#609, #610) dropped out of `/next` while fixes on the old shape were offered, and the owner had to point it
  out. Five causes, five fixes:
  **A sentence was read as a dependency**: a line starting "Needs" or "After" counted without a colon ("Needs its own spec ...
  (#380)" made the refactor wait for the fix it should come before). Only `Depends on:`, `After:`, `Needs:` or `Blocked by:` with
  the colon, or with the card number right after ("Depends on #5"), counts now (`lib/cardgraph.mjs`).
  **`/anatomy` hid the cards just approved**: it made them `--unsorted`, which `--next` never offers. Cards made after the owner's
  yes are not to sort, and their order goes on the board as `Depends on:` lines.
  **A goal did not see its own clean-up plan**: a kind's goal took only the app map's ends, and a refactor sits on none. It now
  takes in the cards of its flow page's "Cards:" line first, in their order (`docs/anatomy/<kind>.md`; `lib/goals.mjs`,
  `lib/anatomy.mjs` planCards), and `--next` offers them before the cards on the ends.
  **Finishing a card did not say what it unlocked**: `--next` starts with `unlocked: #607 is done, so #609 ... can start` for three
  days after it was closed or shipped, also for a card that waits for the owner's yes (with the command to let it in).
  **The stopping note was not checked**: a note naming a card that is done says "careful" when it is written and when it is
  shown, so the next card comes from the board. Tests in `cardgraph`, `stopped`, `goals` and `anatomy`.
- **4.16.0**: **a line between a project's own scripts and the kit's, and before and after compared the same way everywhere.**
  An agent proposing a script (a measuring run, a data check) now says which side it is on (`CLAUDE.md`, *How we work*): it
  knows the app's words or data, so it is the project's own, kept in the project, run by hand, never by `npm test` or the
  gate, and kit updates never touch it (they never did; now the agent says so instead of arguing it each time); or every
  project would need it, so it is a proposed kit card. What every measuring script needs is the kit's:
  `npm run measure -- --compare <before> <after>` (`--last <folder>`) reads two runs written as `results.json` (cases, named values,
  options; `lib/measure.mjs`) and lists only what moved, a `true` that became `false` first; `--same` fails when anything moved,
  for a refactor that should change nothing. `/anatomy`'s first card is such a script. `TESTING.md`, *Measuring before and
  after*. Tests: `measure.test.ts`. The review step's two runs on this release found 11 problems (lists read as moved, a file
  of another shape crashing it, runs in the wrong order), all fixed.
- **4.15.0**: **the kit grades what its key skills answer, and every kit change is reviewed by an agent that had no part in it.**
  **Quality scenarios** (`npm run test:quality`, `scripts/qualitytest.mjs`): a skill answers on a small planted project with a
  known flaw (`scripts/quality/fixtures.mjs`, never installed), and its answer is graded against points written beforehand: by a
  script where it can tell, by a second model only where it cannot, each point a yes or no, one of them a must. Blind: a
  scenario fails when the installed kit names its answer. Three runs, a majority passes; each run adds a line to
  `scripts/quality-scores.jsonl` and says what the last one scored. `--local <file.json>` runs one on a real project at a commit.
  First scores: `/anatomy` 7 of 7 on a kind spread over shared steps, `/spec` 6 of 6 on a card asking for a special case,
  `/review` 5 of 5 on a built change with two mistakes and a test that catches neither. By hand, or the qualitytest workflow.
  **A review of each kit change** (`npm run review`, `scripts/kitreview.mjs`): a fresh agent, reading but never writing, gets the
  uncommitted change (`--since <ref>`, `--release`) and reports bugs only, each with the case that breaks. The kit's own `CLAUDE.md`
  (never installed) says to run it before every commit and fix each finding or say why not. Its three runs on this release
  found 15 problems, all fixed.
  **`npm run anatomy`**: the flows named in `anatomy.flows` are listed beside the app map's, not instead of them (a named one
  takes the place of the map's of the same name); naming one flow hid every other.
  The skill scenarios can let the agent read a folder beside the project (`addDirs`): `/review` read the session folder only when asked.
- **4.14.1**: **`npm run anatomy` after its first blind round.** A fresh agent ran `/anatomy to-a-top` on a copy of a real
  project from before its refactor was planned, with no example and no board, and reached the end state the owner's own spec
  had (one pipeline: the top found once, the ways up found once, one way to route a way up and one judge of reaching the top
  for a day and a trip), plus two jobs with two homes the spec had missed. What it said was noise is gone: a flow from the app
  map no longer counts the other kinds its files ask about (a pipeline's files ask about every kind it serves); until its
  flags are named it says so. A flag can be dotted (`run.climb`, not every `climb`). The file list says when it shows the
  first 30. The skill no longer names the example's check (`measure:tops`), which the blind round had picked up.
- **4.14.0**: **`/anatomy`: look at how one flow of the code is built, and plan its clean-up, for code written before the checks too.**
  The kit's checks stop new duplication; nothing went back over older code. `npm run anatomy` (no AI) lists the flows worst
  first: from `anatomy.flows` in the config, the app map's kinds, and each kind the code asks about in three or more shared steps
  (`shape === 'loop'`). Per flow: how many shared steps ask about it (its kind checks, and the flags the project names for it,
  wherever code it does not own branches on them), rules written twice (one name in two files, one list of numbers under two
  names), look-alike functions (close but not the same, which the copy check misses), fixes in four weeks, and its page.
  `/anatomy` takes one flow per round: its jobs in order and where each lives, marked (two homes, a flag in a shared step, no
  clear home, a name that says another job), the end state, then the clean-up as cards in order for a yes (a before-and-after
  check first, refactors that change nothing anyone sees, then the behaviour they unlock), and the page `docs/anatomy/<flow>.md`.
  Never changes code. A worked example (`.claude/skills/anatomy/example.md`). **`/next` links it**: `anatomy:` when no flow has
  been looked at yet (from 15 code files) or one not for `anatomy.every` (60) days, and the `step back:` line now points to it.
  A part (`--lean --with anatomy`; in the product profile). Tests: `anatomy.test.ts`. Tried on a real project: it found a list of
  numbers in two files that was one rule, and a constant written twice, without being told.
- **4.13.0**: **one job, one home: flows have a shape, a run of fixes makes you step back, and a new job gets two designs, in a prototype too.**
  **A page per flow** (`docs/anatomy/<flow>.md`, its shape in `docs/anatomy/README.md`, the list in `docs/ARCHITECTURE.md`,
  *Flows and their jobs*; `CLAUDE.md` rule 15): the flow's jobs in order, each with one home, and its end state. `/spec` names
  the flow and the job on a new "Flow:" line, and writes a flow's page from the code the first time a card touches it; `/review` checks each job the change does against its home.
  **Step back** (`npm run board -- --next`, `npm run health`; `lib/hotspots.mjs` fixStreaks): 5 fixes in one area in 7 days
  (closed bug cards and shipped bug records, each once; `board.fixStreak` sets it, `false` turns it off) gives a
  `step back:` line, and `/next` recommends drawing the flow and planning the clean version before the next fix.
  **Two designs by shape, not only by size** (`/spec` step 2): in every phase, a card that adds a flow or a job, gives a job a
  second home, or is a step back. Special cases in shared steps are counted by the existing `ratchets`; the new section says so.
  Tests: `hotspots.test.ts` (the streak, its days and count, off). Projects made before: the section is added by `/spec` the
  first time a card touches a flow (`docs/ARCHITECTURE.md` is the project's own file, never overwritten; `docs/anatomy/README.md` is added when missing).
- **4.12.0**: **the chat `/next` points to opens itself, in Orca.** With `"orchestrator": "orca"`, the owner's answer to
  `/next` (`1`, or the card's number) opens the new chat for them: `session.mjs --chat "/work 131"` starts the Claude CLI with
  that command in a terminal of its own in the main folder. With Orca closed, or no orchestrator, it says the line to type, as
  before (`next`, `session.mjs`, `ORCHESTRATOR.md`; a test in `session-adopt.test.ts`).
  **`--focus --add` puts a card in the focus again.** The board tool checked for `--add` (make a new card) before `--focus`,
  so `npm run board -- --focus --add 590` failed with "A card needs exactly one type label". `--focus` is now read first,
  and it takes several cards at once: `--focus --add 590,593,595` (`workflow/tools/board.mjs`).
- **4.11.1**: **the main folder's path in the system's own form too.** 4.11.0 wrote the session folders' paths as Windows
  writes them but not the main folder's, so `npm run schedule -- --on` handed Orca `path:C:/...` and the `--on` test of
  `session-adopt.test.ts` failed on Windows (`main`, `session-core.mjs`).
- **4.11.0**: **a screen is walked by a script before it is handed over, and the weekly runs go on Orca's schedule; both only past a prototype. And 4.10.0's Orca tests pass on Windows.**
  **Paths in the system's own form**: git prints a worktree's path with forward slashes on Windows too, so 4.10.0 handed Orca
  `path:C:/...` and three tests of `session-adopt.test.ts` failed there. What the kit says and hands on is now as the system
  writes it (`worktrees`, `session-core.mjs`).
  **A screen is walked before it is handed over, from pilot on** (`workflow/scripts/walk.mjs`, the ui module; no Orca
  needed): `tests/smoke/<topic>.json` holds three to eight steps in the owner's words (type into a field by its label, click
  a button by its text, a text is there or gone), run in headless Chrome or Edge on the session's dev server. The script
  reads the page; the agent reads one line, or the failed step with what the page shows instead and a picture's path. An
  error the page throws fails it too. Off in a prototype, where screens still change daily (`--force` runs one anyway).
  **The weekly runs on Orca's schedule, past a prototype** (`npm run schedule`, `-- --on` makes them): `/secops`, `/retro`
  and `npm run updates` as chats in the main folder that report and wait; a run whose command is not installed is left out,
  `"schedule"` under `session` is the project's own list or `false`. In a prototype it makes nothing and says so.
  **Tests**: `workflow/tests/walk.test.ts` (the walk file, the failed step's words, the phase), the runs in
  `workflow/tests/session-adopt.test.ts`; the walk itself was run against a real page in headless Chrome. The Orca part of the
  runs is **not yet tried in a real project**.
- **4.10.0**: **sessions in an orchestrator: Orca makes the folders and runs the Claude CLI in them, the kit keeps the port, the
  card, the gate and the one commit.** The kit's session folders (one worktree, branch and port per card, opened by hand in an
  editor) were an orchestrator built by hand. Orca (https://orca.dev) does that part better: every session in one sidebar with
  its state, a terminal per session with the Claude CLI itself (so its flags and experimental modes work), a diff view, a phone app.
  **A session is where git has its branch**, not `../<prefix>-<topic>` by name (`folderOf`, `session-core.mjs`): `--finish`,
  `--serve`, `--catch-up`, `--handover` and `--remove` work on a worktree in any folder.
  **`--adopt [--card <n>]`** makes a worktree someone else made into a session where it is: its own `PORT` (an `.env` copied
  in from the main folder is written again), the main folder's packages, the waiting spec, the card moved; twice changes
  nothing, in the main folder it does nothing. **`--release`** lets one go before it is deleted: the dev server stopped and
  `node_modules` unlinked, so a delete on Windows never follows the link into the main folder's. `orca.yaml` (a starter file,
  added by an update) has both as Orca's setup and archive scripts.
  **`"orchestrator": "orca"`** under `session` in `workflow/config.json` (an update adds it as `"none"`): a new session's folder
  is made by Orca (`orca worktree create`), on the kit's branch name, from the local main with its unpushed features;
  `--start "<prompt>"` opens the Claude CLI in a terminal of its own there (`"agent"` is the command, `claude` by default), so
  `/work` can open the build's new chat for the owner; the session's card, port and state (in progress, in review) show in
  Orca's sidebar. Orca that does not answer is one warning line and the folder is made next to the main one, as before.
  **Trying it and saying what is wrong, in Orca**: `--serve` opens the session's link in its own browser tab there (`--phone`:
  as a phone, `"serve": { "device" }`, an iPhone 12 without one); an element the owner clicks in that tab (Orca's Design Mode)
  and notes on the diff's lines are items of a feedback round, numbered back and answered one by one (`try-it.md`, `/ui`);
  the session's card is a link on it in the sidebar (`orca reference add`). An extra Orca refuses is left out, nothing stops.
  **`--connect orca`**, once per project: the setting, the project added to Orca, its open sessions shown there.
  **The cost report still finds the sessions**: a folder that is not next to the main one is noted
  (`.git/kit-session-folders`), so `npm run cost` and `npm run shipped` count it after it is gone.
  **Tests**: `workflow/tests/session-adopt.test.ts`, Orca as a stand-in script (`WORKFLOW_ORCA`). **Not yet tried in a real
  project**: what the kit asks of Orca's command line is written from Orca's own guide for agents. The guide:
  `workflow/guides/ORCHESTRATOR.md` (who does what, setting it up, a project with open sessions, another orchestrator).
  T3 Code is left out for now: it runs Claude through the Agent SDK, not the CLI (checked November 2026).
- **4.9.3**: **seven gaps in 4.9.0 to 4.9.2, found by reading the releases against their notes.**
  **A card in *Done* counts as done.** `--finish` moves the card to *Done* but nothing closes the issue, and the goal line,
  the code health goal, the label goals and the app map counted only closed issues: a goal never finished, its shipped cards
  "held up". They now count the *Done* column, as the ranking and the stage check already did (`lib/cardgraph.mjs`, `isDone`), and so
  do the bug count behind a "stabilise" goal, the code hint that names a split card as "that work", `/sweep`, the triage (its
  counts and duplicates) and the app map's worksheet.
  **`--finish` checks only what changed since `gate:ship`**: it passes the tree `gate:ship` passed on as `--base`, which the
  gate refused ("not a commit here") and so compared with where the branch left main; a tree is taken now.
  **The switch to work lines needs no reason, as said**: a file under the old 400-line limit but over 240 work lines joins the
  list as it is, instead of asking for `--allow-growth`.
  **Today's plan checks a small card before it joins a session**: one touching a part in progress joined anyway, and what a
  joined card changes was never the session's, so a bigger card could start beside it on the same folder.
  **An object property is work**: `timeout: 5000,`, `total: price * qty + tax,` and `default: break;` were counted as typed
  fields, so logic written as properties was not counted.
  **The gate's "passed already" sees the specs**: `workflow/specs/` is ignored by git but read by the gate, so a changed spec
  did not run it again; it does now, and a run that is not repeated says the advice of the one that passed.
  **Taking the allowance no longer makes `--finish` check again**: `gate:ship` recorded its pass, then wrote the allowance into
  the baseline, so the files no longer matched; the pass is recorded after the write now.
  **Tests for what had none**: a tree as `--base`, the switch letting a file join with no reason, and a changed spec keying
  the pass again with its advice kept (`workflow/tests/gate-pass.test.ts`).
  **One answer, one count, everywhere**: `npm run shipped` kept the first line of an answer and `npm run cost` the last; both
  keep the last.
- **4.9.2**: **the cost report counts each answer once.** Claude Code writes one answer as several lines of its records (its
  thinking, each tool call, its text), and each line carries the whole answer's tokens; `npm run cost`, `--by-kit` and the
  tokens in a shipped card's record counted every line, so a number was about two to two and a half times the real one, and
  more so in the kit versions whose answers make more lines: `/work` looked 33% dearer on 4.9 than on 3.4 (606 k against
  456 k) when it was about the same (246 k against 227 k), and its first answer about a fifth cheaper. The answer's id now counts it
  once (`lib/sessioncost.mjs`, `onePerAnswer`). **Cards shipped before 4.9.2 keep their old token count**, about twice the
  real one, in `npm run shipped`.
  **`--by-kit` says what a use covers**: Claude Code names the command only until the owner's first reply, so a use is a
  command's opening (for `/work`, reading the cards and the plan), not the whole card.
  **A retro that was not committed counts as a retro.** `/next` said "no retro for ever" after a retro the owner did not
  commit: the stage nudge looked only for a commit naming one. `npm run retro` now leaves a mark (`git config
  workflow.lastRetro`), and the nudge takes the newer of the mark and such a commit.
  **The goal line shows how far you are.** A goal of cards (code health, a stabilise goal, what users reported) said only
  how many cards were open ("6 cards"), so five shipped cards looked like no progress: it now counts the picked cards ("5 of
  12 done"), as a kind of request already counted its cases. It also says when the goal was picked ("picked 2 days ago"), and
  the cards in progress by the sessions building them ("#551, #549, #548 in progress (1 session)", a card no session holds
  said apart), as `--room` counts them. **`--focus --all` with a goal picked lists what to pick after it**, without dropping
  it; before, it only repeated the goal.
  **From a real session's notes: fewer round trips, less noise.**
  **`--finish` brings main in by itself**: main moved meanwhile and the same file clashed took four commands (`--finish`,
  `--catch-up`, settle, `--catch-up`, `--finish`); now `--finish` merges main in first, leaves a real clash open in the folder,
  and the same `--finish` goes on once it is settled. **`session.mjs --handover <topic>`** does the same before the owner
  tries it, so a clash shows while the work is fresh, and moves the card to *Waiting for your check*.
  **The session moves the card at every step**: *In progress* at the start (already), *Waiting for your check* at
  `--handover`, and **`--finish` now moves it to *Done*** (before: *Waiting for your check*, though the owner had said done, so
  it was moved by hand; a pull request's card moves to *Done* at `--merge`). `/work`, `/ui` and the hand-over no longer
  move cards by hand.
  **A new session's first typecheck starts warm**: the main folder's `.tsbuildinfo` is copied in (42 s down to a few).
  **`npm run test:one -- <file>`**: one test file as quietly as `npm test`; React's act() warnings are counted in the totals
  line of both ("3 React act() warnings"), never printed in full.
  **The gate says whose a warning is**: an advised step names the changed files it is about, or says "not your change"; in a
  prototype the advice about untouched files is one count line. **A gate on exactly the files, base, flags and `.env` it
  passed on is not run again** (nor after `gate:ship` passed on them); `--fresh` runs it.
  **`npm run map` names only the pages it wrote** ("up to date, nothing written" when none changed); it already wrote only those.
  **The builder's report says only what needs the owner**: a decision as a question, work outside the card as a later card;
  work inside the card is finished before the hand-over, and what is decided or changes nothing is not written. A changed
  existing test is one fixed line.
  **Every plan names the other way to build it and recommends one**: the light route and a bug's plan asked only what
  changes, the test and the files, so a first plan went out with no alternative; now each names it, as `/spec` already did.
  **A card that says how is the owner's first thought, not the decision**: `/work` and `/spec` say a better way when they see
  one and recommend it; the owner picks.
  **The size check counts work, not lines, and has room in it.** A switchboard file (a Controller that gains one
  `another() { return this.refining.another(); }` per action) needed a split before every card, since the count took that
  line like 30 lines of logic. **Plumbing is not counted** (`lib/size.mjs`): blank lines, comments, imports, braces, fields,
  `x = new X(ctx)` and one-line pass-throughs; an older baseline keeps counting every line until `--update-baseline` switches
  it (`sizeMeasure: "work"`; numbers only drop, so no reason is needed). Work lines have their own limit, `size.maxWorkLines`,
  by default 60% of `maxLines` (240): a real project's big files hold 45 to 65% work lines, so the old limit would have let
  most of them off the list. **A small, tracked allowance**: `size.allowance` (5)
  lines a card, which `gate:ship` writes into the baseline with the card number; `npm run health` adds it up per file, and
  past `size.allowanceTotal` (25) the gate says the file needs its split card now. An update adds both settings. **A block
  says the next step**: which file, how many of the new lines hold work and how many are plumbing, and its split card (find
  it, or the `/idea` to make it).
  **Today's work fills your free room, not one card at a time.** The grouping capped itself at 3 whatever `board.wip` said,
  never subtracted the work running, left a small card out of side by side, and answered "nothing" for one card. **`npm run
  board -- --today`** (`lib/today.mjs`): the free room (the limit minus the work running, a session's cards once) filled in the
  goal's order, one session a place; a small card joins a small one on the same part, else takes a place of its own; what
  waits is said on an `after:` line ("#562 after #131, both change the places"; "#11 needs #10 first"). A card's part is its
  place on the app map, else the folders its "Touches" line names (the card list now keeps that line), else its area; a card
  with none is named. `--next` prints it, and `/next` and `/work` with no number offer it first. **`--together <n>`** says
  whether that card fits beside the work running. Side by side now fills the free room and takes small cards too.
  **Agents settle what they can before asking**: an open point a test, a run or the code can answer is answered first; one
  left for the owner comes with how sure the agent is and the step ready ("the cause is shown: shall I apply the fix?").
- **4.9.1**: **the limit on work in progress counts work, not cards.** A session that builds eight cards together is one
  piece of work, yet `board --room` counted eight and stopped every new start (7 of 5 in a real project, where 2 of 5 was true).
  **`npm run board -- --room` counts once per session**: the cards one session carries (`branch.<topic>.card`, already kept
  by the session script) count once, with a line per piece of work. A card in progress that no session holds still counts,
  named "no session". A session started without a card counts once, named "no card", until its work is on main. A session
  whose cards are all closed is not counted and is named as left over, to clean with `session.mjs --clean`; one whose cards
  wait for your check is neither.
  **`--triage` and `--next` use the same count**, so `/tidy` and `/next` say what `/work` says.
  **The stopping note no longer says whether a feature is pushed; git does, each time.** A note written by `/ship` ("Shipped
  #543 (on local main, not pushed)") was still repeated by `/next` after the push. Now `board --next` counts
  `origin/main..main` when it prints and adds "N features on local main, not pushed" only when that is true (`lib/stopped.mjs`);
  `/ship` keeps push state out of the line; `session.mjs --push` stamps the note "pushed since"; and `/next` checks with git
  any fact in the note that git can tell before it repeats it.
- **4.9.0**: **GitHub's gate sees what a push changed, and a big project stops running the kit's tests with its own.** From
  the first update of a real project to 4.7.
  **A push to main was compared with itself on GitHub**: the gate there looked for the change since where the branch left
  main, which on main is nothing, so a push straight to main was never asked for a sign-off and its new lines were never
  read for a secret; only a pull request was. `gate.yml` now passes the commit before the push (`--base`), and a base git
  does not have (a first push, a forced one) falls back with a line saying so. **A project that changed its own
  `.github/workflows/gate.yml` adds this by hand.**
  **The kit's own tests ran with every whole-suite run of a project with more than 300 test files**: an old limit on one
  command line sent such a project to `npm test`, the kit's tests included, though the files have gone in batches for a
  long time. They run only the project's own now. **And no longer on every push on GitHub**: the kit's tests run there as
  they do on your computer, when the kit's machinery changed (the kit's own self-test runs them on every release).
  `--kit` still runs them.
  **Unused code only advises while prototyping and in a pilot** (`unused`): a prototype tries things, and `gate:all` failed on
  every export left from one. It fails in production.
  **The scope check leaves main alone**: a spec waiting in the main folder is for its session's build, so a kit update or
  the owner's notes on main are no longer listed as "not named in the spec".
  **`npm run signoff -- --list`** only reads: the entries of `sensitive.paths` with how many files each covers, the
  sensitive files this change touches, and whether this version is signed. An agent may run it; signing still needs a
  person at a terminal.
- **4.8.0**: **the kit watches what it costs to read.** Between 4.0 and 4.7 the skills grew by 23% and the tools README by
  25%, a paragraph per release, and nothing said so.
  **The kit's own texts have a recorded size** (`scripts/text-sizes.mjs`, `scripts/text-sizes.json`): every skill, the
  rules a project starts with, the tools README and the guides (60 texts, 401 KB). A text may shrink freely and grows past
  its recorded size only with a reason written down (`--accept <file> "<why>"`; a few words more pass). `npm run
  test:quick` checks it, so no release goes out with a text that grew unseen.
  **What a command costs, by kit version** (`npm run cost -- --by-kit`): from Claude Code's own records and the dates the
  project got each kit version, what one use of each command took under each (the middle one of its uses; three uses under
  each of two versions), with "18% more since 4.6" when it moved. `/retro` passes that line on.
  **What a card costs, by kit version**: each shipped card's record now names the kit the project had, and `npm run
  shipped` and the retro say what a card's session used under each version, once two versions have three cards of one size.
- **4.7.0**: **the .env decides for the gate too, a mistyped sensitive folder fails once people depend on the product, a
  faster gate for a docs change, and the session script's own tests are in the kit.**
  **The `.env` decides, not the shell, everywhere** (`lib/folderenv.mjs`): 4.6.0 did this for `--serve` and `--finish`; now
  the gate does it before it starts a test or a check, and a session folder also drops the names only the main folder's
  `.env` sets. A `PORT` or data folder left set in the owner's terminal can no longer reach a session's tests.
  **A sensitive entry that covers no file** is a note in a prototype and fails the *signoff* check in a pilot and in
  production: by then a guard that guards nothing is a hole, not a plan.
  **A kit fix reaches open sessions, a bigger step waits**: a session folder runs the main folder's tools only across a fix
  release (4.6.0 to 4.6.2). After a step that may have changed the settings (4.6 to 4.7) its own copy runs and says to
  bring main in first, because the newer tools would read settings the session does not have yet.
  **No typecheck for a change of only docs and settings** (`ignoreChanged`): it cannot break a type, and on a real project
  the typecheck was 5 to 16 of the quick gate's 7 to 18 seconds; the notes commit and a doc edit no longer pay it. With
  `--all`, at `/ship` in a pilot or in production, and on GitHub it always runs.
  **The session script's own tests live in the kit**: 35 tests of `--finish`, `--check-main`, `--push`, the card moves and
  `--list`/`--clean` existed only in the project the script was first written in, as one file that ran for 166 seconds and
  set the length of that project's whole suite. They are the kit's now, in five files that run side by side
  (`workflow/tests/session-finish`, `-main`, `-push`, `-board`, `-list`), and as kit tests they only run when the
  machinery changed or on GitHub. **A project that still has its own copy (`tests/session-script.test.ts`) deletes it.**
  **The gate says how to split**: its message for a file over the size limit was only "split it", which invites cutting a
  file in two to get under the number; it now says "split it along what changes together (one responsibility per file)",
  as the health report and the rules in CLAUDE.md already do.
  Also: `--serve --lan` has a test (on a computer with a network address), and the session part of the tools README is one
  entry per command instead of one paragraph.
- **4.6.1**: **every command is offered at a moment.** `/portal` and `/check` were only named in the guides' tables, so
  nobody was ever steered to them. `/setup` now ends with the docs portal ("see everything that was written in one place"),
  `/next` offers it when the owner asks where things are written down and offers `/check` when the checks fail or something
  is refused, and `/ship` offers `/check` when a hand edit breaks the quick gate. A new quick test
  (`tests/skills-offered.test.mjs`) fails when a command is named by no other skill, no tool's output and no rules file.
- **4.6.0**: **a session mid-build: a clash with main comes out early and is settled once, the dev server starts on the
  session's own settings, a kit fix reaches open sessions at once; a sensitive folder covers its files.** From one real
  session, where a sign-off covered one file of a folder, signing took four tries and a finish needed a rebase by hand.
  **A sensitive folder covers its files** (`lib/signoff.mjs`): `src/server/accounts/` in `sensitive.paths` was read as a
  glob and matched none of the folder's files, so the gate passed changes to them with no sign-off. A plain name now also
  covers every file under it, with or without the last slash; an entry that covers no file is named on the gate's *signoff*
  line on every run and by `npm run signoff`. **Check your own list after this update.**
  **`--catch-up` no longer gives up** (`scripts/session-live.mjs`): loose work in a file main also changed stopped it with
  nothing changed, so the clash only came out at `--finish`. That work is now saved as a `checkpoint:` commit on the session's
  own branch and main is merged in. A clash in what a script writes is settled by itself (the map's pages made again, the
  sign-off rows of both sides kept); a clash in other files is left open in the folder and named, the builder settles it
  there, and the same command goes on. `--finish` settles the same generated files in its rebase; for any other clash it
  changes nothing and points to `--catch-up` instead of a rebase by hand.
  **The dev server starts on the folder's own settings**: `--serve` (and the checks `--finish` runs) take every name the
  folder's `.env` sets out of the shell's environment first, so a `PORT`, `HOST` or data folder left set in the owner's
  terminal no longer sends a session's server to the main folder's port or its real data. **`--serve <topic> --lan
  --copy-data`**: on the Wi-Fi for a phone (the address is checked and printed, with the one firewall line Windows needs) and
  on a copy of the real data kept outside the folder; nothing is written into the session's `.env`, and both end when the
  server stops (`"serve"` under `session` names other settings than `HOST` and `DATA_DIR`). **The server `--serve`
  started is recorded**, so `--finish`, `--remove` and `--drop` stop it whatever port it took and the folder can go.
  **The kit's tools from the main folder** (`lib/frommain.mjs`): a session folder whose kit is older than the main folder's
  runs the gate, the sign-off and the session script from the main folder (one line says so), so a kit fix no longer waits
  for main to be brought in. **The scope check counts what belongs to the change**: a test that reaches a file the spec
  names, a file only such tests import, the docs index and the owner's sign-off row need no line in the spec. **Quieter
  gate**: git's own warnings ("LF will be replaced by CRLF", once per file on Windows) stay out of its output.
  **Pictures as a phone** (ui module, `shots.mjs --phone`): the page is shown as on a touch phone (a mobile screen with
  touch), so an app that picks its phone layout by the device, not by the width alone, shows that layout; `/ui`'s phone
  pictures use it.
- **4.5.0**: **the kit learns from what shipped: cards measured against their labels, a clean-up offered right before the card
  that needs it, two designs for a large card.** Until now every suggestion came from one look at the owner's labels and at
  the code; nothing looked back at what a card turned out to be.
  **What each card took** (`npm run shipped`, `lib/shipped.mjs`): `session.mjs --finish` keeps a record per feature by
  itself: the lines and files of the change, the days, the cards' effort, area and type, the tokens used in its session
  folder. `/ship` adds what only the builder knows (`--note`): how often the owner sent it back, what the fresh review found
  by kind, and at most three files that made the card harder than it had to be, with why. The records are a line each in
  git's common folder (no commit; they stay on this computer). **The ranking measures effort**: once small and one other
  label have five shipped cards each, a medium and a large card count as what they really were here instead of 2 and 4, and
  a card in an area whose cards run 1.4 times their label counts as that much more; the card's reason says "measured".
  **The retro reads the records** instead of asking the owner to remember: the usual size per label, the cards two and a
  half times their label, an area that runs big, a kind of finding the review made on three of the last eight reviewed cards
  ("the plan is not catching it"), the files in the way of two cards. `/review` ends each finding with its kind so they add up.
  **A card joined to the code** (`lib/cardcode.mjs`): `npm run board -- --next` and `--show` print a `code:` line when a card
  is likely to change a file the code's state already points at: a path the card names, or a file half of the last eight
  shipped cards of its area changed, that is changed often and too big, changed often with no test, in an import circle, or
  in the way of earlier cards. It says what to do first, or names the open code health card that is that work; `/next`,
  `/work` and `/spec` pass it on, so a refactor is offered at the moment it pays. A file that got in the way of two shipped
  cards is also one of the things `npm run health` and the code health goal say to work on. **Two designs, drafted apart**
  (`/spec` step 2): for a card that `npm run levels -- --needs designs <effort>` says yes to (the new process level
  `designs`: large cards in a pilot and in production, none in a prototype) or a change that is hard to undo, two subagents
  draft a design each without seeing the other's, one the smallest change and one the end state; they are compared on the
  same five lines, and the one not taken goes on the spec's new "Design not taken:" line, which `/review` checks the build
  against.
- **4.4.0**: **one goal at a time, with a finish line; the product on the portal's first page; no terminal window from the dev
  server.** From a real board: 333 open cards in 16 areas, 8 in progress, 254 without a value, and `/next` offering the three
  best of all of them, so every day was a bit of everything and work got lost.
  **Goals with a finish line** (`npm run board -- --focus`, `/tidy focus`): with the app map the kit measures each kind of
  request (`docs/REQUESTS.md`: its page's cases that are built, and the weak and missing ends of the steps it runs through, from
  `kinds` in `docs/flow/map.js`), each part of the app (its ends), and code health (the baseline's numbers and the flaky list),
  and suggests four: what is due, the one closest to its finish line, the biggest ("A hike to a top: 14 of 26 done; 8 cards, 3
  things with no card yet"). The owner picks one; until it is done `--next`, `/next` and `/work` offer only its cards, and its
  count moves as they ship. A kind with no page yet starts with writing it; things left with no card get cards in `/tidy focus`.
  Without the app map, a block of five cards of one area (`--focus --areas`). **The direction follows the phase**
  (`DIRECTION` in `lib/focus.mjs`; `direction.goals` in `workflow/levels.json` is the owner's): in a prototype the product
  itself; in a pilot what users reported (`feedback` cards) comes first; in production what the running app reports (`alert`,
  `error`, `incident`). **Code health gets its turn**: it is due when a number got worse since the goal was last picked, or
  after eight shipped cards with no card closed under the new area `area: Code health` (an update adds it to the board's areas).
  **A limit that holds**: `npm run board -- --room` exits 3 when `board.wip` cards are in progress; `/work` and `/build` stop
  and ask which to finish or park first, and `--next` says STOP. **New cards wait for a yes**: a card an agent makes on its own
  (an open point, something noticed, a spec's end-state step) gets `to sort` (`--add ... --unsorted`) and is never offered until
  the owner lets it in (`--unsorted`, `--accept`); `--expire` lists the cards untouched for eight weeks and `--expire --yes`
  closes them (reopenable). **Where you stopped**: `--stopped "<line>"` (`/ship` and `/build` write it) opens the next
  `--next`, followed by the cards in progress and the ones waiting to be tried. **`/sweep`: every card, once**
  (`npm run board -- --sweep`): one theme at a time, 25 per round, the most incomplete first: what to close, merge or split,
  and the area, type, value and effort each one lacks, each round for the owner's yes. It travels with the `tidy` part.
  **What the code says to work on** (`lib/hotspots.mjs`, at the end of `npm run health` and in the code health goal): each
  suggestion names its files, its numbers and the principle behind it: a file changed often that is also too big ("refactor
  where you work": 87 commits in 90 days on a 601-line file in a real project), files changed often with no test ("a test
  before the change"), flaky tests, import circles; an area with three or more open bugs is a goal of its own ("stabilise
  before you build on it"). **Cards that go together** (`lib/together.mjs`, `npm run board -- --together`, and in `--next`):
  the script proposes it instead of the owner having to see it: small cards on the same part of the app in one session, a
  card right after the one it needs, bigger cards of different parts side by side, each with its `/work` command; `/work`
  still checks it against the cards and the code. **Scripts agents kept writing from scratch** (ui module): a session wrote
  eight throwaway files to find a page that kept every route it had drawn. `workflow/scripts/browser.mjs` is a headless
  Chrome or Edge to drive from a script (`openBrowser`: `go`, `ev`, `until`, `shot`); `workflow/scripts/memory.mjs` repeats
  one round of what the owner does and says whether the page grows every round, and with `--detached` what it still holds;
  `workflow/scripts/weigh.mjs` says what a Vite build weighs by folder, package and file. `/debug` points at them.
  **The portal opens with the product**: the README's pitch and first paragraph, *What it does* (the guide's parts as links),
  then what you are on (the goal and its count, the cards in progress), and only then the workflow's numbers. Every doc the kit
  wrote is in one folded group at the end of the menu, and a template nobody filled in is under *Not filled in yet*. **Fewer
  docs installed**: the tool radar, the common parts (email, payments, uploads, jobs, time), APIs and frontends join the kit's
  library (`npm run library`): a new project gets them when a card needs one; a project that has them keeps them.
  **No terminal window from the dev server**: `session.mjs --serve` started `npm run dev` detached, and on Windows a detached
  process has no console, so cmd, npm and the server each opened a visible window (measured). It now starts through a small
  hidden launcher (`lib/hidden.mjs`) whose console has no window, shared by everything below it; the launcher sits in the temp
  folder, so it never holds the session folder open.
- **4.4.3**: **an update of an old project is whole again, and a failing session test says why** (the self-test on GitHub was
  red for both). **A section of CLAUDE.md from before the markers gets them even when its words are already the kit's**: the
  update skipped it as "nothing to change", so it stayed unmarked and no later update could keep it current. **The kit's own
  text never fails the project's size budget**: when bringing the kit's parts of CLAUDE.md up to date makes the file longer,
  its budget grows by exactly those bytes (as it already did for the longer doc paths). The self-test's old project no longer
  counts the network guard on the kit's own test command (4.2.0) as a lost setting. **Session tests**: every step that must
  work (`ran(...)` in `session-repo.ts`) fails with what the script printed; a start or finish that failed once under load
  on Windows said only "not ok", so its cause could not be found.
- **4.4.2**: **a sign-off works in a session folder made before the signer was on main.** `npm run signoff` looked for your
  key only in the folder's own `docs/company/SIGNERS.md`; a session started before the first signer was committed on main has
  an older copy, so it refused a signer the gate itself trusts ("your key is not in SIGNERS.md"), and the copy had to be
  brought over by hand. The tool now reads the list where the gate reads it: where the branch left main, the local main
  itself, and the folder's own copy.
- **4.4.1**: **`npm run signoff -- --init` no longer crashes after making the key.** It read the public half back out of the
  key it had just written, which is encrypted, so OpenSSL asked for the passphrase itself and failed ("interrupted or
  cancelled"); every later sign-off would have failed the same way. The public half is now written beside the key
  (`signoff-key.pem.pub`) when it is made; a key that has none yet (made by 4.4.0 or earlier, or copied from another computer)
  gets it on the next `--init` or sign-off, after the passphrase is asked once. `--show-key` says so instead of crashing.
- **4.3.2**: **a code comment no longer looks like a write to the owner's files**. The stop-points hook read a lone `*` or
  `**` as a glob of every file, and those stand in every doc comment (`/** … */`), CSS rule and sum: any command that wrote
  one source file and had a comment in it was refused as writing `workflow/levels.json` (eight times in one real project's
  day). A glob now counts only when it could name the file where it lives (`workflow/*`, `*.json`, `docs/company/SIGN*.md`
  still do; `docs/guide/*` does not), and a `[` in a command no longer breaks the check. **A failing test shows its cause**:
  the quiet reporter cuts a long failure message to its first lines and its last ones, where a command's error is, instead
  of the first twelve only.
- **4.3.1**: **the skills, written to be followed**, now that the budget no longer squeezes them. Every skill and its helper
  files (`try-it.md`, `several.md`, `together.md`, `setup/when.md`) has a heading per step, one action per line and one
  condition per bullet; the long prompts and commands stand in their own blocks. Step numbers and what each step does are
  unchanged, so a project's own `.claude/project/<command>.md` ("after step 3") still lands in the right place, and every
  command, path and stop word is still there. **The review sees the new files**: `/review` and `/ship`'s one reviewer read the
  diff from the merge-base and the files git does not know yet (`git ls-files --others --exclude-standard`), never by staging
  them (that would make a later `--catch-up` refuse); before, a feature made of new files was reviewed by its edits to old
  ones only, and `/ship` step 3 missed a new doc. Both use the merge-base diff, never `git diff main`. **The sign goes in with
  the feature**: `/ship` writes the *How we will know it worked* line into `docs/PRODUCT.md` before `--finish` (step 6), not
  after it, where it was left behind. `/review` follows the phase line (a baselined file that grew is a *Later* item in a
  prototype). `/spec` step 6 and the `/ui` description say where the build happens now; a card with no effort label counts
  as medium in `/ship` too.
- **4.3.0**: **a prototype moves at a prototype's pace, and flaky tests are seen instead of retried away**, from a week of a
  real project's history (55 workflow commits against 59 product ones; 4.4 docs files touched per feature). **The phase sets
  the ceremony, not only the gate**: `workflow/levels.json` gets two more process steps, `review` (from which card size `/ship`
  starts a fresh reviewer: large cards in a prototype, medium and up after) and `upkeep` (from which size the user guide and
  the app map are kept up in the card itself: never in a prototype, every card after). Below it they wait for **`/docs
  catch-up`**, one pass over every feature since the last one, which `/next` offers once five commits wait. **CLAUDE.md says
  what the phase loosens**: a generated block at the top of *Code structure* (`npm run map` fills it from `levels.json`) names
  the code rules that are advice in this phase, so agents stop treating "never add to a baselined file" as a stop in a
  prototype; rule 1 no longer says the gate fails. **A step is the default in a prototype** when the end state is bigger than
  the card; the End state line and its card are still written. **One fresh reviewer**: the review and, when the spec flags
  it, the security review are one Opus subagent reading the diff once. **Small and medium cards are built in the `/build`
  chat itself**, so a feedback round is paid once; a large card, an Opus build or a sensitive file still gets its subagent.
  **`/work bugs`**: the open bugs in one session and one commit, each first as a failing test row; in a prototype a bug that
  breaks no core flow is marked weak instead. **Measured doc sizes**: CLAUDE.md's list of the docs too big to read whole is a
  generated block (`bigdocs`), so it can no longer say 16 KB for a doc of 54; an update turns a project's own bullet into it.
  **The stage commands stay out of every chat** (`/setup`, `/launch`, `/market`, `/advise`, `/arch`, `/secops`:
  `disable-model-invocation`): the owner types them when `/next` says so. **Flaky tests**: the gate keeps passes file by
  file, also after a failed run, so a second attempt runs only what failed; a file that failed and then passes with the same
  code under it is flaky by definition and goes on a list shared by every session (`workflow-flaky.json` in git's common
  folder), printed on every gate run with what failed and the card to make (its text keeps the whole failure, so a false alarm from a
  changed computer shows at a glance), until it has passed ten times in a row, counted in every session, with no failure between
  (a failure sets the count back; one pass proves nothing, since a picked test always has changed code under it). The builder is told a test
  that fails with nothing changed under it is reported, never rerun hoping for green (CLAUDE.md, rule 9). A new quality check,
  **`waits`**: a test line the change adds (by its number in the diff) that waits a fixed time (`setTimeout(r, 20)`, `sleep(50)`, `time.sleep`) is advice in a
  prototype and fails from pilot; `wait-ok: <reason>` keeps one that must stay. **Gates share the computer**: while other
  sessions' gates run their tests, `node --test` gets `--test-concurrency` set to this gate's share of the cores
  (`commands.testConcurrency` for another runner). A failed run keeps only what really ran: the files go in batches of 300
  and a batch after a failing one never runs, so it is neither passed nor failed. **Code is written only in a session folder,
  held by a hook**: an agent's Edit or Write of a code file in the main folder is refused (`stop-points.mjs --edit`, a new
  PreToolUse hook on Edit, Write, MultiEdit and NotebookEdit); docs and settings, ignored files and every other folder go
  through, and `session.mainEdits: true` turns it off for a project that edits code there. Everything under `docs/` counts as
  a note now (the app map and its data too), so a `/docs catch-up` in the main folder never stops `/ship`; a script there
  that node runs (`.mjs`, `.cjs`, `.ts`) stays code. A known limit: a shell write (`sed -i`, a redirect) into the main folder
  is not seen by the hook; `--check-main` stops it at `/ship`. **`/docs catch-up` keeps its own
  marker** (`docs/.caught-up`, the last commit it covered), so a card that updates the guide itself hides no earlier feature (after the owner's squash it
  goes by the marker's date).
  **Your own rules are named**: an update lists each line of CLAUDE.md or `.claude/project/*.md` that still asks for the guide
  or the app map in every card while the phase lets them wait (yours win; nothing is changed). **Fix**: `session.mjs --push`
  when someone pushed in the meantime replays the finished features and checks them, and threw instead (`runChecks` was not
  imported); a test now covers that path.
  **The stop points are checked after every update**: the report ends with a loud `THE STOP POINTS DO NOT START` line when
  `stop-points.mjs --status` fails (a file it imports is missing, as after a half-applied update), and `npm run health` shows the
  same; a hook script that cannot load lets every commit, push and main-folder edit through, since Claude Code blocks only on
  exit code 2 (making the hook fail closed is a card of its own). **The root CLAUDE.md budget is 20 KB** (was 14.5 KB; an update
  raises a budget still at the old default), and the lines the kit generates no longer count: squeezing the rules under the old
  limit made them harder to follow, and one misread rule costs a feedback round. The limit that matters is attention, so the
  root file holds only what every chat needs; a rule for some work goes in a skill or a folder file (those stay at 4.5 KB). The
  phase line is written in full words.
- **4.2.0**: **less waiting, fewer surprises, from what real sessions reported.** **No run twice on the same files**: a green
  `gate:ship` records the files it passed on, a second `gate:ship` on them stops at once and says so, and `--finish` checks only
  what changed since: nothing when main did not move, the quick gate on what the rebase brought in when it did (about 15 minutes
  of repeat runs in one ship). **`--finish --subject` commits what is left** itself: it went into the one squashed commit anyway.
  **The security review reviews the feature**: `/ship` hands a fresh subagent the session's own diff, never the folder the chat
  runs in (which reviewed main's newest commit). **Tests never reach the network**: every TypeScript test run loads
  `workflow/tools/lib/testnet.mjs` first; a connection to another computer, or to this computer's dev servers unless the test
  listens there itself, fails the test file and names the address (a stand-in browser at `http://127.0.0.1:8787/` had been loading
  a help video from the running main server); an update adds it to test commands still as the kit wrote them.
  **`npm run gate -- --only <files>`** for one builder of several: the type errors in its own files, and the tests that reach them.
  **Every session removal checks the main folder's command shortcuts** (`node_modules/.bin`) and puts them back with `npm rebuild`
  when one is gone. **Rule rows stay short**: `docs/ARCHITECTURE.md`'s table gets a column for the check and a folder or pattern
  for who keeps to the rule, never a list of files; a cell past 200 characters gets an advice line when the doc changes. **The spec
  moves by itself**: a new session folder gets it, `--finish` deletes it and its try command in both folders. **A refused shell
  edit says what was seen** (a write and `levels.json`'s name in one command) and how to get past it. **No console windows
  flickering on Windows**: every kit command hides the window of each process it starts (`workflow/tools/lib/nowindow.mjs`).
  The builder's report already ends in four short parts (4.1.0).
- **4.1.0**: **the best design, not the quickest patch**, for app code, infra and docs alike. Every spec names its **end
  state** near the top (`End state: <the best version>. This spec: <is it | a step toward it, because ...; the rest is card
  #n>`), and the gate refuses an approved spec whose line is missing or empty (a new quality check, `spec`; a step with no card
  for the rest gets an advice line). `/spec` labels every design choice *end state* or *a step* and recommends the end state; a
  step only for a named reason (another card first, far bigger than the card, no tests yet), and then the end-state card is
  made in the same go with its `Depends on:` line. A special case beside a rule that could take it, or a second way of doing
  one job, is never the end state. **A split or refactor the end state needs is planned, never worked around**: in the
  feature's commit when it fits, else a refactor card done first (CLAUDE.md, rule 6, which no longer forbids a refactor
  commit). CLAUDE.md says small steps are about one commit, never a reason to pick the smaller design. `/review` asks whether
  the change moves toward the end state or leaves two ways of doing one thing. **Open points become cards**: the builder's
  report ends in four fixed parts (Done, Tests, Questions, Later); every *Later* item is made a Backlog card at the hand-over
  without asking (a twin of an open card gets a comment instead), and every question comes as a choice with a recommendation,
  never a bare "not sure about X". **The hand-over is plainer**: each try step says exactly what to type and exactly what
  should appear, a word that needs explaining gets an example instead, and the owner should need no follow-up question.
- **4.0.4**: **dropping a spike leaves the main folder's modules alone.** `session.mjs --drop spike-<topic>` removed the folder
  with `git worktree remove --force` while its `node_modules` link was still there; on Windows that followed the link and
  emptied the main folder's `node_modules/.bin` (`'tsc' is not recognized` in the next gate; `npm rebuild` put it back). The
  link is now taken away by itself first, as `--remove` and `--finish` already did, and `--push`'s temporary folder does the same.
  A test drops a spike with uncommitted work and checks main's `node_modules/.bin` is still there.
- **4.0.3**: **the gate's audit checks what ships** (`npm audit --audit-level=high --omit=dev`). A dev tool's advisory with
  no fix yet (picomatch, through knip and Vite) failed every TypeScript project's gate for code no user runs; the weekly security
  scan (OSV-Scanner on the lock files) and Dependabot's alerts still report the dev tools, and /next shows a security alert first.
  An update changes the audit check only where it is still the kit's own command. **A test file that fails as a whole says why**:
  the quiet reporter shows its exit code and the last lines it wrote to stderr, not only "test failed". **Fixes from the full
  self-test**: a session test still expected the `gate:all` wording; the serve test checks a port is free on every address, not
  only 127.0.0.1; the production module's shutdown test waits until the shutdown is done instead of a fixed 60 ms.
- **4.0.2**: **the portal's front page says it in a few words.** Each item is a short title with its command as a chip, not a
  sentence with brackets: "Errors you can see" with where it is done under it, "Look back on the 3 changes shipped" with `/retro`
  and "10 minutes", "4 in progress, the limit is 2" with "Finish one first", "#106 and #105 look the same", "#382 and #392 score
  the same. Which first?". The tools give the short forms as fields (`stage.mjs --json`, the phase needs' `short` and `how`, the
  board decisions' `title` and `hint`); on the command line they keep their full sentences. "Changed lately" lists titles without
  the project's name, as the sidebar does; the board's time is to the minute.
- **4.0.1**: **the portal's doc pages read comfortably.** Light by default, whatever the computer's setting (dark text on the
  white surface reads lighter over long docs; dark is one click away and remembered), the doc on the style sheet's surface colour
  and the sidebar on its page colour. Prose ends at one measure (about 68 characters), headings and their lines included; the
  style sheet's next sizes up for h2 and h3, space between list items, inline code in a quiet monospace that wraps, tables at the
  ui size with short columns kept from wrapping, code blocks with their `# comments` dimmed, line height 1.6. The sidebar shows
  each doc's title (the project's name taken off its front), in 32 px rows (44 on touch); the line above a title is its path; a
  centred picture keeps to the text column; links in tables and link lists underline on hover; a long doc gets "On this page"
  beside it on a wide window. The font is the file the project's app loads (width and weight). **A doc read as it is**: a code
  fence it never closes ends at the next blank line or heading instead of turning the rest of the file into code, and every
  line ending (CRLF, CR) is read.
- **4.0.0**: **the kit works in phases and has a portal** (3.4 to 3.5 brought them in; 4.0 finishes them). **The portal wears the
  project's own style sheet**: `docs/STYLE.md`'s colours, found by what each token's use says ("App background", "Panels, cards",
  "Text on yellow"), so no project renames anything; its font, from the project's own `@fontsource` package, so it shows offline;
  its sizes, condensed voice and radii; light and dark as the sheet gives them, with a switch. No style sheet yet: a plain look, and
  a line saying `/ui` writes one (the `ui` skeleton now names the uses the portal reads; `/portal` offers to make it first).
  **At a glance, redesigned**: four numbers (the phase, shipped this week, board decisions waiting, cards without a value); the
  board as a page, not sentences: a tie as a question, the next cards with value, effort, feasibility and score in columns, what
  waits, what needs a decision (`npm run board -- --next <n> --json`); the next phase's needs as a numbered list with "1 of 2 done"
  (`npm run phase -- --json`, `needsFor`); what is worth doing now; the latest decisions and what changed, marked "New" since your
  last visit. Commands are chips that copy on a click, card numbers open the card, the one primary button is "Tidy the board"
  when the board needs decisions, a quiet part (no tie, no warning) is left out, and an old or failed board answer says so. Doc
  pages in the same look; the sidebar keeps the docs opened lately.
- **3.5.0**: **the docs portal: `/portal` (`npm run portal`).** Every doc of the project in one page in the browser, with what
  matters now at the top: the phase and what the next one still needs, the stage, the next cards on the board, the latest
  decisions and the docs that changed lately. A menu grouped as the docs index groups them (the kit's guides marked), links
  between docs that work, search over all of them, and the file map and the app map one click away. Read-only and live: each
  page is made from the files when it is opened, an open tab reloads itself when a doc changes, and the board and the stage
  are asked in the background every five minutes, so a page never waits on GitHub. It starts in the background when it is not
  running and opens a new tab; it listens only on 127.0.0.1, on its own port (`portal.port`, else the main port - 1, outside the
  session range, so a session's finish never stops it), and serves only files git knows (never `.env`). No new packages.
- **3.4.3**: **the whole suite runs only when it is needed.** CLAUDE.md's Commands said "npm test ... Run before every commit"
  and "gate:all ... run before --finish", so an agent ran everything whatever the phase: new projects get `npm run gate` while
  building and `npm run gate:ship` for /ship, and an update rewrites those two lines in an existing CLAUDE.md by what they say (its
  own wording kept, never longer). `workflow/levels.json` and the gate's baseline go on `ignoreChanged`, and with the specs they no
  longer count as kit machinery: changing one runs neither the whole suite nor the kit's tests. **`"cache": "all"`** in
  `levels.json` (off by default) lets `--all` and a pilot or production /ship skip what passed on this computer with the same code
  (a second full run on a real project: 289 s to 25 s); GitHub runs everything. **The kit's slowest test files are split** in two,
  so their halves run side by side (the slowest group 61 s to about 30 s).
- **3.4.2**: **main comes into a session mid-build: `session.mjs --catch-up <topic>`.** A fast-forward when the session has no
  commit of its own, a merge when it has (`--finish` squashes it away); the loose work stays as it was, `git add -N` files too (no
  stash); a conflict stops it with nothing changed, one only in the map's pages is settled by making the map again. It commits
  nothing of the session's own work, so it needs no "done"; the /build builder uses it instead of `git stash`, `git merge` or
  `git rebase`, so a review no longer sees failures main has fixed. **"finish it and make a card" counts**: the stop points take
  the word with other work after it, not when that work must come first ("and fix the header first"). **`--serve` asks again
  3 s later** before it says the server runs; one that answered and stopped is said, with its last lines.
- **3.4.1**: **a session's finish no longer stops another session's server.** The stop now checks whose server it is: the
  listener and the node/npm/tsx processes above it, by their command lines (and, on Linux and macOS, their working folders). One
  that names this session's folder is stopped; one that names another folder of the project (the main folder, another session:
  a live session's vite or tsx names its own folder through node_modules/.bin) is left running and named; one that names no
  folder is stopped as before. So a leftover folder whose .env has a live session's port no longer takes that server down on
  --finish or --clean. **The session tests stay off the real session ports**: `WORKFLOW_TEST_PORTS` is 10000 by default (the
  throwaway sessions use 18788 up, not 8788 to 8999, where a project's real sessions run while its tests do); 0 is the real
  range again. The kit's self-test starts its projects from 10000 too.
- **3.4.0**: **phases: fast while you prototype, strict once people rely on it.** `workflow/levels.json` has a `phase`
  (`preset` before, still read): `prototype`, `pilot` or `production`. Each sets the quality checks, the process weight and how
  much `/ship` runs (`npm run gate:ship`: the tests the change reaches in a prototype, the whole suite in pilot and production;
  GitHub runs everything after the push either way). The phase follows facts read from the project, never a reminder on a
  timer: other people can open it or it keeps their personal data (pilot), it takes money or has a production address people
  rely on (production). `npm run phase` shows the phase, the facts and what the next one still needs (`--ready`); /next shows it
  in one quiet line and says a new fact once, and once when the phase is stricter than anything depends on. A deploy to a
  production environment is refused until the phase is production (smoke and rollback always go); /launch says what that means
  and what is missing. Only the owner switches. New projects start in prototype; a project without the file stays production.
  **A faster gate while you build.** A picked test that passed on this computer with the same code under it is skipped (`--fresh`
  runs it; never for the whole suite or on GitHub). `"reach": "direct"` picks only the tests that import a changed file. The
  typecheck keeps its notes between runs (`--incremental`, `.tsbuildinfo`; an update changes a typecheck script still as the kit
  wrote it). `--finish`, and `--push` when someone pushed meanwhile, run the quick gate on what the rebase can have broken, not the
  whole suite again. **How many cards at once**: `/build a b c` starts `board.wip` topics when it is set (3 otherwise). **Fixes**:
  an update no longer calls kit files the project's own when the project has a doc of a module it left out (its own
  `docs/SECURITY.md` without the security module: five files listed on every update); the gate's advice test passes in a project
  that loosens a check.
- **3.3.1**: **`map --check` passes on a Windows checkout.** With `core.autocrlf=true`, `workflow/record` has CRLF line endings,
  so no line matched and the docs index lost its "(the kit's)" marks: the gate went red on map, on Windows only. A shared
  `lines()` (`workflow/tools/lib/text.mjs`) splits on LF or CRLF, and the reads of checked-out files go through it (the gate's
  advice on new files, the Renovate pin test, the kit's self-test). **`--finish` commits every page the map writes**: it
  committed only `docs/MAP.md` after the rebase, so a docs index (or infra map, or generated block) it rewrote stayed in the
  folder and the folder could not be removed; a rebase conflict in the file map stopped the same way when the map rewrote the
  index too. Now all of it goes into the feature's commit. A folder that still cannot go no longer stops the finish: the
  feature is on main, so the card is told and the folder is named with its `--remove`. The "commit first" stop says any
  message will do (`--subject` puts the approved one on the commit).
- **3.3.0**: **how strict the kit is, written down and yours: `workflow/levels.json`.** Three kinds of rule, each treated its
  own way. The safety stops (commit and push wait for your word, the sign-off, secrets, leaks, migrations, the AI wrapper, the
  image, the network, the packages, typecheck, tests) have no level: on, or the part is not installed. Each quality check
  (layers, size, untested, docs... and the project's own `checks`) is `fail`, `advise` (said, and the gate passes) or `off`.
  The process weight follows the card's size: from which effort a spec, a pitch (/shape) and a UI board are needed (/work's light
  route, /spec's pitch step and /ui's board ask `npm run levels -- --needs`). A preset fills it in (`production`, `prototype`),
  the file's own lines win. Only you change it: the agent's settings deny the file and the stop-point hook refuses a shell write
  to it; the gate prints what is loosened on every run (`--advice` too), so a quiet project never looks cleaner than it is.
  **What the product is used on is decided at the start**: `project.surfaces` (web, web-phone, phone-companion, phone, desktop,
  cli, api), asked first in /setup. It sets the widths /ui draws and checks (`npm run surfaces -- --widths`: no phone width for a
  web app on a computer, only the phone for a phone app), whether pages are weighed and tested in a browser (only with web pages),
  and a phone or desktop app as an app of its own (`apps/mobile`); the gate checks the list makes sense. **For projects already
  on 3.2.1**: the budget counts CLAUDE.md as committed (a Windows checkout's 
 made every one fail); the kit's hooks and rules
  are in the tracked .claude/settings.json (moved there from settings.local.json, which is often not in git); a path setting
  (`ui.tokens`) is not a password; knip.json gets the build's start files and `workflow/**` in place of the kit's pre-3.0 places
  (the files package.json's scripts run count as start files too); --kit-path with a copy keeps kitRepo= and finds the version's
  tags in the clone; a kit update's spec says "the kit's files" once; the kit's own tools (knip, tsx...) are never asked for in
  docs/STACK.md; docs/design/notes/ holds only notes; the two dev-server tests no longer count processes (Linux has one).
  **The board's --next ranks by worth**: a card's value for the effort plus that of the cards it unlocks, so unlocking a card of
  little value no longer puts a low-value card above the best one.
  And **a description is not approval.** "Let riders mark a ride as done", "add a filter for rides that are done", "the
  status should read done", "rename the button to commit" and "/ship done-button" each gave three hours of commit permission. Now
  the word counts only on its own or after a short approving lead-in ("ok", "yes", "it's", "that's", "all", "we're", "go ahead
  and"), every place the word stands in a message is weighed, and a slash command's arguments never count (the skill asks, and
  the answer is its own message). A turn Claude Code marks as typed by the person counts even when its recorded text differs
  from what the prompt hook saw (an image, an @file); the fingerprint is needed only where that mark is missing. The gate says
  when a sign-off counts only by a signer on the local main, and the guide says why that is a convenience and GitHub the lock.
- **3.2.2**: **only what you typed says "done".** The stop points' transcript reader took any user turn, so a summary after
  /compact or a task notice that said "all done" granted a commit; now a turn counts only when Claude Code marks it as the
  person's (`origin: human`, checked against a real transcript) and the prompt hook saw it (it notes a fingerprint of each message,
  and runs on nothing else). "Well done", "you said it was done" and "done, but the footer is still wrong" no longer count; git
  cherry-pick, revert, am and rebase are held like commit; a redirect is refused only when it writes into the record (reading it
  into /tmp is fine). **The secrets check no longer lets a file off**: 3.2.0 passed any connection string in a compose file or an
  example env file, a real one included; now only a password that is the user name again on a compose service passes, in any
  file. **The first signer counts once committed on the local main** (`session.mjs --commit-notes`), before any push. The server
  answers a broken %-escape with 400, and counts page files apart from routes (ten times the routes' allowance). /arch and /retro
  have scenarios: every skill has one (23). The top-level check counts steps, not a table of data (the scenario
  table no longer counts; the gate's known stretch is 96 lines, from 147).
- **3.2.1**: **the skill scenarios test what they say.** Their project had none of the parts most of them use (a lean install:
  no /launch, /market, /ui, /shape, /spike, /tidy, /estimate, /advise or /secops), so those scenarios would have passed by the
  command not being there; the project now has every part they use, and a scenario whose command is missing fails. Three more
  (/launch asks before it writes, /market spends and publishes nothing on its own, /ui draws its board before any app code): 21
  in all. The kit's own top-level code keeps to the 60-line rule at a stretch (the self-test checks it; the gate's steps and
  the scenario table are named as longer and may only shrink). A call that sends data after its path (`api.post('/users',
  body)`) is a client, not a route. Found by GitHub's runners: on Linux a stacked base's checkpoint took the session's
  node_modules link into the commit (the kit's .gitignore now says `node_modules`, which matches a link too, and the checkpoint
  leaves it out), and a Go project's full gate handed `go test ./...` a list of files (a language that picks no tests now runs
  its suite); the Go variant had failed on GitHub since before 3.0.
- **3.2.0**: **sign-offs are signatures.** 3.1.0 said "a sign-off an agent cannot write"; what it delivered was one an agent
  would not write by accident (the key it sealed with was readable, the gate refused real rows on a second computer, and CI took
  any seal). Now each signer has a key pair: the private key encrypted with a passphrase only they know (`npm run signoff --
  --init`), the public key committed in `docs/company/SIGNERS.md`; each row is signed, and every computer and CI checks it the
  same way against the signers on main (a key a change adds counts only when an existing signer endorsed it: `--add-signer`). A
  row sealed by 3.1 is not a signature: run `--init`, commit SIGNERS.md on its own, and sign again. **The stop points read the
  owner's words from Claude Code's transcript**, not from a file an agent could write; "done reading the plan", "a commit button"
  and quoted words no longer count; `/usr/bin/git`, `npm run session -- --finish`, `git merge` and `gh pr merge` are held; writing
  the record, the signers or the note through a glob is refused. The README now says what the stop points are: a stop for an
  agent's mistake, not a lock against one that sets out to get around them (that is GitHub's branch protection). **The kit's
  library**: the guides written ahead of any project's need (the service mesh, paid ads and AdSense, agent-to-agent) are no
  longer installed; `npm run library -- --list` says when each helps, `--show` reads one from the kit, `--add` brings it in on
  the owner's yes, and /advise, /arch, /launch and /market look there first (a project that has one keeps it). **The assembled
  server**: the caller behind a proxy is counted from the right (`TRUST_PROXY` is the number of proxies), an idempotency key is
  done once even for two requests at the same moment and refused with another body, the built pages are served (never the
  server bundle), and an optional `signIn` refuses every route not marked `public`. Path aliases follow `extends` and
  `references` (Vite's tsconfig.app.json), and .vue and .svelte files are code. A client call (`api.get('/users')`,
  `cache.get`, anything in the browser's folders) is no longer a route; a Next.js app without src/ and Python routes get the
  security advice. A dev database (`postgres:postgres@db`, a compose file) passes the secrets check. "How we will know it
  worked" goes in `docs/PRODUCT.md` too, so `npm run retro` reads it without a board, in any wording with a date. The OpenCode
  plugin has a test that loads it and calls its hooks. **18 skill scenarios** (added: the read-only skills, /idea, /tidy, /debug, /setup, /secops, /spike, /work, /shape),
  and the skilltest workflow runs by itself on a change to a skill or the stop points.
- **3.1.0**: **checks that do what they say.** The stop points read the owner's words by sentence: a short "yes" commits
  (never pushes), a question, a condition or another meaning ("push the button") does not count, "wait" takes the word back, and
  each chat keeps its own note. **A sign-off an agent cannot write**: each row of `docs/company/SIGNOFFS.md` is sealed with a key
  in git's own folder and the gate refuses one whose seal does not check out; the hook refuses a shell command that writes the
  record or reads the key (a row signed before 3.1 has no seal: sign that change again). The layer rules, test picking, the
  untested check and the map follow **path aliases** (`@/...` from tsconfig, per app). **One route pattern** for the security and
  the "who is refused" advice (any `x.post('/...')`, Next.js handlers, server actions), and each advice line is quieted only by a
  test about that file. The secrets check catches a password in a connection string and a JWT. The load test and the
  certificate check read production from `deploy.environments` too. **The AI wrapper** reserves the budget before the call
  (calls at the same moment cannot pass the cap), retries with back-off and has a rate limit per user. **Stacking** saves the
  base's loose work as a checkpoint itself, and `--finish --subject` keeps the subject the owner approved (`/ship` passes it).
  **An assembled server** in the production module (`src/server/http.ts`, `server.ts`): security headers, a body cap, a rate
  limit, a same-origin check and idempotency keys on every route; `npm run build:server` makes the image's `dist/server.js`.
  OpenCode gets the **stop points** through a plugin `npm run harness` writes. `npm run retro` lists the "how we will know it
  worked" signs that are due. A multi-turn skill scenario (plan, build, done, ship) and the minimal profile in CI. Lighter
  skills (`/spec` and `/setup` read their conditional rules from `when.md`); the **map module is opt-in** (`--with map`) and
  loads no outside fonts; guides written ahead of a project's need say so. Docs that disagreed with the code now agree (TypeScript
  is the default language, browser tests, API checks, the deploy page, Node 26, the card types, one UI checklist). The kit's own
  code keeps its rules: one gh runner (`lib/gh.mjs`), the OpenCode models in one place, `install.mjs` in steps.
- **3.0.0**: **the kit's own files are under `workflow/`**, so the project's root is the project's: `workflow/config.json` (was
  `workflow.config.json`), `workflow/record` (`.workflow-kit`), `workflow/tools/` (`tools/workflow/`), `workflow/tests/`
  (`tests/workflow/`), `workflow/scripts/` (the kit's scripts that were in `scripts/` among the project's own), `workflow/guides/`
  (`docs/workflow/`) and `workflow/specs/` (`specs/`); `.claude/` stays at the root. An older project moves over on its next update
  (`migrations/3.0.0`: with git, its own text, config, tsconfig, test scripts, lint command and Renovate pattern following; a
  project from before 2.9 gets the docs move in the same pass). **Profiles**: `--profile minimal` (the gate and its checks only),
  `solo` (the build loop, was `--lean`), `product` (everything, the default), `team` (product with pull requests and a review);
  `--with` and `--without` adjust one, and running with another profile moves the project there. **`--uninstall`** takes the kit
  out again, its own files as it wrote them and its parts of CLAUDE.md, settings and scripts, keeping everything the project
  changed or wrote. **Several apps in one repository**: `apps` and `shared` in the config, and the gate runs each reached app's
  typecheck and tests in its own folder; `/setup` decides the shape from the answers. **Extras**: a main branch with another name
  (`git.main`), and gitleaks over what a change adds when it is installed (the `leaks` check). **Skill scenarios**:
  `scripts/skilltest.mjs` runs Claude Code headless on a throwaway project for `/ship` before "done", `/next`, `/docs` and
  `/lesson` and checks what it did (all four pass for real, about $0.13 a run; by hand or the `skilltest` workflow), and a stand-in
  agent proves each check catches a misbehaving one. Found by the self-test on the way: a path rewrite that took hours on a long
  line with no spaces, and a written file looked for with "/" where Windows lists "\" (a new Python project never got its checks).
- **2.10.0**: **the installer converges**: the same command gives the same result on a new project, an existing one or one that
  has the kit. `.workflow-kit` now holds every choice (also the language, the name, the repo and the prefix), so running the
  installer again updates (a flag changes only its own choice; `--force` replaces the machinery and keeps the choices), and what
  no flag or record says is read from the project: its manifest, its git remote, or its own `workflow.config.json` (a project
  from before the record). The kit's place on this computer is in git config (`workflow.kit`), not the committed record; `ref=`
  is the version's tag. The self-test runs it again with no flags after the update and fails on any change.
  **`--dry-run`** runs the same installer on a copy of the project and lists what it would add, change, move and remove.
  **Into an existing project**: each file of the project's at a kit place is named, an existing CLAUDE.md gets the kit's
  marked parts at its end (its own text kept, its budget grown to fit), and `package.json` keeps its layout with its own scripts
  first. **A place for the project's own**: each skill reads `.claude/project/<command>.md` (this project's own steps, saying
  where each goes; never in place of the owner's yes, the gate or a sign-off); the kit's parts of CLAUDE.md sit between
  `<!-- kit:... -->` markers, and an update replaces one only when it is what the project's kit version wrote (from that
  version's tag), so a part the owner changed stays theirs and is named; *This project's own rules* is where `/lesson` writes.
  **Migrations**: the kit's version history moved out of the installer into `migrations/`, one step per version, run once when
  the recorded version is older, each still looking before it acts. **What changed for you**: after an update, each kit
  version's headlines since the project's, the commands whose text changed, and the app map's request group when it changed.
  Each module describes itself in `modules/<name>/module.json`; `gate.yml` is filled in the same pass as the rest (no special
  cases); a part added later takes its "(not installed)" marks out of the project's text. `npm run test:quick` checks the
  installer's helpers in a second (the self-test runs it first). **Build-stage guides with their checks** (testing, data,
  sign-in and permissions: `docs/workflow/TESTING.md`, `DATA.md`, `PERMISSIONS.md`): a migration edited after it was there
  fails, SQL built from a value gets an advice line, and with `security.signIn` a new route without a "who is refused" test
  does too; `/setup` asks about accounts and stored data. **Guides where the kit was thin**: building screens (the four states
  every screen designs, state, data, forms and their messages, accessibility as rules: `SCREENS.md`), taking over existing code
  (the baseline as its own commit, tests that pin today's behaviour before the first change: `TAKEOVER.md`), more than one person
  (the roles, who approves whose plan, two people on one board, review between people: `TEAM.md`), and email, payments, uploads,
  scheduled jobs and time zones (`COMMON.md`), each read by the command that needs it. **The stop points are held, not only
  written**: two Claude Code hooks (`scripts/stop-points.mjs`; an update adds them) note the owner's own "done" or "push" and
  refuse an agent's commit or push without it. **"Not checked" is said**: changed Python, Go or Rust code the security,
  hostile-input and error-rule checks do not read gets a line saying so, instead of a silent ok. **Measured, not guessed**:
  `npm run cost` adds up what Claude Code recorded for the project and its session folders (tokens by model, command and day;
  money only from prices the project writes down), and `npm run coverage` says how much of the code the tests run and which
  files have the most lines no test runs; `/retro` shows both. The kit's prices and free tiers say when they were checked, and
  the self-test fails when that is over six months ago. Two runnable examples to copy: a route test with each refusal
  (`tests/security/routes.example.ts`) and a data test with migrations and a rollback per test (`tests/data.example.ts`).
  **The self-test is faster**: the kit's own tests run once per run, not
  in every gate of every variant, and the longest variants start first (all variants, the messy one included: 3 min 21;
  `--quick`: 2 min 14; `npm run test:quick`: a second).
- **2.9.11**: **the self-test has an old, messy project** (Trailsmith at 2.8 the model): an app with debt (an unused file and
  export, a page over its weight budget), made with the kit of the v2.8.5 tag and passing that kit's gate, then given its own
  settings, a board, an area label, an input folder, a rule in CLAUDE.md and a page of its own. It is updated with this kit,
  does only what the update says, and must then pass the full gate and still have everything it had (`scripts/selftest-messy.mjs`;
  CI runs it). Found by it: the versions check read `engines.node: ">=24"` as "24" and failed it against Node 26; a `>=` is a
  floor now, kept by any newer Node, and the `.tool-versions` an install writes follows the same rule.
- **2.9.10**, from porting Trailsmith (its builder's second list; what only Trailsmith's history causes is left to its own move).
  **An update no longer changes what it should not**: waiting specs, `CHANGELOG.md` and `docs/decisions/` keep the old doc paths
  (the specs are named in the report instead), and a line that already names the new place, a sentence about the move itself,
  is left alone. The old "no docs-only commits" line stays when the project never chose `commits.notes`, and its config then says
  `"with-feature"`, so it commits as before; only a project that chose `"own"` gets the new sentence. Lists the config merge adds
  to keep their layout (a one-line list stays one line), at any depth. A `.tool-versions` the kit adds says the Node the project
  already names (engines, the Dockerfile, `.nvmrc`), not the kit's. **Checks that fit an older project**: page weight already
  over the budget the first time takes that weight as its baseline (`tools/workflow/perf-baseline.json`, 5% room; heavier fails),
  instead of blocking every screen change; the unused check says "install the packages first" when knip is missing; and a
  TypeScript project with no knip config gets `knip.json` with the files its build starts from (a build script's entry points,
  vite.config, index.html), so knip no longer calls the app unused. **A session's packages without touching the main folder**:
  `node scripts/packages.mjs --own` gives the session its own copy (the suggestion now offers both). **Settings, not fixed text**:
  `build-requests.mjs` reads `map.requests` and takes the map's words from the index page (its title, its "## The kinds ..."
  heading, an "On the map: ..." line); `/ui` and `/setup` name the tokens file by `ui.tokens`. Smaller: an added card type says
  to run `npm run board -- --init`; the hidden-by-`.gitignore` warning covers every kit file, not only those written that run;
  the `--card` test commits even when the project's own config already names the board.
- **2.9.9**: **the kit asks where AI could make the app better**, in plain words and always starting from what the project's
  rules let go to a model. `docs/workflow/AI-AGENTS.md` opens with *Where AI could make the app better*: the uses (summarise,
  a first draft, sorting, reading a file, search by meaning, an assistant over the person's own data, the app as an MCP server
  for people's own assistants, data from an MCP server), what each needs and when it is worth it; the model writes words, code
  holds facts, and plain code is the answer more often than not. `/shape` adds one line when a use fits; `/spec` asks "with AI
  or plainly in code?" when the card's job is such a use (and says that `--with ai` adds the wrapper when it is missing). A new
  `/advise ai` panel (AI product engineer, security and data, FinOps, product and time) looks at the whole app, with the
  project's data rules at the top of its brief, and its answer, "none for now" included, is a decision record
  (`docs/decisions/<date>-ai.md`). Once the first version works, `/next` offers that look until the record exists.
- **2.9.8**, from porting Trailsmith (its builder's list). **A test moves a card**: starting a session with `--card` must
  move it to In progress with no board warning (the fixture's missing `cardgraph.mjs` had only shown as a warning). **An update
  keeps every setting**: the self-test's older project has its own extra input folder, and after the update every value of the
  old config must still be there. **The installer remembers where the kit is and what to skip**: `.workflow-kit` records `ref=`
  (the tag) and `kitRepo=` beside `kit=`, `--kit-path` names the real place when installing from a copy, and `stage.mjs --enter`
  says how to fetch that tag when the folder is gone; `--skip <files or folders>` keeps kit files out for good (`skip=`), and
  `--take` takes a folder (`tools/workflow/**`) or `all`. `--check` now goes by the project's remembered choices (lean, parts,
  modules, stages, skips) and the text an install writes, so a fresh lean install reads "the machinery is the kit's".
  **Settings instead of fixed places**: the request pages' places (`map.requests`: `{ index, folder }`), and where the notes left
  in the main folder go (`commits.notes`: `"own"`, a commit of their own, or `"with-feature"`, carried into the session by
  `session.mjs --carry-notes <topic>` for a project that allows no commit of docs alone). An update adds the card types the
  skills offer (`spike`) to `board.types`. The session test fixture takes its folder prefix as an option. And, unsaid until now:
  since 2.8.3 a session's card comment no longer names its port (a link only for a change with a screen, from `--serve`).
- **2.9.7**: **the kit keeps its own size rule.** The two scripts that grew most and carry the most risk are split along their
  seams: `session.mjs` (648 lines) into itself (making, finishing, pushing, listing), `session-core.mjs` (git, the folders, the
  main folder against origin, the board, packages, rebasing, checks) and `session-extras.mjs` (the main folder's notes, `--sync`,
  `--serve`, stacked sessions); `install.mjs` (590) into itself, `install-docs.mjs` (the stages, the doc move, keeping what a
  project's pages point at) and `install-config.mjs` (Claude Code's rules, the config merge, the files written once). Each moved
  piece is unchanged, and gets what it works on as arguments. The self-test fails when any of the kit's own scripts goes over
  400 lines. Fixed on the way: an update again sees a market page an older project kept at its old place (the 2.9.0 path rewrite
  had turned that path into the new one).
  **Typing `/build` is the approval** (asked for before 2.8.3 and lost since): `/spec` and `/work` end with "happy with it? open a
  new chat and type `/build <topic>`: that is your yes", and `/build` records "approved on <date> (by running /build)" and moves
  the card to Ready itself. It still stops when the spec asks an open question or holds a sensitive number without a source, and
  only the owner's own `/build` approves.
  **Faster work is offered, not hidden**: `/next` adds "build these at the same time" when two or three cards to start do not
  depend on each other and sit in different areas (about as long as the longest, about the cost of all of them), and `/spec`
  offers splitting a big card over several builders as a choice of time against cost instead of deciding it silently.
  Both go by the size of the work: cards at the same time only when each is medium or large (two small ones in one area are
  offered as one session instead), a split only for a large card whose packages are each a few hundred lines on their own files.
  **From porting an existing project (Trailsmith)**: the session tests' repos copy what the board library imports
  (`cardgraph.mjs`); the gate workflow says `permissions: contents: read` itself; the installer warns when the project's ignore
  rules hide a file it wrote (a rule once hid `docs/PRODUCT.md`) and adds a `.gitignore` comment only with a line of its group;
  the page-weight check fails, with the setting to write, when the build's files are not where `performance.files` says (it
  passed checking nothing); the unused check (knip) has a baseline like the others (`tools/workflow/unused.mjs`: the first run
  takes what is there, then only new findings fail; an update moves a project still on the old command to it); writing
  `workflow.config.json` back keeps every unchanged key exactly as written (no more reflowed one-line entries); in a session the
  packages check gives the command that puts a missing package into the shared folder without touching the main folder's files
  (`npm install --no-save`); the installer takes the Node version from the project's own `.tool-versions`, `engines`,
  Dockerfile or `.nvmrc` (it named `@types/node` 26 for a Node 24 project); and an update rewrites the kit's own old "no
  docs-only commits" sentence in CLAUDE.md, which contradicted `/ship`'s notes commit.
- **2.9.6**: **updates look after themselves.** The `renovate.json` a project starts with merges small updates (fixes, minor
  versions, pins, the monthly lock refresh; not libraries below 1.0) once Renovate has seen every check on them pass, and Renovate
  merges them itself (`platformAutomerge` off, so nothing merges before the checks ran; GitHub's "Allow auto-merge" is not
  needed). New major versions, Node and the tool images the checks never run (helm, k6, the scanners, in a group of their own)
  still wait for the owner. `node scripts/session.mjs --sync` brings the main folder level with GitHub when nothing is in the way
  (and installs what a merged update brought); `/next` and `/work` run it first. `npm run updates -- --short` names only what
  needs the owner ("1 to look at: alpine/helm 3.16.4 -> 3.22.0, a tool your checks do not run") and counts the rest as merging
  by themselves. A project's own `renovate.json` is its policy: an update does not change it (copy the rules in by hand).
  **`/next` is the safe front door again** (2.9.5 had made it run the picked command in the same chat, on the cheap model, and
  set labels): it changes nothing, offers the next steps in plain words, and says to start the one picked in a new chat (so a plan
  runs on the strong model, in a clean chat). Deciding a tie moved to `/tidy`; the catch-up with GitHub (`--sync`) runs in `/work`.
  CLAUDE.md is lighter: the rules for requests, errors and AI inside the app go into the server's folder note
  (`src/server/CLAUDE.md`, which the production module now starts), so a full install with AI is 12.6 KB of its 14 KB budget
  instead of 13.8 KB. `--update` names the files it rewrote old doc paths in. The changelog left the README for `CHANGELOG.md`.
- **2.9.5**: **`/next` offers instead of naming.** It ends with one question whose choices are the next steps it found (a
  security alert, the stage nudges such as `/retro` and `/advise roadmap`, `/tidy` when the board needs decisions or the map has
  ends nobody plans, and the top card), the recommended one marked with why, and runs the one picked at once, so the owner never
  has to type a command the kit already knew was next. Each choice says in plain words what you will do, what you get and how long ("Look back on
  the week, about 10 minutes: what shipped, what got in the way; each lesson becomes a check or a rule"), the command after it. CLAUDE.md makes it the rule everywhere: a suggestion or a question to the
  owner says in plain words what will happen; a skill name comes after it in brackets at most.
- **2.9.4**, from updating Training Coach: a stage not reached yet keeps the kit docs the project's own pages still point at
  (its filled-in deploy page at the infra guide), a few references deep, so nothing it keeps leads nowhere; and an update rewrites
  old doc paths in the project's text every time, not only when it moved a file (one an earlier update left is fixed too). The
  self-test's older project has its own deploy page pointing at the infra guide, and after the update every doc pointed at
  must be there.
- **2.9.3**, fixes from updating a real project (Training Coach) from 2.8.4. **An update no longer takes kit files for the
  project's own work** when the only change is the doc paths it rewrote itself (a file that matches the kit's stamp once the
  paths are put back is the kit's, and gets the new version). **`docs/PRODUCTION.md` is a build-stage doc again**: it describes
  code a project has from the first day (settings, logs, health), so it is not taken away before the run stage; an update moves
  it back from `docs/run/`. **The move does not fail a project's gate**: when the longer doc paths alone take CLAUDE.md over its
  budget, the budget grows by exactly those bytes, and the update says so. **Errors answer in the web's standard form**: RFC 9457
  problem details (`type`, `title`, `status`, `detail`) plus `code` and `reference`, as `application/problem+json`; the cause
  chain is logged as `causes` by `src/server/errors.ts`, so it works with the logger a project already has; the page reads
  `detail`, and an older `{ error }` body too. **An update adds the helpers a project lacks** (`src/server/trace.ts`,
  `errors.ts`, `src/web/report.ts` and their test), never replacing one, and names each in the code doc that covers its folder
  (`docs/code/web.md`, from the helper's own first comment), so the gate's covers check holds; and a CLAUDE.md section can name the folder note it
  belongs in (the debugging rules go into `src/server/CLAUDE.md` when the project has one). The self-test's update now starts
  from a project shaped like that one: the older layout with the older kit's stamps, `PRODUCTION.md` where 2.9.0 put it, the
  helpers missing and CLAUDE.md exactly at its budget, and it fails when the update takes any kit file for the project's own.
- **2.9.2**: **finding what goes wrong.** Every request has one id (the W3C `traceparent` trace id: kept when a request brings
  one, made when not) on every log line, in the answer (`x-request-id`) and in its calls to other services, and one line when it
  is answered (`POST /api/goal 400 12 ms`): `src/server/trace.ts`. Errors point at the cause: an `AppError` has a code, the words
  a person reads, what the code was doing, the ids and the error it was handling (`cause`), and `answerError` turns any error
  into `{ error, code, reference }` with the details in the log only, the whole cause chain in one line (`src/server/errors.ts`).
  The page turns a failed call into an `ApiError` with one clear console line and sends uncaught errors to the log, capped
  (`src/web/report.ts`). The gate's `errors` check refuses an empty catch and `console` in server code. `--serve` gives the
  command to follow the server's log, readable (`node scripts/logs.mjs <topic> --follow`, `--ref <reference>` for one request).
  **`/debug <what went wrong>`**: from what was seen and its reference to the log lines, the cause in the code, a failing test,
  then the fix; `/spec` asks what the person sees when it fails, `/review` whether a failure would leave nothing to find. A
  module can have more than one CLAUDE.md section, so these rules reach a project that has the first. **The app map steers**:
  `npm run board -- --gaps` lists the map's `gap` and `weak` ends no card is on (and how many decisions name no file), `/next`
  and `/tidy` pass them on (link the card, or make one), `/spec` names the ends a change moves and the file each decision is made
  in, the hand-off names the ends a build moved, and the gate advises when code the map names changed without its node.
  Fixed from GitHub's runs of 2.9.1 and before: the file map makes `docs/run/` when it writes the infra map there (a project
  with infrastructure files before its run stage has no such folder), and the session tests' clean-up waits for a folder Windows
  still holds.
- **2.9.1**: **a stage's docs come with the stage.** A new project has no `docs/run/` or `docs/market/`: `/launch` and `/market`
  start their stage (`node tools/workflow/stage.mjs --enter run|market`, from the kit on this computer, which `.workflow-kit`
  now records), and `.workflow-kit` remembers it (`stages=`). Mentions of a doc not there yet say where it comes from ("comes with
  the run stage: /launch"; a lean project's "with the security module, not installed"), and CLAUDE.md gets them back as links once
  the stage starts. `--update` takes away the untouched copies a stage not reached yet had, and keeps (and names) the ones the
  project changed; a project from before 2.9.1 keeps a stage it already went into. **The roadmap steers**: the stage nudge reads
  `docs/company/ROADMAP.md`'s stage and sign (unfilled: `/advise roadmap`; a month unchanged: has the sign come?). **Every doc
  has a reader**: `/launch` reads the production and cluster pages, `/advise roadmap` the stages page, and every self-test variant
  fails on a doc no skill, tool or CLAUDE.md names, and on a doc pointer that leads nowhere (which found a lean project's skills
  pointing at the security, ui and production modules' docs).
- **2.9.0**: **the docs in folders.** The top of `docs/` keeps the product and how it is built (product, guide, architecture,
  stack, conventions, style, security, setup, requests, the file map and the index); the rest is in a folder per subject:
  `docs/workflow/` (how the kit works with the AI), `docs/run/` (deploy, environments, network, production, recovery and the
  launch guides), `docs/market/` and `docs/company/` (costs, access, privacy, sign-offs, the roadmap, the advisors). One table
  (`doc-layout.mjs`) says where each doc lives. `--update` moves an older project's docs with `git mv`, keeps a kit guide known
  as the kit's under its new path, rewrites the old paths in the project's own files (the waiting specs too) and adds the folders
  to `docs.include`. `docs/README.md` takes its sections from the folders. Every self-test variant fails on an old path left,
  and proves the move: it turns its project back into an older kit's layout before the update and checks that nothing is left.
  **A faster gate**: the kit's own tests (`tests/workflow/`, most of a project's test time: 49 of 53 s on a real one) run only
  when what they test may have changed (a kit update, `tools/workflow/`, `scripts/`, the config, the packages, the skills), on
  GitHub, or with `--kit`; an app change runs only the app's tests, also in `gate:all` (71 s down to 17 s on that project).
  **Packages as the lock lists them**: the sessions share the main folder's packages through a link, so a card that added one
  and landed on main left the main folder without it (a server card's tests could not run). `scripts/packages.mjs` compares
  `package-lock.json` with `node_modules`; `session.mjs` runs it when it makes a session, before `--serve` and after `--finish`,
  and installs what is missing; the gate's `packages` check says it plainly instead of a typecheck error further down.
  **A new rule gets its row**: the spec template asks "New rules" every time (the rule and its row, and then
  `docs/ARCHITECTURE.md` under "Docs that change", which `/ship` holds the commit to), and `/review` asks whether the change
  adds a rule with no row.
- **2.8.5**: **no order by guesswork.** `board --next` says a tie at the top as one ("#11, #12, #14 are equal", marked `=`)
  instead of ranking by card number; `/next` then estimates any missing effort from the code, lets `docs/PRODUCT.md` decide
  what it can, and asks the owner one question whose answer is kept as value labels (`npm run board -- --rate <n> value high`,
  which also replaces an old one). `/idea` always sets value and effort (the card command left the value out), the value from
  the product doc or, when the doc does not decide it, as its one question; `/shape` estimates the effort too.
  The kit's self-test runs its variants side by side (`--jobs`, default 4; each project in its own port range through
  `WORKFLOW_TEST_PORTS`, so one's `--finish` never stops another's test server), runs each project's test suite twice instead of
  three times (the gate runs it; the separate run is gone), and `--quick` checks full and lean only for a routine change (GitHub still runs every variant).
  **The kit nudges at each stage**: `/next` first runs `tools/workflow/stage.mjs`, which reads facts (the first-version cards all
  done and no launch decision: `/launch`, after any card that says it comes before the first deploy; a launch plan and no
  `docs/market/MARKET.md`: `/market`; a week shipped without a retro: `/retro`), one line each, with the command that adds a skill a
  lean install left out. `/launch`, `/market` and `/retro` answer to plain words ("ready to deploy", "get users", "how did the
  week go?"), and CLAUDE.md sends a stage named in plain words through `/next`.
- **2.8.4**: stacking on a session whose built work is not committed is refused with the commit to make (the new session
  would not have had it); and a repo whose remote was added after `git init` gets `origin/HEAD` (set by `session.mjs` whenever
  it fetches), so Claude Code's `security-review` runs in `/ship` instead of falling back to a review by hand.
- **2.8.3**, fixes from trying 2.8.2 on a real project. **Handing a build over to try** follows one page
  (`.claude/skills/build/try-it.md`): `node scripts/session.mjs --serve <topic>` starts the session's dev server in the background
  and waits until the link answers, so the owner only opens it; a change without a screen gets a try command
  (`specs/<topic>.try.*`, never committed) that takes the owner's own numbers; the message is plain words with real examples
  and what they should give, the owner's own numbers, edge cases and what is not in the card. A link only for a change that
  shows something new on a screen: rules, data or an API with nothing to see yet get the try command alone, and a new
  session no longer prints a link by itself. `/ship` commits only a version the
  owner tried: a review fix that changes what it does goes back for a new check, and "continue" is not "done". Waiting for
  another card is a `Depends on:` line, not the Blocked column (which hid those cards from `--next`), and `npm run board --
  --undepend <n> <m>` takes a dependency off; both commands print the full list the card ends up with.
  **Work no longer waits for a commit on main when it need not** (`.claude/skills/work/together.md`): a card whose dependency
  is built and waits for the owner's check is offered by `--next` ("starts on top of #m") and starts on top of it
  (`session.mjs <topic> --on <that topic>`); the base is finished first, and its `--finish` moves the sessions on it onto main
  by itself (`--restack <topic>` when uncommitted work or a conflict was in the way). Cards that only make sense together or
  change the same files are combined: one spec (`Card: #12, #14`), one session (`--card 12,14`), one commit that moves them all.
- **2.8.2**, the first version to build on (tagged `v2.8.2`; only fixes after it until 2.9). A lean project gets only the guides of
  the parts it has (`launch` brings LAUNCH, CICD, MESH, MONITORING and RELEASES; `market` brings GROWTH, MARKET and the launch
  check; `advise` brings BUY-OR-HOST, SCALING, STAGES and ROADMAP), and every mention of a command or guide it does not have
  says "(not installed)", checked by the lean self-test. `docs/README.md` is the docs index, made by `npm run map`: every doc
  grouped (the product, the company, how it is built, how it runs, decisions, working with the AI, guides for later), one
  line each, the kit's own guides marked. The AI spend file is checked at start-up: not writable (a read-only container) or
  damaged, and the app refuses to start instead of paying for calls it cannot count.
  **The order of work follows the dependency graph**: a card says what it needs first (`Depends on: #1, #5`); `npm run board --
  --next` never offers a card whose dependency is still open, puts the cards that unlock the most first, and only then weighs
  value for the effort; `--graph` draws the tree, `--depends <n> <m>` writes a dependency, loops are named. `/idea`, `/shape`
  and `/setup` write the lines, and `/work` checks the tree before planning: a card that needs another first stops and names it.
  Docs and settings left in the main folder (from `/docs`, `/lesson`, `/shape` or the owner's own edits) no longer block `/ship`:
  it puts them in first as their own commit with `node scripts/session.mjs --commit-notes "<subject>"`, after the quick gate
  passes on them, so a hand edit that breaks a check is caught there; code left in the main folder still stops it.
- **2.8.1**: the board inbox leaves out Renovate's Dependency Dashboard (by its default title, or the one `renovate.json` gives it),
  so `/next` and `/tidy` no longer ask for a decision about it.
- **2.8.0**: safe before relying on it, and as lean as you want.
  **Production never deploys by itself**: after staging the deploy workflow stops; production is you running it, or (with
  `PRODUCTION_AFTER_STAGING`) a required reviewer's approval that the job checks is really there before it deploys.
  **The AI caps cannot be off**: the model, its prices and both caps are required settings (no prices written in code, the
  cheapest model by default), the wrapper refuses to start without them, and spending is kept in a file that survives restarts
  and deploys. **Destroys are spelled out**: the apply lists every destroy by name, each one that holds data is typed out in
  full before the code, and `--allow-destroy` is refused to agents by the settings and by the script.
  `--lean` installs only the build loop, every other part one word with `--with`, remembered on updates. `--update` removes
  files the kit no longer ships when the project never changed them. The starter `CLAUDE.md` is 2 KB smaller, so every module
  fits its budget with room for `/setup`; the first baseline no longer takes a `CLAUDE.md` over budget without a reason. The
  self-test runs seven variants (full, lean, cluster, a Vite starter, Python, Go, Rust), which found and fixed: the Python image
  copied everything (now only the installed app), the Vite starter's demo links counted as outbound calls, two TypeScript
  classes Vite's `erasableSyntaxOnly` refuses, and lint failing on a project with no `src` yet. The k6 pin is visible to
  Renovate, with a test that every pinned image is. Board read commands warn in one line and carry on when GitHub cannot be
  reached. `/setup` and the installer end with `/next`. Go needs 1.26 or newer, and its checks run pinned versions of staticcheck and govulncheck instead of @latest.
- **2.7.0**: an advisor, a board tidy-up and a cost estimate, and everything optional.
  `project.audience` (`me`, `team`, `customers`, asked by `/setup`) decides what the kit brings up: a personal project hears
  nothing about launch, market, access reviews or "this already exists"; the SecOps report leaves out access and drills for it.
  **Docs before memory**, a section of `CLAUDE.md` so every skill follows it: a fact about a platform or product comes from its
  official docs, read now and linked, or is marked "not checked"; `docs/company/ADVISORS.md` lists the docs MCP servers per platform
  (Context7, AWS, Microsoft Learn, Google Cloud, Cloudflare, Terraform, GitHub). `/next` is the front door: it says which command,
  and `docs/workflow/WORKFLOW.md` and this README list every command by stage. `/advise` is the one place for help deciding (panels:
  platform, architecture, buy or host, roadmap, growth; at most three advisors chosen for the question, more on request), each
  citing its sources, with pilots, reading and decision records; `/arch` is its architecture panel, and `/estimate` and
  `/advise` hand over to each other; `/retro` brings one platform suggestion a month. `/estimate` gives a change's work, its cost a month now and at 10 times, and what else it brings, from `docs/company/COSTS.md` (new:
  the real bill, with sources and dates) and `npm run costs` (the sums, and `--compare` for paid against self-hosted over 1, 12
  and 36 months with your hours). `docs/run/BUY-OR-HOST.md` (maps, routing, geocoding, email, sign-in, search, AI),
  `docs/company/STAGES.md` and the project's `docs/company/ROADMAP.md` (from ten users to a company). `/tidy` and
  `npm run board -- --triage` keep the board from piling up (work-in-progress limit, waiting for you, stalled, long blocked, the
  inbox, unranked, duplicates (short titles pair only on the same words), pruning) and name the focus; `--close` closes with
  a reason. The lifecycle table and `docs/workflow/LIFECYCLE.md` now say **Not yet** for what the kit does not have (browser smoke and
  accessibility tests, feature-flag code, the production module outside TypeScript, an errors-to-issues workflow). `docs/market/GROWTH.md` gains *Converting*
  (each funnel step, what moves it, no dark patterns) and `/market convert` proposes product changes as cards. The cluster module
  (`--with cluster`): a secure Helm chart, Argo CD per environment, rendered, schema-checked and scanned by the infra check.
  Background jobs, queues and serverless: `docs/run/SCALING.md`.
- **2.6.0**: `/market` and the Grow stage. `docs/market/GROWTH.md` is the guide (positioning in five answers, pricing models and
  providers, the landing page, search and Search Console, cookieless analytics on one funnel, a first Google Ads Search
  campaign step by step with Consent Mode and a stop rule, Performance Max and the rest, AdSense and when it does not fit,
  the other channels, the launch checklist, and what AI may draft but a person checks); `docs/market/MARKET.md` holds the project's
  answers and numbers. `npm run launch-check` checks a landing page by script: title, description, Open Graph, one main
  heading, image texts, language, viewport, the privacy link, nine kinds of tracker without a consent manager, robots.txt that
  shuts search engines out, the sitemap, and the page's weight.
- **2.5.0**: `/launch` and the Run stage, for any platform and tool. `docs/run/LAUNCH.md` walks the choices (cloud or on-prem;
  one server, a container host, serverless or a cluster; the database; the load balancer; server type and size; OpenTofu,
  Terraform, Pulumi or Ansible; analytics and a warehouse). Infrastructure changes go out in four steps (`docs/run/IAC.md`):
  `npm run infra-check` (in the gate when `infra/` changes: format, validate, the stack's own tests with mocked providers,
  startup scripts without secrets or `curl | sh` and passing cloud-init's schema, Trivy), a `plan.expect` written from the
  spec before the plan, `npm run infra-plan` (the plan reviewed against it: nothing unexpected, nothing missing, no database or
  volume destroyed without `--allow-destroy`, the final names and labels checked against the conventions), and
  `npm run infra-apply`, only at a terminal with a typed code, applying exactly the saved plan. `infra/network.json` is made
  from the config. The deploy script takes `--env`; the deploy workflow takes each release to staging, then production after an
  approval. `npm run drill` restores the latest backup into a new place and proves the app runs on it; SecOps flags a drill
  older than 3 months. New guides: CI/CD and monitoring (options, prices, what fits, how each works with AI agents), releases
  and user testing, the service mesh (Istio ambient and sidecar, Linkerd, Cilium, Consul, Kuma), and scaling (repositories,
  the platform repository for shared config, ownership, when to split a service). `/arch`: the architecture board.
- **2.4.0**: the AI module, for an app that calls a language model (`--with ai`; optional modules are new, and an update now
  keeps the modules a project was installed with). `src/server/ai.ts` is the one file allowed to call a model: a monthly and a
  per-user daily spend cap counted before the call, limits on input, output and time, untrusted text passed as marked data that
  cannot close its own tag, a canary that shows when the instructions leak, the answer checked by a zod schema (the Anthropic
  SDK's structured output by default, `claude-opus-5-5`), answers that would send data out through an image refused, and one log
  line per call without the content; a fake provider for tests. `npm run cases`: real and hostile cases (instruction leaks,
  tag breaking, data sent out) judged by code, "N of M" for the quality score, which shows *skipped* when no API key is there.
  `docs/workflow/AI-AGENTS.md`: tools for a model, MCP servers (using them, offering one, and the ones that help the coding agent),
  agent-to-agent with A2A, and when not to build an agent at all. A module can carry its own settings (`config.json`). The
  self-test installs every module, the optional ones too.
- **2.3.1**: performance and load testing. Goals in the config (`performance.goals`: 95% of requests within 300 ms, under 1%
  errors; `performance.load`: the paths and the expected users), and `npm run load -- smoke|load|stress|spike|soak`: k6 in Docker
  (pinned, kept current by Renovate) against the dev server or staging, never production unplanned, judged against the goals in
  plain lines. `docs/run/PERFORMANCE.md`: the page-weight budget, Core Web Vitals with Lighthouse CI, the kinds of load test and when,
  queries, queues and caching; specs ask about hot paths. Fixed: the session script found its own folder through a URL path,
  so on Windows short paths (`RUNNER~1`) and in any folder with a space it ran git in a folder that does not exist, and `--clean`
  cut a path with a space in two; found by the kit's self-test on GitHub's Windows runner; the session tests now run in a path
  with a space and a "~".
- **2.3.0**: worth building, and proven for a person; ideas borrowed from gstack and BMAD, with scripts where they used prompts.
  The README now leads with the difference: scripts check, the AI reads the result. AI inside the app: the gate's *ai* check (every
  model call through one wrapper file, `ai.wrapper`) and `docs/workflow/AI-SECURITY.md` (prompt injection and the rest of the OWASP Top 10
  for LLM applications, each with its rule; hostile cases in the quality score; promptfoo or garak for a bigger push). `/next` at
  any point (a script ranks; the model only says it). A light route for small cards (no spec file), so depth follows size: spike,
  light, spec. `/spec` asks for `/shape`'s pitch before a large card: the narrowest version first, the rest as later cards. The
  canary: `npm run deploy` watches the new version (5 minutes, an optional error check from the config) and rolls back on its own.
  `/ship` shows the commit subject as the changelog line; `npm run changelog -- --release <version>` writes `CHANGELOG.md` and
  the version. `/retro` weekly, from `npm run retro` (features per week, the streak, the health moves) and `npm run health`; each
  lesson goes through `/lesson`. `/shape` asks whether an idea is worth it (the problem, what people do
  today, the first ten users, the smallest useful version, the sign it worked, when to stop) into `docs/PRODUCT.md` and the card;
  `/setup` asks it first on a new project. The board ranks itself: `value` labels, a `first version` milestone, and
  `npm run board -- --next` (a fixed sum, not a model); `/work` with no number offers the top three. `spike` cards: `/spike` tries
  the riskiest part in a throwaway session, ends in a decision note in `docs/decisions/`, and `--drop` throws the code away (the gate
  keeps `spikes/` off main). The loop back: a feedback form, `--inbox` and `--adopt` for issues off the board, a *How we will know it
  worked* line in every spec that `/ship` puts on the card, `npm run changelog` from the commits, a feature-flag pattern. End-to-end
  smoke tests with an accessibility scan are the default once there are screens, and a page-weight budget is a gate check. The
  README says plainly that `/launch` and `/market` are not there yet. The kit checks itself: `npm test` in the kit installs it into
  a fresh project, runs its tests and the full gate there and an update over it, on Linux and Windows on GitHub; its first run
  showed the installer naming `@types/node` without the Node major (now `@types/node@^26`, from `.tool-versions`).
- **2.2.0**: images that hold only what runs, traffic rules as code, APIs and frontends. The TypeScript `Dockerfile` runs on
  distroless Node 26 as nonroot and copies only the built app, its production libraries and `package.json`; the gate's *image*
  check (pinned bases, a non-root user, no whole-repository copy, no secret in the history, a `.dockerignore`); `docs/run/INFRA.md`
  compares distroless, Docker Hardened Images, Chainguard, Wolfi, Chiseled and UBI. The gate's *network* check: every outside
  host the code calls is in `security.egress`, every IP allow or block rule has a reason and an end date (the weekly report
  raises one that ended), shown in `docs/run/NETWORK.md`. `docs/workflow/API.md` (OpenAPI from the code, versions, errors, paging, keys,
  webhooks, breaking-change checks, docs with Swagger UI, Scalar or Redoc behind sign-in), SFTP when a partner needs it,
  `docs/workflow/FRONTEND.md` (Vite, Next.js, React Router, TanStack Start, Astro, Expo; Storyblok, Payload and other CMSs), and AI
  security and deploy tools with their cost and what they see in `docs/workflow/TOOLS.md`. Fixed: on Node 26 a session's dev server
  watcher was not stopped on Linux and macOS (Node names its main thread "node-MainThread"), found by the gate on GitHub.
- **2.1.0**: kept up to date, checked and written down. The gate's *naming* check (files and exported names, from the
  language's norms) and `docs/CONVENTIONS.md`; *versions* (every tool pinned in `.tool-versions`, Node one version everywhere,
  OpenTofu stacks pinned with their lock file). Renovate (`renovate.json`: grouped small updates, majors alone, Node only between
  LTS versions, nothing younger than 7 days except security fixes; one policy per repository, or a config repository of your own
  for several) instead of Dependabot's version updates; `npm run updates` reads both. SecOps without hands: a weekly scan
  (OSV-Scanner, Trivy, Semgrep, gitleaks) as one report issue in plain words, `/secops` to act on it, `npm run secops -- --enable`
  for Dependabot alerts and security updates. `docs/SETUP.md` and `npm run setup-check` (its steps run on a fresh clone, on GitHub
  too). New projects on Node 26 (the active LTS; 22 ends in April 2027). Every pipeline action pinned to a commit, event values
  reach shell steps only through env, and the kit's own by-design shell and pattern uses are marked with their reason. Found by
  running all of it on Training Coach.
  Sensitive work (money, health, legal texts, personal data): `sensitive.paths`, every value from a source the spec names, and the
  gate's *signoff* check, which needs the owner's own `npm run signoff` for the exact files (`docs/workflow/SENSITIVE.md`). Names of things
  in the system (`<app>-<env>-<place>-<part>`, checked in infrastructure files), alphabetical lists (`naming.sorted`) and commits
  (one per feature) in `docs/CONVENTIONS.md`. `docs/company/ACCESS.md` and `npm run access`; the weekly report also watches certificates
  and the 90-day access review. New docs: `docs/run/ENVIRONMENTS.md`, `docs/run/RECOVERY.md` (backups, expand-and-contract migrations,
  cutovers, the runbook), `docs/run/INFRA.md` (proxy, load balancer, CDN, WAF, API gateway, service mesh, DNS, private networks,
  certificates), `docs/workflow/TOOLS.md` (the current open-source tool per job and what it replaced), and a small-company stage in
  `docs/workflow/LIFECYCLE.md`. Models by job: plans and reviews on Opus, building on Sonnet, small jobs on Haiku, a script before any model.
  Docs that cannot go stale: `docs/run/INFRA-MAP.md` made from the infrastructure files by `npm run map`, generated blocks in the docs
  (layers, versions, settings, sensitive files, naming) made from the config, and the gate's *covers* check (a doc that names what
  it covers changes with it, or the spec says why not).
- **2.0.1**: the TypeScript `Dockerfile` runs without npm, npx, corepack or yarn (the first release scan of Training Coach failed on known
  vulnerabilities in the npm that `node:22-slim` ships, never used by the running app), starts `node` directly so the app gets the stop
  signal, and has a health check that uses Node's own fetch.
- **2.0.0**: from idea to product. The README and `docs/workflow/LIFECYCLE.md` tell the whole lifecycle. The `production` module: settings
  checked at start-up, JSON logs that hide secrets and personal fields, `/health` and `/ready`, a stop that lets open requests
  finish, `docs/PRODUCTION.md` and `docs/company/PRIVACY.md`. The gate's *settings* check (every name the code reads is in `.env.example`).
  The release pipeline (deploy module): one image per commit after the gate, scanned (Trivy: vulnerabilities and configuration),
  with an SBOM, in ghcr.io, third-party actions pinned to a commit. The gate pipeline on the current GitHub actions.
  `--update-baseline` refuses a new broken import rule or a doc naming a missing file (it accepted them before), unless `--allow-growth`.
- **1.6.2**: a `.gitattributes` (LF everywhere, CRLF only for `.cmd` and `.bat`) written into every project, and in the kit itself:
  Git for Windows sets `core.autocrlf=true`, so every `git add` warned "LF will be replaced by CRLF". The `.cmd` files are written with CRLF.
- **1.6.1**: `npm run harness` (and so `--update`) adds to an `opencode.jsonc` written earlier the shell rules
  `.claude/settings.local.json` gained since (allows after the ask rule, denies after every allow), and leaves the rest of the file as it is.
- **1.6.0**: `npm run updates` reads Dependabot (security alerts and pull requests) and gives each library a verdict: take it, look
  first, or hold (type definitions for a newer Node than the app runs on, or a library held in the config), with the ignore lines that
  stop a held one at the source; `/work` starts with its one line and `npm run health` shows it. Agents may not skip the push guard
  (`--no-verify`, `--force`, `-f`, another hooks path are denied in Claude Code and OpenCode; `--update` adds the rules to a project
  made earlier), and the gate says when the guard is missing on a computer. `tools/workflow/README.md` says what needs a public
  repository or a paid plan and what stands in for it.
- **1.5.4**: `npm run protect` asks GitHub about the repository by its full name (`board.repo` is `owner/name`; it put the owner
  in front a second time, so GitHub answered "not found" and the rule was never set). Its test now uses a config as the installer writes it.
- **1.5.3**: the import rules see `require('...')`, `import(`...`)` and a folder's `index.tsx`, so no import slips past them; a rule
  can name a stated exception (`except`), used for the start file that loads the variants page; `--update` adds a missing rule
  and sets component variants for a framework project.
- **1.5.2**: `/ui` with a UI framework draws its variants A, B, C as real components (`"ui": { "boards": "components" }`, set by the
  installer when it finds the framework), so the pick is half built; the gate fails when a variant is left at ship time. A picture
  from an outside tool can be the brief. A renamed `CLAUDE.md` section is not added twice; the baseline refuses a rules file that grew.
- **1.5.1**: from the first real project. The gate runs in a repository with no commit yet; a project's first baseline takes what
  a framework starter ships; `tsconfig.gate.json` when the starter's own config checks nothing; `.cmd` files get their names filled
  in; a project with a UI framework does not get the kit's DOM helper; the hostile-input advice sees new test files. `/setup` asks
  about the product first and proposes what to build, with the host (cheapest and easiest) and, for AI features, the model.
- **1.5.0**: the rules of the craft as checks, and a diet. Gate: import circles, source files no test reaches, nesting deeper
  than 4, escape hatches that may not increase (`any`, `@ts-ignore`, an empty `catch`, a `TODO` with no card number; a set per
  language), Biome (lint and format) for TypeScript, tests that are copies with other values, a time budget for the suite
  (advice), and a size budget for `CLAUDE.md`. `install.mjs --update` brings an existing project up to the kit and keeps its own changes. The starter `CLAUDE.md` is 1.7 KB smaller: the security rules moved to
  `docs/SECURITY.md` (*Rules for code*), the screen rules to `src/web/CLAUDE.md`. `npm run health` shows the test numbers.
- **1.4.0**: built to ship. Gate: a secret in a change fails (`secrets`), a copied function fails (`copies`), files that change
  together (`together`: a changed table needs a migration), and your own checks (`checks`: end-to-end tests, and per language
  `unused` for dead code and unused libraries and `audit` for libraries with a known security problem). `npm run protect` (main can
  no longer be deleted or rewritten). The deploy module (`npm run deploy`, `smoke`, `rollback`, a `Dockerfile`, `docs/run/DEPLOY.md`).
  `.github/dependabot.yml`. Pull requests as a setting (`"flow": "pr"`: `--finish` opens one, `--merge <topic>` lands it when its
  checks are green). `/ship` has a subagent that has not seen the build review it. `/setup` goes through the stack of a new project with you, one decision at a time with a recommendation
  (`.claude/skills/setup/stack.md`: language, UI and app framework, backend, data, sign-in, where it runs, tests, the decided-once
  questions) and writes `docs/STACK.md`. A library a change adds that `docs/STACK.md` does not name gets an `advice:` line. Globs take `{a,b}`.
- **1.3.0**: from Trailsmith's 15 Nov audit. *Fix it where the rule lives* (rules 11 to 14 in the starter `CLAUDE.md`, a
  *Rules and where each lives* table in the starter `docs/ARCHITECTURE.md`, a section in the spec template, a line in `/spec` and `/setup`).
  Three gate checks: function length, the scope guard, the quality score. `/review` (fresh eyes before shipping) and `/lesson`
  (a correction becomes a check or one line). The gate on GitHub (`.github/workflows/gate.yml`). `install.mjs --check` and `--lang`;
  Rust, Python and Go in the import graph, `forbidUse` in a layer rule; the `map` module (the app map and the request pages, with a gate check); `/setup` recommends a language and proposes an architecture. Plain words to the owner.
  Counts that may not rise (`ratchets`, for checks on what kind a thing is) and `npm run health` (the code-health numbers on one
  screen). The input guards as Rust, Python and Go examples in the security module. From Trailsmith: finishing a session stops its
  dev server and names a folder that is still open (`scripts/session-stop.mjs`), and `npm run board -- --map` (the worksheet:
  which cards sit on which ends of the app map; with the map module).
- **1.2.0**: from Trailsmith's 12-13 Nov work. OpenCode support (`npm run harness`, a gate step); `/check /find /docs`; a new chat
  per build and per ui stage 2; `/build` reads its rare cases from `build/several.md`; the quiet test reporter (`npm test` prints
  failures and one total); the guide as index + parts, `docs/code/<folder>.md`, folder notes with rules only, a *Never read*
  list; map `--find` without imports; the size rule as a ratchet (baselined files may only shrink, `--allow-growth "<reason>"`,
  `reasons` in the baseline); `session.mjs --partial` and `--clean`; *Code structure* and *Changing existing code* rules;
  `docs/workflow/TOKENS.md`; a starter `tsconfig.json`.
- **1.1.0**: board setup from the config, the `/setup` interview, license and version.
