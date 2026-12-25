---
name: pace
description: Follows how fast a Godot game stays over its versions, on one fixed route. Use it before each version that goes to players, and when somebody says the game got slower.
---

# Speed over time

A game gets slow bit by bit, and nobody notices which step did it. `pace.mjs` beside this file plays the same route in earlier versions and in the game as it is now, one after another on this computer, and shows them in a line. It needs git, and a tag for each version.

1. Choose a route once, through the busiest parts: `node <folder>/pace.mjs <game> --route "go:harbour Right:5 by:careful:20"`. The steps are those of `play.mjs look` (skill `godot:godot`). Fixed keys compare better than `by`, which can play another way in another version. It stands in `tests/pace.json` (for a game in a folder of the project `tests/pace-<folder>.json`) and belongs in the commit. Change it only when the old one can't be played any more.
2. `node <folder>/pace.mjs <game>` compares the last four tags with now, and `node <folder>/pace.mjs <game> v1.0 abc123` any version git knows. The computer should have nothing else heavy to do: put `cairvio turn --for "Measuring <game>" --screen --` before it.
3. Give the person the table. When a version is slower, find out what did it with `play.mjs speed`, and look between the versions with the versions in between. A game that has more in it may cost more: whether that is worth it, is for the person to say.

- Ordinary is the frame in the middle, and slowest is the average of the slowest 1 in 100, which a player feels as stutter. Both are the work of the game itself, without drawing. For drawing there are the draw calls and triangles, which are the same on every computer.
- It says nothing about the video card or the browser of a player. The slowest computer the game should run on has to be tried itself.
- Numbers aren't kept, because those of another day or computer can't be compared. Each time all versions are measured again.
