---
name: godot
description: Builds, runs and tests games in the Godot engine. Use it when the project has a project.godot, or the person wants a game made in Godot.
---

# Godot

## The first time
Call `check_project`. When it finds no Godot: it is free, about 70 MB. On Windows `winget install GodotEngine.GodotEngine` installs it, after the person's yes; Cairvio may have to be started again before the tool finds it. Downloaded by hand from https://godotengine.org/download/, it has to stand at `%USERPROFILE%\Godot\Godot.exe` on Windows, or be on the PATH as `godot` elsewhere. Setting `GODOT_PATH` does not help: Cairvio does not pass it on.

## Working
1. Scenes and nodes through the tools (`create_scene`, `add_node`, `attach_script`); scripts as ordinary files.
2. `validate` every script and scene you changed, all in one call.
3. `run_project` with `background: true`, `simulate_input` the keys a player presses, `take_screenshot`, and read `get_debug_output`. Then `stop_project`, always.
4. Before the checks run: `godot --headless --path <game> --import`. Godot writes `.uid` and `.import` files by itself, and they belong in the commit; when they come after the checks, the work counts as changed.
5. Say what you saw on the screen. That the game runs says nothing about whether it plays well: that is for the person to try.

`run_script` runs any code inside the game. Use it only to read a value or to set up a moment to test, never on files of the computer.

## Beside the talk
Cairvio shows a Godot game while you work on it, and its playtester, rewind and feel sliders work there. It needs the game as a web page:
1. Put `preview.mjs`, a file of this skill, in the project as `tools/preview.mjs`, and in package.json `"dev": "node tools/preview.mjs"`, or `node tools/preview.mjs game` when `project.godot` is in the folder `game`. It exports again by itself after a change, and adds a "Web" export to `export_presets.cfg` when there is none. Godot puts every .json of the project in the game, so keep one with a password or key outside its folder.
2. It needs Godot's export templates, once: in Godot, Editor, Manage Export Templates. That is over 1 GB, so say it first. C# games can't be exported for the web.
3. What the game shows of itself goes on the window from GDScript, only where `OS.has_feature("web") and OS.is_debug_build()`. Send plain values with `JavaScriptBridge.eval("window.__s = " + JSON.stringify(state), true)`, a few times a second, and let `state` return `window.__s`. For `feel.json`, read it from `res://`, put it on the window once, make a callback with `JavaScriptBridge.create_callback` and call it from `felt`, which gets only the key: `felt(k) { window.__felt(k, this.feel[k].value) }`. The function in GDScript gets one Array with both: `func(args): feel[args[0]]["value"] = float(args[1])`. Keep the callback in a variable of the node, or it stops working.

## What Cairvio made
- A sprite from the Studio: `sheet.png` with `sheet.json`, which says where each picture is and how fast it goes. Make a `SpriteFrames` of it, and set the texture filter to Nearest so the pixels stay sharp.
- A 3D model: the `.glb`, which Godot takes in by itself.
- Music: the `.wav`, with Loop Mode on Forward for music that repeats.

The tool keeps its pictures in `.mcp/` in the project and puts that in `.gitignore`.
