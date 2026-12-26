---
name: wwise
description: Works in Wwise on the sound of a game, and checks that the game and the sound project agree. Use it when there is a .wproj file, or the person wants sound made with Wwise.
---

# Wwise

Wwise is where the sound is made. The game only says "post the event Play_Step", and plays the banks that are built from the project.

## The first time
1. Wwise is a program with a licence of its own, free for small games that are registered: https://www.audiokinetic.com/pricing/for-games. Installing it and making an account is the person's choice.
2. Ask the person to open the sound project, and to switch on Project, User Preferences, Enable Wwise Authoring API. When you only have `where_is_wwise`, call it: it says what is missing.
3. The game needs Wwise's own part for its engine: [Godot](https://github.com/alessandrofama/wwise-godot-integration) (made by others), or the ones for Unity and Unreal that Audiokinetic's Launcher puts in a game. Ask before you put it in.
4. Put the sound project in the project's git, without `.cache` and files that end in `.wsettings`. The built banks do belong with the game, with git LFS when they are large.

## Working
- You work in the project the person has open, and it changes at once. Ask them to save first and to leave the same part alone while you work.
- Three tools lead to all others: `catalog_listDomains`, `catalog_listTools` with a domain, and `catalog_getToolSchema` for one of them. Then run it with `catalog_executeTool` and its own name, such as `ak.wwise.core.object.get`.
- Put changes that belong together between `ak.wwise.core.undo.beginGroup` and `endGroup`, so the person can undo them at once. Then `ak.wwise.core.project.save` and `ak.wwise.core.soundbank.generate`. Without new banks the game plays the old sound.
- Look after each step with `ak.wwise.core.object.get` whether it is there, and read `ak.wwise.core.log.get` after building banks.
- Names are what the game and the sound share. Agree on them with the person before you make many, and never rename one without changing the game too.
- Running Lua, commands of Wwise's own menus, opening another project and committing through Wwise aren't passed on. The person can do that in Wwise, and git goes through your own shell.
- How it sounds is for the person. You can't hear it, so say which events to listen to.

## Before you call it done
`node <folder>/names.mjs <game> <folder with the .wproj>` compares the two without starting anything: names the game asks for that don't exist, banks that need another build, and events nothing asks for. Run it after each change of names. It can't see an event that is chosen in a file only the engine reads, such as a Blueprint of Unreal, and says so.

Sounds and music to start with can come from the skill `music:music`, or from the person's own library.
