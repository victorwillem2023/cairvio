# Extras

[Start](../README.md) · [Use the window](WINDOW.md) · [Commands and skills](FEATURES.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

You need none of this to start.

| Extra | What it is |
| --- | --- |
| [Module](#modules) | Tools and examples that Cairvio adds to one project |
| [Plugin](#plugins) | Your own skills and tools |
| [Game tool](#free-tools-for-games) | A free plugin for a program such as Godot or Blender |
| [Part](#parts) | A piece of an app that you use again |

## Modules

| Module | What it adds |
| --- | --- |
| `ui` | Screen design, shared colours and sizes, screen tests |
| `testing` | A test clock, and stand-ins for other services |
| `security` | Checks on input and safer requests |
| `ai` | One place to call a model, with a limit on use |
| `map` | Pages that show how your app works |
| `dev` | Scripts to start your app |
| `production` | Settings, logs, health checks and clear errors |
| `deploy` | What you need to run it in a container |
| `cluster` | The same for Kubernetes. Needs `deploy` |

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

- **A plugin can do what you can on your computer.** Switch on only what you trust.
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

Find them under Settings, Plugins, or with `cairvio plugin free`. They are off until you say yes. Cairvio says which programs you still need.

| Tool | For | Tried |
| --- | --- | --- |
| `godot` | 2D and 3D games, with [Godot MCP Runtime](https://github.com/Erodenn/godot-mcp-runtime) | Yes, on Linux |
| `blender` | 3D models, with [MCP for Blender](https://github.com/ahujasid/mcp-for-blender) | Yes, on Linux |
| `unity` | 2D and 3D games, with [MCP for Unity](https://github.com/CoplayDev/unity-mcp) | Only that its server starts |
| `unreal` | Large 3D games, with [Unreal's own server](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor) | No |
| `scans` | Free 3D models, surfaces and skies from [Poly Haven](https://polyhaven.com) | Yes |
| `levels` | 2D maps for [Tiled](https://www.mapeditor.org) | Yes |
| `music` | Music and sounds as WAV files | Yes, but nobody has judged the sound |

- **Blender runs code from the agent.** Safe mode stops most risky code, but not all. While Blender is open, other programs on your computer can reach its add-on.
- **Godot:** your agent can play the game to test it, and make a Windows version. On Windows, Cairvio can install Godot for you.
- **Your own 3D models:** put a `.glb` of at most 30 MB in `~/.cairvio/models`. Use only letters, digits, hyphens and underscores in its name. Export it without compression. The Studio finds it by name, and shows it without its animation.

## Parts

A part is a piece such as a menu or date picker. A **system** is larger, such as how quests work in your games.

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
