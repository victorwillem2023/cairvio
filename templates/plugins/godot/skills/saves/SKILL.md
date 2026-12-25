---
name: saves
description: Makes saves of a Godot game survive its updates. Use it when a game gets a save, when what it saves changes, and before each version that goes to players.
---

# Saves that survive an update

One broken save costs a player for good. So a save of each version is kept in the project, and the game as it is now opens all of them. `saves.mjs` stands beside this file.

## How the game saves
- One number for the version of the format in every save, from the first one on. On opening, bring an older save up one step at a time: `if s.version < 2: ...`, then `if s.version < 3: ...`. Never take a step out.
- Read each value with a fallback, `s.get("coins", 0)`, and say in the game when something couldn't be read.
- Write to `save.tmp`, and only then put it in the place of the old one (`DirAccess.rename_absolute`). Keep the one before as `save.bak`. A computer that stops halfway then costs nothing.
- A save that can't be read is set aside under another name, never written over. Then open `save.bak`.
- Save plain values with names. No `store_var` with objects and no saved `Resource` or `PackedScene`: those break when a script moves, and one from a stranger can run code.
- Give the game a place of its own that doesn't follow its name: `application/config/use_custom_user_dir` on, with a `custom_user_dir_name`. Without it, a new name for the game leaves every player with nothing. For a game that people already play, use the place it has now.

## The check
`play.gd` of the game (skill `godot:godot`) gets three more functions:
```gdscript
# brings the game to that moment and saves, in the same way as the game does
func save(game: Node, moment: String) -> void: game.coins = 120 if moment == "late" else 3; game.save_game()
# opens the save, as when the player presses Continue
func open(game: Node) -> void: game.load_game()
# what a player has to find back: progress, things, choices, settings
func saved(game: Node) -> Dictionary: return { "coins": game.coins }
```
1. `node <folder>/saves.mjs keep <game> --as 1.2.0 --moments start,late` when a version goes to players. It keeps what the game wrote in `tests/saves`. That belongs in the commit, and never changes afterwards. Take moments with much in them: a full bag, a quest halfway.
2. `node <folder>/saves.mjs check <game>` after each change to what is saved, and before each version. It opens every kept save, and one that is damaged on purpose, and says what a player would lose.
3. When a difference is meant, ask the person first. Then `node <folder>/saves.mjs changed <game> --save 1.2.0-late --what coins --why "..."`. Never change a kept save or `saved` to make the check pass.

It says nothing about a moment nobody kept. Say which ones there are. A game that writes outside `user://` is refused, because that could change what the person saved.
