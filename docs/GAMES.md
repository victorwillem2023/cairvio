<h1><img src="assets/head-games.webp" alt="Games"></h1>

[Start](../README.md) · [Apps](APPS.md) · **Games** · [Content](CONTENT.md) · [The window](WINDOW.md) · [Commands and skills](FEATURES.md) · [Extras](EXTRAS.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

A game goes through the same steps as [an app](APPS.md#your-first-card): a plan, a build, checks and your yes. This page shows what a game gets on top.

## Start a game

- **In the window:** choose "Start a new project" and describe your game. Say "in Godot" if you want that engine.
- **In the terminal:** run `cairvio new my-game --lang godot --agents claude`.

Then press "Open your app". The game opens beside the talk.

## Play it and change it

![Playing a small game, making it lighter with a slider, and letting an AI play it and say what is too hard.](assets/app-game.webp)

| Beside your game | What it does |
| --- | --- |
| Feel | Gives you sliders for speed, jumping and more. "Keep" saves them, "As it was" puts them back. None yet? Press "Make the sliders", and your agent adds them. |
| Let AI play | An AI plays like a player, without seeing your code. It says what is broken, unclear or too hard, and you choose what the agent solves. |
| The slider under the game | Goes back through the last three minutes you played. Click what went wrong and say it. |
| Point, Draw | Click or circle something in the game, and say what should change. |

- This works for games in the browser and in Godot. Unity and Unreal games don't open here yet.
- The AI hears no sound. Whether your game is fun stays your call.
- Letting an AI play needs Claude Code, and uses your Claude plan.

## Draw characters

![Three versions of a pixel character with a lantern, each with its walking pictures.](assets/app-sprites.webp)

1. Open the Studio and choose Sprite, under "More" if you don't see it.
2. Describe the character and what it does.
3. Pick one, and draw in it yourself or say what should change.
4. Press "Put it in my game".

The Studio also makes 3D scenes and [music](CONTENT.md#make-music).

## Work with the real programs

![Settings, Plugins: the seven free tools, each with an Add button.](assets/app-tools.webp)

For levels, models and animation you use the real program, and your agent works in it with you. Find these free tools under Settings, Plugins, or with `cairvio plugin free`. They are off until you say yes. Cairvio says which programs you still need.

| Tool | For | Tried |
| --- | --- | --- |
| `godot` | 2D and 3D games, with [Godot MCP Runtime](https://github.com/Erodenn/godot-mcp-runtime) | Yes, on Linux and Windows |
| `blender` | 3D models, with [MCP for Blender](https://github.com/ahujasid/mcp-for-blender) | Yes, on Linux |
| `unity` | 2D and 3D games, with [MCP for Unity](https://github.com/CoplayDev/unity-mcp) | Not yet, only that its server starts |
| `unreal` | Large 3D games, with [Unreal's own server](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor) | Not yet |
| `scans` | Free 3D models, surfaces and skies from [Poly Haven](https://polyhaven.com) | Yes |
| `levels` | 2D maps for [Tiled](https://www.mapeditor.org) | Yes |
| `music` | Music and sounds as WAV files | Yes, but nobody has judged the sound |

> [!WARNING]
> **Blender runs code from the agent.** Safe mode stops most risky code, but not all. While Blender is open, other programs on your computer can reach its add-on.

- **Godot:** your agent can make a Windows version of your game. On Windows, Cairvio can install Godot for you.
- **Your own 3D models:** put a `.glb` of at most 30 MB in `~/.cairvio/models`. Use only letters, digits, hyphens and underscores in its name. Export it without compression. The Studio finds it by name, and shows it without its animation.
