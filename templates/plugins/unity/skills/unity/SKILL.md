---
name: unity
description: Works in the Unity editor. Use it when the project has Assets and ProjectSettings folders, or the person wants a game made in Unity.
---

# Unity

The tools are Unity's own, one for each group: give the name in `command` and the rest in `args`. Lesser used groups (animation, navmesh, physics settings) are left out: `unity command --project-path <folder>` in the shell lists and runs them all.

## The first time
Run `unity status --project-path <folder>`. When it finds no editor:
1. Unity itself is many gigabytes and needs an account. Personal use is free up to an income that Unity sets: https://unity.com/products. Installing it is the person's choice.
2. `unity pipeline install` in the project puts Unity's package in it. This changes `Packages/manifest.json`, so say so. It needs Unity 6 or newer.
3. Ask the person to open the project in Unity. Or start it without a window: the Unity program with `-batchmode -projectPath <folder>` and without `-quit`. Stop that one yourself when you are done.

## Which folder
An editor works in the one folder it has open. Before the first change, see in `unity status` that it is the folder you work in. With a work folder of your own, never change the person's through their editor: start one without a window on yours. In a new work folder, run `cairvio gate --all` before you start Unity there yourself: it first copies what Unity prepared in the main folder (`Library`), also when the game is open there. Without that copy the first start takes minutes, because Unity takes in every file again.

## Working
1. Read the console before and after each change. Wait until Unity is done compiling before you use a new script.
2. Move, rename and remove files with `asset`, never on disk: each has a `.meta` file that scenes find it by.
3. Look at the game with `capture`, also while it plays, and repair what you see. Take it through the game's camera, and ask for a size when the tool takes one: the game view can come out black or stretched. Save pictures outside `Assets`.
4. Run Unity's own tests with `test`, and say what failed. `cairvio gate` lets Unity compile the code and run its EditMode tests, once for the same files. It can't while the game is open in Unity: then it says "not checked", so say whether Unity compiled the code.
5. `script_eval` runs any code in the editor: use it only when no other tool fits.
6. Save the scene when you are done, and stop playing: what changes while it plays is lost.
