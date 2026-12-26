---
name: godot
description: Builds, runs and tests games in the Godot engine. Use it when the project has a project.godot, or the person wants a game made in Godot.
---

# Godot

## The first time
Call `check_project`. When it finds no Godot: it is free, about 70 MB. On Windows the person presses Install Godot in Cairvio, above the game or in Settings, Plugins. Don't install it yourself. Downloaded by hand from https://godotengine.org/download/, it has to stand at `%USERPROFILE%\Godot\Godot.exe` on Windows, or be on the PATH as `godot` elsewhere. Setting `GODOT_PATH` does not help: Cairvio does not pass it on.

## Working
The game is the folder with `project.godot` in it, often `game` inside the project. Give that folder to every tool as `projectPath`, and as `<game>` below. When a tool says it isn't a valid Godot project, look for `project.godot` before you say there is no game.

1. Scenes and nodes through the tools (`create_scene`, `add_node`, `attach_script`); scripts as ordinary files.
2. `validate` every script and scene you changed, all in one call.
3. Look at it with `play.mjs`, below. To try something that has to go on while you think: import the game first (step 4), then `run_project` with `background: true`, `simulate_input` the keys a player presses, `take_screenshot`, and read `get_debug_output`. Then `stop_project`, always. The first time, that tool asks the person whether the game may start, for 45 seconds. Without an answer, use `play.mjs` or ask in the talk; never switch that question off.
4. Before the checks run: `godot --headless --path <game> --import`. Godot writes `.uid` and `.import` files by itself, and they belong in the commit; when they come after the checks, the work counts as changed.
5. Say what you saw on the screen. That the game runs says nothing about whether it plays well: that is for the person to try.

`run_script` runs any code inside the game. Use it only to read a value or to set up a moment to test, never on files of the computer.

## Look at it while you build
`play.mjs` stands beside this file, and stays there. It plays the game without the person and keeps nothing it saves.

Agents share this computer, so put `cairvio turn --for "Playing <game>" --screen --` before each `play.mjs` command (without `--screen` for `runs`): it waits until no one else needs the screen.

`node <folder>/play.mjs look <game> Right:2 Right+Space:0.5 go:300 by:careful:3` gives a picture and the numbers of the game after each step. Keys have Godot's names, or are actions of the game; `wait:1`, `click:0.5,0.4` (from the left and the top) and `turn:engine=1.2` work too. So do the buttons and sticks of a controller, `pad-a:0.1` or `pad-stick-right=0.5+pad-rt:2`; `godot:controls` has them all. Do this after each change that can be seen, at more than one spot, read the pictures, and repair what you see before you show anything. Add `--web` when the game is meant for the browser or is shown beside the talk: light and shadow can differ there.

`node <folder>/play.mjs runs <game> --by careful,bold --turn engine=0.8,1,1.2 --times 5` plays whole games without a picture, many in seconds, and says how each way ended. Use it to tune how hard a game is, before and after. A player that always holds one key shouldn't win, and a careful one shouldn't always lose. It says nothing about fun.

`node <folder>/play.mjs speed <game> by:careful:30` finds what makes a game stutter: the slowest frames, not the average, and which parts cost the most to draw. Run it before you call a game done, with `--web` for the browser. What helps: one mesh for parts that move together, `MultiMesh` for many of the same, building new land over several frames, and `scaling_3d/scale` below 1 on large screens. On the web leave `audio/general/default_playback_type.web` as it is.

`again.mjs` beside it tells you what a change did to how the game looks, so you don't have to find it by eye. Before the change: `node <folder>/again.mjs keep <game> go:300 Right:2 --name hill`, with the same steps as `look`. After it: `node <folder>/again.mjs check <game> --name hill`. It plays the same moments again and names each that is different, where in the picture, and which numbers changed. Open only the pictures it names; the one with red shows the spot. What goes by chance, like particles, is left out, and it says how much. When the change is what was asked for, `keep` again without steps. Use it before you tidy code or change something many scenes share, and say so when something changed that you didn't mean to.

For the numbers, jumping and playing by itself the game has a small `play.gd` next to `project.godot`, or in its `tests` folder. Leave out what a game has no use for:
```gdscript
extends RefCounted
# `end` says why the game is over, and is empty until then
func state(game: Node) -> Dictionary: return { "metres": int(game.far), "end": game.over }
func go(game: Node, spot: String) -> void: game.start_at(float(spot))
func turn(game: Node, key: String, value: float) -> void: game.feel[key] = value
# the keys a player holds now, asked at each frame. `how` is a way to play, like careful or bold
func by(game: Node, how: String) -> Array: return ["Right"] if how == "bold" or game.tilt < 0.5 else ["Left"]
```
`game` is the root of the main scene. Move the game on only by the `delta` it gets, never by the clock of the computer, or it plays differently here. Take chance from `randf()` and its kind without `randomize()`, so a run can be played again with `--seed`.

## From the first day
Three things cost little now and much when a game is almost done. Each has a skill with a script that checks: `godot:controls` (a controller, keys the player chooses, colour-blind players), `godot:translate` (all text in one table) and `godot:saves` (a save survives each update). Read one when the game gets its first controls, its first words or its first save.

Later on: `godot:rough` for a 3D level in grey blocks, before it gets its models, and `godot:pace` before each version for players, to see whether the game got slower.

## One effect or material
`film.mjs` beside this file has Godot film one by itself, in an empty game: `node <folder>/film.mjs show <game>/fx/fire.tscn [--web]` puts `dark.webp` and `day.webp` in a folder `film` beside it, 3 seconds in 36 pictures. Leave `film` out of the commit. It takes only what is seen: an effect with a script in it is refused. The person can keep one for their other games, in Cairvio's Collection.

## Beside the talk
Cairvio shows a Godot game while you work on it, and its playtester, rewind and feel sliders work there. It needs the game as a web page:
1. Put `preview.mjs`, a file of this skill, in the project as `tools/preview.mjs`, and in package.json `"dev": "node tools/preview.mjs"`, or `node tools/preview.mjs game` when `project.godot` is in the folder `game`. It exports again by itself after a change, shows the person what Godot does meanwhile, and adds a "Web" export to `export_presets.cfg` when there is none. When the one in the project differs, replace it. Godot puts every .json of the project in the game, so keep one with a password or key outside its folder.
2. It needs Godot's parts for the web, once: `node <folder>/windows.mjs parts web` fetches only those, about 20 MB. C# games can't be exported for the web.
3. What the game shows of itself goes on the window from GDScript, only where `OS.has_feature("web") and OS.is_debug_build()`. Send plain values with `JavaScriptBridge.eval("window.__s = " + JSON.stringify(state), true)`, a few times a second, and let `state` return `window.__s`. For `feel.json`, read it from `res://`, put it on the window once with `JSON.stringify(feel, "", false)`, which keeps the sliders in their order, make a callback with `JavaScriptBridge.create_callback` and call it from `felt`, which gets only the key: `felt(k) { window.__felt(k, this.feel[k].value) }`. The function in GDScript gets one Array with both: `func(args): feel[args[0]]["value"] = float(args[1])`. Keep the callback in a variable of the node, or it stops working.

## A finished version
`node <folder>/windows.mjs <game>` makes one `.exe` that starts with a double click, without Godot. Offer it when the person wants to play outside the browser or give the game to someone, and for a 3D game that is slow there. It stands in `dist/windows` of the project, outside git; `--out` puts it elsewhere. Say where it is, and on their own Windows open that folder with `explorer`. The first time it fetches about 40 MB from Godot. It adds a "Windows" export to `export_presets.cfg`, which belongs in the commit.

Other computers, also from Windows:
- `--for linux` makes one for Linux, which also runs on a Steam Deck. A Deck first of all wants a game that a controller plays from start to end and words that can be read on 1280 by 800: skill `controls`. The Deck can run the Windows version as well, so make this one when it does better there.
- `--for mac` makes a `.zip` with the game for every Mac. It wants a name for the program, such as `com.name.game`: ask the person, and give it once with `--id`. It has no paid signature, so a Mac blocks a downloaded one until its owner allows it in System Settings.
- Say that nobody started it when the script says so, and ask someone with such a computer to play it before it is sold.

With `--people <version>` it makes a test version for a real player: it says what is kept, asks why they stopped, and puts a file on their desktop that the maker adds under “Real players” in Cairvio. It sends nothing, and the game itself is not changed.

The engine alone is about 105 MB. When the game adds more than it should, the script names the largest files: import those textures with a size limit of 1024 or 512, and photos as lossy. Windows warns about a program without a paid signature; the person chooses More info, Run anyway.

## What Cairvio made
- A sprite from the Studio: `sheet.png` with `sheet.json`, which says where each picture is and how fast it goes. Make a `SpriteFrames` of it, and set the texture filter to Nearest so the pixels stay sharp.
- A 3D model: the `.glb`, which Godot takes in by itself.
- Music: the `.wav`, with Loop Mode on Forward for music that repeats.

The tool keeps its pictures in `.mcp/` in the project and puts that in `.gitignore`.
