---
name: flstudio
description: Writes, changes, mixes and exports music in FL Studio. Use it when the person works in FL Studio, or for a file that ends in .flp.
---

# FL Studio

`fl_search_tools` finds what you need with its arguments, and `fl_ping` says whether FL Studio is reached.

## The first time
1. FL Studio has to be installed, unlocked and opened once by the person, and then closed.
2. Say what the connection puts on their computer: a script in FL Studio's own folder, the MIDI input that starts it, and a loop port, through which the two wake each other. Only after their yes, run `uvx --exclude-newer 2026-12-26 --from git+https://github.com/geezoria/FLStudioMCP@b5b31c7a7e622130e8ed2efbbec019845a03f7f9 flmcp install --no-clients --port "<name of the loop port>"`. Never leave out `--no-clients`: Cairvio starts the server itself.
   The port: Windows' own `Default Basic App Loopback` when Windows lists it. loopMIDI does the same, but its maker allows only private, non-commercial use, so it is not for somebody who sells games. Without a port only saved projects can be made and exported, and an open song can't be changed. Then set `FLMCP_MIDI_PORT` to the same name.
3. Ask them to open FL Studio. The same command with `doctor` in place of `install ...` says what is still wrong.

## Working together
- Notes, instruments, effects and the mixer change in the song that is open. Say what you change, one musical change at a time, and make a named checkpoint first (`project_save_undo`, or a mixer checkpoint).
- Clips on the timeline can only be changed in the saved file: `project_sync_status`, then a transaction (`project_tx_begin`, `_queue`, `_preview`, `_commit`), then `project_sync_handoff`. With unsaved changes, ask the person to save. Never answer a question of FL Studio for them, and never close it.
- Asked for some bars or one instrument, change only those. What the person made stays as it is unless they ask.
- Two projects open at once get mixed up. Ask them to close one.

## Making a tune
1. A tune from the Sounds page has its notes in `sounds/<name>.json`. Use the same notes, tempo and loop.
2. `channel_load_instrument` loads an instrument or preset that is on this computer. Look what is there first (`plugin_search_presets`), and don't name one that isn't.
3. A new project from notes: `project_flp_build`, first with `dry_run`. A channel without a preset stays silent, and it says so.
4. Each instrument gets its own mixer track, with one reverb for all of them.
5. `project_render` needs FL Studio closed. Ask the person, or let them export it: File, Export, WAV.

You can't hear it. Measure it, say so, and let the person listen: their ears decide.
Never enable the `dnb` extension or install a separator without a yes: those fetch large files.

## Handing a sound to the game
The sounds of a game stand in `sounds/<name>.wav`, and the game, the story and the Sounds page of Cairvio all use that name. Read how in the skill of the Music and sounds plugin; its folder has `take.mjs`. If that plugin isn't on, ask the person to switch it on.

1. Export to a file outside `sounds/`, as WAV of 16 or 24 bit.
2. `node <folder of the music skill>/take.mjs sounds/<name>.wav <export> --from FL Studio --project <the project file>`, with `--loop` when it repeats. It puts the finished sound in the place of the sketch and keeps the sketch's notes beside it.
3. When it says that the file there is the person's own, ask them. Use `--replace` only after their yes.
4. Commit the sound, its `.from.json` and the project file together. Keep project files in `music/`.
