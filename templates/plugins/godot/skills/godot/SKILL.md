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
4. Say what you saw on the screen. That the game runs says nothing about whether it plays well: that is for the person to try.

`run_script` runs any code inside the game. Use it only to read a value or to set up a moment to test, never on files of the computer.

## What Cairvio made
- A sprite from the Studio: `sheet.png` with `sheet.json`, which says where each picture is and how fast it goes. Make a `SpriteFrames` of it, and set the texture filter to Nearest so the pixels stay sharp.
- A 3D model: the `.glb`, which Godot takes in by itself.
- Music: the `.wav`, with Loop Mode on Forward for music that repeats.

The tool keeps its pictures in `.mcp/` in the project and puts that in `.gitignore`.
