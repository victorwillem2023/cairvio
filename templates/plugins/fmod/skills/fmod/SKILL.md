---
name: fmod
description: Works in FMOD Studio on the sound of a game, and checks that the game and the sound project agree. Use it when there is an .fspro file, or the person wants sound made with FMOD.
---

# FMOD

FMOD Studio is where the sound is made. The game only says "play event:/SFX/Step", and plays the banks that are built from the project.

## The first time
1. FMOD Studio is a program with a licence of its own, free for small games: https://www.fmod.com/licensing. Installing it and making an account is the person's choice.
2. Ask the person to open the sound project and the console (Window, Console, or Ctrl+0). Your tools work through that console. When you only have `where_is_fmod`, call it: it says what is missing.
3. The game needs FMOD's own part for its engine. Take the one of the same version as FMOD Studio: [Godot](https://github.com/utopia-rise/fmod-gdextension) (made by others, MIT), [Unity](https://www.fmod.com/docs/2.03/unity/welcome.html) or [Unreal](https://www.fmod.com/docs/2.03/unreal/welcome.html). Ask before you put it in the game.
4. Put the sound project in the project's git, without its `Build`, `.cache`, `.unsaved` and `.user` folders. The banks do belong with the game, with git LFS when they are large.

## Working
- You work in the project the person has open, and it changes at once. Ask them to save first and to leave the same event alone while you work.
- `fmod_create_event` makes an event with a sound in a bank in one go. `fmod_describe_class` says what else something can have. Save with `fmod_project_save`, then build with `fmod_project_build`. Without that build the game plays the old sound.
- A result that begins with `ERROR` or `error()` did nothing. Look again with `fmod_Event_getPath` or `fmod_get_property` before you say something is made.
- Names are what the game and the sound share: `event:/SFX/Step`. Agree on them with the person before you make many, and never rename one without changing the game too.
- Not everything of FMOD's scripting is here: what starts programs or opens windows isn't passed on. The person can do that in FMOD Studio.
- How it sounds is for the person. You can't hear it, so say which events to listen to.

## Before you call it done
`node <folder>/names.mjs <game> <folder with the .fspro>` compares the two without starting anything: names the game asks for that don't exist, events in no bank, banks that need another build, and sounds nothing asks for. Run it after each change of names. It can't see a sound that is chosen in a file only the engine reads, such as a Blueprint of Unreal, and says so.

Sounds and music to start with can come from the skill `music:music`, or from the person's own library.
