---
name: levels
description: Makes and checks maps for 2D games, in the format of the free editor Tiled. Use it when the person wants a level, a map, a dungeon or a room layout.
---

# Levels

A level is a `.tmj` file: plain JSON that the free editor Tiled (https://www.mapeditor.org) opens and that Phaser, among others, reads as it is. `level.mjs` stands beside this file.

1. Ask what the player should do in it, or take it from the card: where they start, what is in the way, where they get out.
2. Choose the pictures: a tile sheet in the project, or a PNG you draw. All tiles have one size, usually 16 or 32.
3. Write the map: `width`, `height`, `tilewidth`, `tileheight`, `orientation` "orthogonal", `tilesets` with `firstgid` and the sheet, and in `layers` the tile layers with `data`, one number for each place, row by row. 0 is empty; other numbers are `firstgid` plus the place in the sheet. For a large map write a small script that makes the numbers.
4. In the tileset give tiles that stop the player the property `solid` (true). In an object layer put a point named `start` and one named `exit`.
5. `node <folder>/level.mjs check map.tmj` says what is wrong, and whether `exit` can be reached from `start` on foot, in four directions. In a game with jumping or doors a "can't be reached" may be right: say why.
6. `node <folder>/level.mjs draw map.tmj map.png`, look at the picture, and repair what you see. Show it to the person.

When the person changed the map in Tiled, read it again before you write: their changes stay.
