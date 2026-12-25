---
name: translate
description: Keeps the text of a Godot game ready for other languages, and finds loose text and text that doesn't fit. Use it as soon as a game shows words, and when it gets another language.
---

# Text that can be translated

Pulling words out of the code later is slow work. From the first screen on, every word a player reads stands in one table. That costs nothing, also when the game stays in one language.

## How
- A table `text.csv` in the game: `keys,en` on top, then a row for each text, like `MENU_START,Start`. Another language is one more column. Godot takes it in by itself. Switch each language on under `[internationalization]` in `project.godot`: `locale/translations=PackedStringArray("res://text.en.translation")`.
- A text of a node that is a key, like `text = "MENU_START"`, is translated by Godot. A name or a logo that stays the same gets `auto_translate_mode = 2`.
- In code, `tr("COINS_FOUND") % n`. Put the whole sentence in the table, with a place to fill in, never pieces glued together: other languages have another order. For one and many, `tr_n`.
- Leave room: many languages need a third more. Let containers and `autowrap_mode` do the work instead of fixed sizes.
- Dialogue in its own files (Ink, `.tres`, JSON) needs its own way for each language. Choose that before there are many lines.

## The checks
1. `node <folder>/loose.mjs <game>` reads the files, without Godot, in a second. It names text a translator can't reach, keys that are in no table, and mistakes in the tables, such as `%d` in one language and `%s` in another. What stands under "Perhaps" is a guess: look at it yourself.
2. Make it a check of the project: copy `loose.mjs` to `tools/loose.mjs`, and run `node tools/loose.mjs <game>` in a test. A game that has much loose text already runs it once with `--later`. Then only new text counts. Tell the person how many are on that list, and take some off when you are at work there anyway.
3. `node <folder>/fits.mjs <game> --at menu,shop` opens the screens in every language, and once with text that is a third longer, also before there is any translation. It says what is cut off, runs off the screen, lies over something else, or has letters the font lacks. A part that can't stand alone is left out with `--leave card.tscn`. Look at the picture too (`play.mjs look`, skill `godot:godot`).

A translation you make is a draft. Say so, and let somebody who speaks the language read it before players do.
