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

A game with movement needs a skeleton. Ask which movements are needed, make those, and name them plainly, such as `idle` and `walk`.

## Sprites

1. Look at how large a tile or another sprite of this game is, and choose the size from that. Ask when there is nothing to go by.
2. Make the views the game needs, with the colours of the sheet and nothing between them that isn't on it, apart from a lighter and a darker one of each.
3. One picture goes to `characters/<key>.png`. A sheet with movement also gets `characters/<key>.tscn`, with an `AnimatedSprite2D` that has its animations, so that the game and Cairvio show the same thing.

## When it is done

1. In `## Looks` of `characters/<key>.md`, write the value of `mark` behind `made_from:`. That says which look was made: when the sheet changes later, Cairvio says that the game has an older one. Change nothing else in that part.
2. Use the character in the game from that one file. When it needs a collision or a script, make `characters/<key>.tscn` with the model in it.
3. In Godot, look at it in a scene: `node ingame.mjs <folder with project.godot> res://characters/<key>.glb res://<scene>.tscn <picture>.webp`, with the script from the folder of the skill of the `godot` tool. Cairvio shows the same picture under "In the game". Never call a drawing, or a picture from Blender, "in the game".
