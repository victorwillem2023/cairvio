---
name: characters
description: Makes a character of the game from its sheet, as a 3D model in Blender or as sprites, so that it looks like the person designed it. Use it when a character has to be made, changed or put in the game.
---

# Characters

The person designs everyone on the Characters page of Cairvio. You make them for the game from that sheet. The look is theirs: never change a colour, a height or a shape because it is easier. When something can't be made that way, say so and give a proposal.

Read first:

1. `characters/<key>.md`: `## Who`, and `## Looks` with the height in centimetres, the shapes, every colour, and what always stays the same.
2. `characters/concept/<key>/front.svg`, `side.svg` and `back.svg`: the drawing from three sides, one unit for each centimetre, with the feet at the bottom. The side looks to the left. In a drawing of an animal or a thing each shape has a `data-part` with the name of its colour.
3. The characters that are in the game already, for the style: how round, how many triangles, which materials.

`<key>` is the fixed name: small letters, digits and `_`. The file, the model, the node in the game and the name in the story all have it. It never changes, also when the name does.

## A 3D model

Work in Blender, with the skill of the `blender` tool. Without that tool or Blender, say what is missing and stop.

1. Real size: `height_cm` is the height up to the top of the head, without a hat. One unit is one metre.
2. The origin is on the ground, right between the feet. In Blender the character looks along -Y, so that it looks along +Z in the game.
3. One material for each colour of the sheet, with the same name (`skin`, `coat`), rough and without metal, unless the sheet says otherwise. Give Blender the colours as they are: `#rrggbb` is sRGB, and a script of Blender wants linear numbers.
4. Compare it with the sheet from the front, the side and the back with `look`, at the same height. Outline first, then the parts, then the colours. Repair what differs and look again.
5. Save `<key>.blend` where the project keeps its Blender files, and export to `characters/<key>.glb` in the folder with `project.godot`. When the project has no Godot game, put it where the game keeps its models.

A game with movement needs a skeleton: see Movements.

## Movements

The person chooses and changes the walk on the Moves page of Cairvio, and Cairvio has Blender put it in the model. So never make or change `walk` yourself, unless they ask for something that page can't do. Every other movement is yours to make.

1. The skeleton of someone on two legs has these bones, spelled like this: `hips` (the one all others hang on), `chest`, `head`, and for each side `thigh.L`, `shin.L`, `foot.L`, `arm.L` (upper arm) and `hand.L` (forearm with the hand), with `.R` for the other one. `.L` is on the +X side. A bone begins where its joint is: `foot` at the ankle, `hand` at the elbow. More bones are fine, such as `hat` and `scarf` for what hangs loose, or `spine` between hips and chest. An animal or a thing gets the bones it needs.
2. Make it standing straight, with the feet flat on the ground. Bend each knee and elbow far with `look`: nothing may tear or go through the clothes.
3. Save it as `<key>.blend` in the project, one file with that name. Without it the Moves page can't put the walk in.
4. A movement is an action with a plain name, such as `idle`, `run` or `jump`, with a fake user so that it stays in the file. One that repeats ends in the pose it begins with. A foot that stands doesn't slide.
5. Export with every action. Those that were in the model before are still there, also `walk`. So are the parts, each with the name it has in the file: Cairvio changes nothing when one would go missing. `walk_before` is a walk that made way for one of the person: only take it out when they ask.
6. Film it in the game: `node ingame.mjs` as below, with the name of the movement at the end. Look at the pictures before you say it is done.

In Godot a movement from a model plays once. Set `loop_mode` of its animation for one that repeats. The walk goes on the spot: move the character as fast as its feet go, `inModel.metres` in `characters/moves/<key>.json` for each round.

## Sprites

1. Look at how large a tile or another sprite of this game is, and choose the size from that. Ask when there is nothing to go by.
2. Make the views the game needs, with the colours of the sheet and nothing between them that isn't on it, apart from a lighter and a darker one of each.
3. One picture goes to `characters/<key>.png`. A sheet with movement also gets `characters/<key>.tscn`, with an `AnimatedSprite2D` that has its animations, so that the game and Cairvio show the same thing.

## When it is done

1. In `## Looks` of `characters/<key>.md`, write the value of `mark` behind `made_from:`. That says which look was made: when the sheet changes later, Cairvio says that the game has an older one. Change nothing else in that part.
2. Use the character in the game from that one file. When it needs a collision or a script, make `characters/<key>.tscn` with the model in it.
3. In Godot, look at it in a scene: `node ingame.mjs <folder with project.godot> res://characters/<key>.glb res://<scene>.tscn <picture>.webp`, with the script from the folder of the skill of the `godot` tool. Cairvio shows the same picture under "In the game". Never call a drawing, or a picture from Blender, "in the game".
