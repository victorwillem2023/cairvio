---
name: scans
description: Finds and fetches free 3D models, surfaces and skies, scanned from real ones. Use it when a game or 3D scene needs rocks, plants, furniture, props, ground, walls or a sky that look real.
---

# Free scans

Everything comes from Poly Haven and may be used and changed freely, also in what is sold (CC0). `scans.mjs` stands beside this file.

1. `node <folder>/scans.mjs find model mossy rock`: also `find surface forest ground` and `find sky sunset`. In English, with one or two plain words. It says how big each is in metres, how many triangles it has and how much there is to fetch.
2. `node <folder>/scans.mjs show model rock_07 boulder_01` fetches a small picture of each. Look at them before you choose: a name says little.
3. `node <folder>/scans.mjs get model rock_07 <folder of the game for models>`: also with several names at once. Pictures are 1k; add `--at 2k` only for what fills the screen. What is heavier than 40 MB is refused, unless you add `--most 80`: whole trees can be hundreds. It writes down where each came from in `SOURCES.md` there. Keep that file, and give the folder an entry in the project's `licences`, so its check knows: `{ "name": "Poly Haven", "files": ["<folder>/**"], "licence": "CC0", "terms": "https://polyhaven.com/license", "commercial": "yes" }`.

## In a game
- Count triangles: under about 10,000 for what stands there often, and one shared mesh for many copies (in Godot a `MultiMesh`). A scan of 80,000 is for one thing close by. Give a far copy less detail, or none.
- Leaves and grass come with see-through pictures. In Godot set transparency on Alpha Scissor and culling on Disabled, and add a little Backlight, or they look wrong and are slow.
- `relief.jpg` of a surface is a normal map (OpenGL, as Godot, three.js and Blender want it). `arm.jpg` holds three in one: red is shade in corners (AO), green is roughness, blue is metal.
- A picture of a surface covers the metres that `find` says. Repeat it at that size, or stones become boulders.
- Use a few that belong together, from one kind of place and in one light. Then look at the game itself, not only at the model.
