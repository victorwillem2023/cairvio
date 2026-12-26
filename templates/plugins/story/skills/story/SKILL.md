---
name: story
description: Works on the story of a game, its scenes, characters and dialogue, and puts it in the game with Ink. Use it when the person wants a scene, a quest, a conversation or a choice written, changed or built, or wants the story translated or spoken by actors.
---

# Story

The story is the person's. They write it on the Story page of Cairvio, and you build it or help with it. Read before you write a word:

1. `story/book.md`: what they want, and the rules of the world.
2. `characters/<name>.md` of everyone in the scene: `## Who`, `## How they talk`, and `## Looks` when somebody designed them. Never let someone talk in another way.
3. `story/story.ink`: the scenes. A line `INCLUDE storm.ink` at its top takes in another file of the folder `story`, a chapter: read those too. `story/board.json` only holds where the cards lie; leave it alone.

## How a scene is written

A scene is one knot. Keep this shape, because the storyboard shows it and lets the person change it:

```
=== the_bell ===
# scene: The bell
# place: The lighthouse
# hear: One deep bell
# sound: bell
# under: same
You ring the bell. The storm turns.
bram: Evening! # as: A man on the rocks
+ [Go up] -> the_lamp
+ [Wait] -> END
```

- The name of the knot is fixed: small letters, digits and `_`. It never changes, also when the title does. The same goes for the name of a character and of a sound. The file, the Blender model and the node in the game have that same name.
- Always all five tags, in this order, with `none` where there is nothing. `# sound:` is the sound that starts, `# under:` what goes on below it: a name, `same` or `none`. Leave none out and add no other: InkForGodot 1.0 mixes tags up when one scene has more than the one before it.
- A speaker is the fixed name of a character. `# as:` is what the player reads as long as the name isn't known yet.
- An ending is `-> END`, alone on the last line or behind a choice. A scene that goes on without a choice ends with `-> next_scene`.
- With variables, conditions or more (`VAR`, `{ }`, `~`) a scene still works in the game, but the person can only look at it on the storyboard. Say so before you do it.

- `#id:the_bell_k3f9` at the end of a line, or inside the `[ ]` of a choice, is the fixed name of that line. Its translations and its recording hang on it. Keep it when you change the words, and take it along when you move the line. Never write one yourself, or copy one.

Never change what happens or what somebody says without asking. When something doesn't fit, say what and give a proposal.

A large story, or one with more than one writer, has a file for each chapter. A new scene goes in the chapter it belongs to. Never move a scene to another file without asking, and give no two scenes the same name, also not in two files.

After every change: `npx inkcheck story/story.ink --max-time 30`. It plays the ways through and finds dead ends. Never without that limit: a story in which the player can come back to a scene has no last way, and it would go on for hours. When it stops by the limit, say that it did not see every way. Tell the person before the first time that npx fetches it.

## Other languages and voices

`lines.mjs` stands beside this file and needs only Node. The person sees the same under "Languages" on the Story page.

- `node <folder>/lines.mjs look` says how far each language and voice is, and which lines are put together from pieces. Write those out: nobody can translate or speak half a sentence.
- `... give . nl fr` gives new lines a name and brings `story/lines/nl.po` up to date. What was translated stays. Where the words changed since, it is marked to look at again.
- `... voices .` makes a list for each character in `story/lines/voices/`. A recording is called after its line, `voices/the_bell_k3f9.wav`. Another folder: `--in audio/voices`.
- `... table . text/story.csv --from en` makes the one table that the game reads. `give` keeps it up to date; `look` fails when it is behind, so it can be a check of the project. Never change it by hand.

In the game, take the `id:` from the tags of a line, or of a choice, and look that name up in the table: in Godot `tr(id)`, with the table under `locale/translations`; in Unity a String Table with this CSV. A value such as `{coins}` stands in the text as it is: fill it in from the variable of the story. `<id>_as` is what stands for a name that isn't known yet, and `name_bram` the name itself. Play `<id>` from the folder of the voices when there is one, and nothing when there isn't.

A translation you make yourself is a draft: say so, and never put it in as finished.

## In the game

- **Godot**: InkForGodot, free, in the Godot Asset Store. Import a new project twice when you do that without a window (`godot --headless --import`): the first time it can stop with an error. Show the name from `# <name>` in the character's file, not the fixed name. With the plugin Music on, its `Sounds.scene(tags)` plays the `# sound:` and `# under:` of a scene.
- **Unity**: ink-unity-integration, by the makers of Ink. **Web**: inkjs. **Unreal**: Inkpot.
- Don't make a dialogue system of your own, and keep no second copy of the text: the game reads `story/story.ink`, and the chapters through it.
- Play the scene afterwards and take each choice. Look at the names, the sounds and the way on.
