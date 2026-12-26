<h1><img src="assets/head-extras.webp" alt="Extras"></h1>

[Start](../README.md) · [Apps](APPS.md) · [Games](GAMES.md) · [Content](CONTENT.md) · [The window](WINDOW.md) · [Commands and skills](FEATURES.md) · **Extras** · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

You need none of this to start. Looking for Godot or Blender? Those are on [the games page](GAMES.md#work-with-the-real-programs).

<table>
<tr>
<td width="33%" valign="top"><img src="assets/icons/collection.svg" width="36" alt=""><br><a href="#modules"><b>Modules</b></a><br>Tools and examples for one project</td>
<td width="33%" valign="top"><img src="assets/icons/plus.svg" width="36" alt=""><br><a href="#plugins"><b>Plugins</b></a><br>Your own skills and tools</td>
<td width="33%" valign="top"><img src="assets/icons/undo.svg" width="36" alt=""><br><a href="#parts"><b>Parts</b></a><br>Pieces you use again in other apps</td>
</tr>
</table>

## Modules

In the window, you switch these on under Settings, Extras.

![Settings, Extras: a switch for each module.](assets/app-extras.webp)

<table>
<tr>
<td width="33%" valign="top"><img src="assets/icons/studio.svg" width="36" alt=""><br><b><code>ui</code></b><br>Screen design, shared colours and sizes, screen tests</td>
<td width="33%" valign="top"><img src="assets/icons/clock.svg" width="36" alt=""><br><b><code>testing</code></b><br>A test clock, and stand-ins for other services</td>
<td width="33%" valign="top"><img src="assets/icons/lock.svg" width="36" alt=""><br><b><code>security</code></b><br>Checks on input and safer requests</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/start.svg" width="36" alt=""><br><b><code>ai</code></b><br>One place to call a model, with a limit on use</td>
<td width="33%" valign="top"><img src="assets/icons/shape.svg" width="36" alt=""><br><b><code>map</code></b><br>Pages that show how your app works</td>
<td width="33%" valign="top"><img src="assets/icons/run.svg" width="36" alt=""><br><b><code>dev</code></b><br>Scripts to start your app</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="assets/icons/goes.svg" width="36" alt=""><br><b><code>production</code></b><br>Settings, logs, health checks and clear errors</td>
<td width="33%" valign="top"><img src="assets/icons/web.svg" width="36" alt=""><br><b><code>deploy</code></b><br>What you need to run it in a container</td>
<td width="33%" valign="top"><img src="assets/icons/data.svg" width="36" alt=""><br><b><code>cluster</code></b><br>The same for Kubernetes. Needs <code>deploy</code></td>
</tr>
</table>

In the terminal:

```sh
cairvio module add ui --dry-run   # shows what changes
cairvio module add ui             # --scaffold adds starter files too
cairvio module remove ui          # starter files stay
```

## Plugins

Ask your agent: "Make a plugin that checks my recipes." Then switch it on under Settings, Plugins, or in the terminal:

```sh
cairvio plugin add ./recipes    # copies it, starts nothing
cairvio plugin look recipes     # shows what it can reach
cairvio plugin on recipes       # only you can do this
cairvio plugin off recipes
```

> [!WARNING]
> A plugin can do what you can on your computer. Switch on only what you trust.

- **Your yes is for what you saw.** If the plugin changes, it goes off until you say yes again.
- **It can't loosen Cairvio's stop points or checks.**
- **Never put a key in `mcp.json`.** That file is plain text.

<details>
<summary>What is in a plugin folder</summary>

| File | What it is |
| --- | --- |
| `plugin.json` | Name, version and what it is for |
| `skills/<name>/SKILL.md` | Instructions for the agent |
| `mcp.json` | Tools: a program here, or a service online |
| `com.cairvio/parts/` | Parts of an app |
| `com.cairvio/start/` | An engine or language to start a project in: `start.json`, and the files of a new project in `files/` |

`cairvio plugin new recipes` makes an empty one, and says which folder it is in. Use that folder with `cairvio plugin add`. The format is the open [Agent Plugins](https://agent-plugins.org), which other agents use too. `cairvio plugin on` takes `--everywhere` for all projects.

A `start.json` says how a project is known, which files are its code, and what checks it. `{{name}}` in a file becomes the name of the project.

```json
{ "title": "Wren", "kind": "game", "in": ["main.wren"], "code": [".wren"], "test": "npm test", "typecheck": "node tools/check.mjs" }
```

For something in Python, Go, Rust or TypeScript, such as Bevy, write only `{ "title": "Bevy", "kind": "game", "language": "rust" }`. All checks of that language then count. Start one with `cairvio new my-game --with NAME`, or pick it on the page of a new project.

</details>

### Issues from Jira or Linear

Does your team plan its work there? Turn on the free tool `jira` or `linear`, and sign in once in your browser. Then ask your agent: "Which issues are for this sprint?" It makes a card of the ones you choose, with the issue's own key in front.

It only reads. It can change nothing in Jira or Linear, so it writes the text of an answer for you to put there. Neither was tried with a real account yet.

## A release line beside the main line

Is a version out, and do you work on the next one? Then repairs for players go on a line of their own. Ask your agent: "Make a release line for 1.0." You get a folder next to your project with exactly that version in it. Open it as a project of its own. Work you finish there goes on that line, and the cards stay shared.

```sh
cairvio line --new 1.0 --from v1.0   # from the commit or tag that is out
cairvio line --open 1.0              # one that a teammate made
cairvio line                         # which repairs main still misses
cairvio line --bring 4f2a91c03e      # takes one over, in a session folder
```

A repair on the line isn't on main by itself. `cairvio status` says so until it is brought over. The line stays on your computer until you push it. Checks on GitHub run there for pull requests, not for a plain push.

## Parts

A part is a piece such as a menu or date picker. A **system** is larger, such as how quests work in your games.

![Your parts: a menu and a message with undo, ready for another app.](assets/app-parts.webp)

1. Open Collection, All my apps.
2. Say what you want to keep, or pick something Cairvio found in your projects.
3. Look at the copy, and save it.
4. In another project, open the part and say where you want it.

For a game in Godot you can keep an effect or a material too, or have a new one made from your words. Godot films it itself, so what you see is what your game shows.

```sh
cairvio parts                    # shows what you saved
cairvio parts take date-picker   # copies it into this project
cairvio parts news               # shows which parts have a newer version
cairvio parts studio Z:\parts    # uses a folder your whole team can reach
cairvio parts share date-picker  # puts one of yours in it
```

- **Your changes are safe.** Cairvio never overwrites what an app changed in its copy.
- **Looking for parts uses a little of your Claude plan.** You can switch it off on that page.
- **Your parts are only on this computer**, in `~/.cairvio/plugins/my-parts`, until you share one with your studio.
- **A studio shares parts through a folder**, such as a shared drive or a git repository. Cairvio keeps a copy, so you can go on when the drive is away. It never overwrites a part that somebody else made newer.

## Rules for a whole studio

For a game nobody may know about yet. Set them once, and they count for everyone who uses the folder of your studio.

1. Open **Collection, All my apps**, and choose the folder of your studio.
2. Switch on **Keep everything off claude.ai**, **Only plugins we chose**, or both.

```sh
cairvio studio                    # shows the rules
cairvio studio offline on         # nothing goes on claude.ai
cairvio studio plugins chosen     # only chosen plugins work, starting with the ones you use now
cairvio studio allow jira         # adds one
cairvio studio refuse jira        # takes it out again
```

- **Only a person changes them**, never an agent. Anyone who can write in the folder can change them.
- **A drive that is away lifts nothing.** Each computer keeps the rules as it saw them last.
- **A chosen plugin is that very version.** When you change one of your own, choose it again. The ones that come with Cairvio stay chosen when Cairvio updates.
- **Off claude.ai means no pages there.** Agents that Cairvio starts can't make one and get no connectors from claude.ai. They still send what they work on to the AI you use.
- **What they can't stop:** a computer that doesn't use your folder, an older Cairvio, a terminal you open yourself, and plugins somebody adds to Claude itself. A page that was online already stays there until you take it down.
