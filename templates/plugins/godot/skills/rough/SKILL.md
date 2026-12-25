---
name: rough
description: Builds a rough 3D level from plain blocks at its real size, in Godot or Blender, and checks that a player can get from the start to the exit. Use it for each new 3D level, before anything in it is made beautiful.
---

# A rough 3D level

Play it as grey blocks first. Moving a wall costs a minute now, and days once it has its models and light.

1. Agree with the person what happens in this level, from the start to the exit: what a player sees first, where it gets tense, where they can rest. Use what is already written about the level.
2. Take the size of the player from the game: how high and wide its shape is, how high it steps, how high and far it jumps. One unit is one metre.
3. Build it, in the program where the person wants to work on it:
   - **Godot:** a scene such as `levels/harbour.tscn`, with the tools of `godot:godot` or as a file. One `CSGCombiner3D` with `use_collision = true`, and under it a `CSGBox3D` for each floor, wall and stair, named after what it is. `operation = 2` cuts a hole, such as a door. The person draws further with Godot's own handles, or with the free add-on [CSG Blockout](https://github.com/qwqzhanqwq/Godot-CSG-Blockout) (MIT, Godot 4.6 or newer).
   - **Blender:** with the plugin `blender`, in metres. End the name of what a player can't walk through in `-col`, then Godot gives it walls by itself. Export it as `.glb` into the game.
   - In both, a point named `start` and one named `exit`, and one for each spot a player has to get to, such as `place key`. That is a `Marker3D` in Godot and an empty in Blender.
4. `node <folder>/rough.mjs check <game> levels/harbour.tscn --draw <folder for pictures> --high 1.8 --wide 0.8 --step 0.3 --jump 1.2 --far 3 --fall 6`, with the sizes of this player. It takes a `.glb` too. It says whether the exit and the places can be reached and with which jumps, where a player gets stuck for good, and what they would fall through. Orange in the pictures is where they get stuck, blue a jump. Look at both pictures.
5. Put the player of the game in it, look with `play.mjs look`, and let the person walk through it. Ask what felt long, empty or unclear. Change it, and check again. Only then come the real models, over the blocks.

From Godot to Blender: `node <folder>/rough.mjs blender <game> levels/harbour.tscn harbour.glb`. From then on the level lives in one of the two, so say which one. It never writes over a file that is there.

- Never build a level again that the person has changed: open what is there, and change only what they ask for.
- The check walks and jumps by the numbers you give it. A player or crate that already stands in the level is left out. It knows no ladders, lifts, doors that open, water or double jumps: count those in, or say that you left them out. It can't say whether a level is fun.
- Many CSG blocks are slow in a finished game. Turn them into an ordinary mesh when the shape is settled (in Godot: select the combiner, CSG, Bake Mesh Instance and Bake Collision Shape).
