---
name: balance
description: Puts the numbers that decide how hard a game is in one file, and teaches AI players to play it. Use it when the person wants a game balanced, harder, easier or ready for the Balance page.
---

# Balance

The Balance page of Cairvio shows the numbers of a Godot game in a table and has AI players play rounds with them. It needs two things in the game.

## 1. The numbers

- `feel.json` holds how the game moves, such as speed and steering. `balance.json` beside it holds how hard it is and what things cost. Both stand next to `project.godot`. Never put one number in both, and leave one that stands in `feel.json` there.
- One entry for each number: `{ "crow_hits": { "name": "Breaks", "row": "Storm crow", "under": "Dangers", "value": 3, "min": 0, "max": 12, "step": 1, "unit": "planks" } }`. `under` is the heading in the table. Numbers with the same `row` stand beside each other, so use the same `name` for the same kind of number in every row. Leave `row` out for one that belongs to nothing.
- The key has small letters, digits and `_`, starts with the fixed name of the thing, and never changes. `name`, `row` and `under` are short everyday words, in the language of the game.
- A number the game already keeps in a data file stays there. Never copy it: write `at` and leave `value` out. `"at": "data/enemies.json wolf.hp"` is one number, and `"at": "data/enemies.json *.hp"` gives every enemy in that file its own row, also one that is added later. A star can stand for a file too: `"at": "enemies/*.tres hp"`. In a list, a step is the `id` or `item` of an entry, as in `data/shops.json *.stock.*.price`. It reads JSON and Godot resources. The key that `turn` gets is then `enemy_hp.wolf`, or `price.village.potion`: change the copy of the data that the game holds in its memory, not the file.
- Take only numbers that decide something in a round. Their values stay what they are. `min` and `max` are clearly too little and too much, and nothing breaks there.
- The game reads `value` at the moment it needs it. A copy in a constant makes the table do nothing.

## 2. The players

They stand in `play.gd` next to `project.godot`, the helper of `play.mjs` (skill `godot:godot`). The page needs `state`, `turn`, `by` and `players`:

```gdscript
extends RefCounted
# From somebody new to somebody who knows the game. Use "careful" and "bold" for those two ways to play.
# react: seconds between two looks. aim: how far off they steer. see: how far ahead they look. notice: the chance they see a danger
const WHO := {
	"new": { "name": "New player", "react": 0.45, "aim": 0.22, "see": 16.0, "notice": 0.75 },
	"careful": { "name": "Careful player", "react": 0.28, "aim": 0.1, "see": 24.0, "notice": 0.95 },
	"bold": { "name": "Bold player", "react": 0.25, "aim": 0.12, "see": 14.0, "notice": 0.85 },
	"practised": { "name": "Practised player", "react": 0.14, "aim": 0.04, "see": 30.0, "notice": 0.99 },
}
var next_look := 0.0
var keys: Array = []

func players(_game: Node) -> Dictionary:
	var out := {}
	for key: String in WHO: out[key] = WHO[key]["name"]
	return out
# `end` is empty until the round is over. "won" counts as winning; any other word is a way to lose. `at`: where the player is, seen from above
func state(game: Node) -> Dictionary: return { "end": game.over, "at": [game.boat.position.x, game.boat.position.z] }
func turn(game: Node, key: String, value: float) -> void: game.numbers[key]["value"] = value
# What stands where, for the map: x, y, how large and what it is. Leave it out when a place says nothing
func map(game: Node) -> Array: return game.rocks.map(func(r): return { "x": r.x, "y": r.z, "r": r.size, "name": "Rock" })
func by(game: Node, how: String) -> Array:
	if game.clock < next_look: return keys
	next_look = game.clock + WHO[how]["react"] * randf_range(0.6, 1.5)
	keys = _look(game, WHO[how]) # what this player sees now, and the keys they hold for it
	return keys
```

- A player holds the keys a person holds, and knows only what a person can see. It never changes the game or reads what is hidden.
- Give each one `randf()` of its own in reacting, aiming and noticing, without `randomize()`. Players that never miss all play the same round.
- `turn` works for the numbers of both files. When something was built from a number at the start, build it again there.
- `by` also presses what starts the round.
- What else `state` gives as a number, such as `"gold"`, `"level"` or `"fights"`, stands on the page for each player, at most eight. In a game with money, loot, quests or levels give those: a player who wins with a full purse says that the shop has nothing left to want.
- In such a game a round is one stretch of it, with the fights, the shop and the quests on the way, because trouble starts where they meet. It lasts at most ten minutes of the game. Let the players buy, sell and go back for more too, as people do.
- Look at one round of each player in pictures (`play.mjs look <game> by:new:10`) before you trust a count. One that circles around something or gets stuck says nothing about the game.

Then `play.mjs runs <game> --by new,careful,bold,practised --times 20`. Don't tune the players until the outcome looks nice: how well they play is a guess, so differences between two sets of numbers say more than the count itself. Tell the person that, and that the rounds say nothing about fun.

## Changing numbers

The person decides how hard their game is. Play before and after, give the counts beside each other, and change a number only when they ask. With 100 rounds for each player, a difference under 14 of 100 can be luck.
