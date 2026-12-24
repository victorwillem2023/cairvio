<h1><img src="assets/head-extras.webp" alt="Extras"></h1>

[Start](../README.md) · [Use the window](WINDOW.md) · [Commands and skills](FEATURES.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

You need none of this to start.

<table>
<tr>
<td width="25%" valign="top"><img src="assets/icons/collection.svg" width="36" alt=""><br><a href="#modules"><b>Modules</b></a><br>Tools and examples for one project</td>
<td width="25%" valign="top"><img src="assets/icons/plus.svg" width="36" alt=""><br><a href="#plugins"><b>Plugins</b></a><br>Your own skills and tools</td>
<td width="25%" valign="top"><img src="assets/icons/pad.svg" width="36" alt=""><br><a href="#free-tools-for-games"><b>Game tools</b></a><br>Godot, Blender and more, for free</td>
<td width="25%" valign="top"><img src="assets/icons/undo.svg" width="36" alt=""><br><a href="#parts"><b>Parts</b></a><br>Pieces you use again in other apps</td>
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

`cairvio plugin new recipes` makes an empty one, and says which folder it is in. Use that folder with `cairvio plugin add`. The format is the open [Agent Plugins](https://agent-plugins.org), which other agents use too. `cairvio plugin on` takes `--everywhere` for all projects.

</details>

## Free tools for games

![Settings, Plugins: the seven free tools, each with an Add button.](assets/app-tools.webp)

Find them under Settings, Plugins, or with `cairvio plugin free`. They are off until you say yes. Cairvio says which programs you still need.

| Tool | For | Tried |
| --- | --- | --- |
| `godot` | 2D and 3D games, with [Godot MCP Runtime](https://github.com/Erodenn/godot-mcp-runtime) | ✅ On Linux |
| `blender` | 3D models, with [MCP for Blender](https://github.com/ahujasid/mcp-for-blender) | ✅ On Linux |
| `unity` | 2D and 3D games, with [MCP for Unity](https://github.com/CoplayDev/unity-mcp) | ⚪ Not yet, only that its server starts |
| `unreal` | Large 3D games, with [Unreal's own server](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor) | ⚪ Not yet |
| `scans` | Free 3D models, surfaces and skies from [Poly Haven](https://polyhaven.com) | ✅ Yes |
| `levels` | 2D maps for [Tiled](https://www.mapeditor.org) | ✅ Yes |
| `music` | Music and sounds as WAV files | 🟡 Yes, but nobody has judged the sound |

> [!WARNING]
> **Blender runs code from the agent.** Safe mode stops most risky code, but not all. While Blender is open, other programs on your computer can reach its add-on.

- **Godot:** your agent can play the game to test it, and make a Windows version. On Windows, Cairvio can install Godot for you.
- **Your own 3D models:** put a `.glb` of at most 30 MB in `~/.cairvio/models`. Use only letters, digits, hyphens and underscores in its name. Export it without compression. The Studio finds it by name, and shows it without its animation.

## Parts

A part is a piece such as a menu or date picker. A **system** is larger, such as how quests work in your games.

![Your parts: a menu and a message with undo, ready for another app.](assets/app-parts.webp)

1. Open Collection, All my apps.
2. Say what you want to keep, or pick something Cairvio found in your projects.
3. Look at the copy, and save it.
4. In another project, open the part and say where you want it.

```sh
cairvio parts                    # shows what you saved
cairvio parts take date-picker   # copies it into this project
cairvio parts news               # shows which parts have a newer version
```

- **Your changes are safe.** Cairvio never overwrites what an app changed in its copy.
- **Looking for parts uses a little of your Claude plan.** You can switch it off on that page.
- **Your parts are only on this computer**, in `~/.cairvio/plugins/my-parts`.
