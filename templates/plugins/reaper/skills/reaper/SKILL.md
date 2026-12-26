---
name: reaper
description: Writes, changes, mixes and exports music and sound effects in REAPER. Use it when the person works in REAPER, or for a file that ends in .rpp.
---

# REAPER

`get_tempo` says whether REAPER is reached. REAPER has to stay open while you work.

## The first time
1. REAPER has to be installed and opened once by the person. It is free to try for 60 days, and after that they need a licence.
2. Say what the connection adds: a script in REAPER's own folder, which starts together with REAPER. Only after their yes, run `uvx --exclude-newer 2026-12-26 twelvetake-reaper-mcp==1.17.1 --install-bridge --autostart`, and ask them to open REAPER again.

## Working together
- You change the project that is open, and `undo` takes back your last step. Look first at which tracks are there. Work on tracks of your own: what the person made stays as it is unless they ask.
- Asked for some bars or one instrument, change only those.
- `save_project` only when the person asks, or in a project you started yourself.

## Making a tune
1. A tune from the Sounds page has its notes in `sounds/<name>.json`. Use the same notes, tempo and loop.
2. One track for each instrument (`insert_track`), its notes in one item (`create_midi_item`, `add_midi_notes_batch`, counted in beats), and one track with a reverb that the others send to.
3. REAPER brings no recorded instruments. `track_fx_add_by_name` adds a plugin of the person at its first setting; which sound it plays, they often have to choose in its own window. Ask what they have, and never call a plain tone a violin.
4. Vary how hard the notes are played, or it sounds like a machine.
5. `render_project` with the full path, and `start_time` and `end_time` in seconds. It says how loud the peak is and whether it is silent.

You can't hear it. Measure it, say so, and let the person listen: their ears decide.

## Handing a sound to the game
The sounds of a game stand in `sounds/<name>.wav`, and the game, the story and the Sounds page of Cairvio all use that name. Read how in the skill of the Music and sounds plugin; its folder has `take.mjs`. If that plugin isn't on, ask the person to switch it on.

1. Export to a file outside `sounds/`, as WAV of 16 or 24 bit.
2. `node <folder of the music skill>/take.mjs sounds/<name>.wav <export> --from REAPER --project <the project file>`, with `--loop` when it repeats. It puts the finished sound in the place of the sketch and keeps the sketch's notes beside it.
3. When it says that the file there is the person's own, ask them. Use `--replace` only after their yes.
4. Commit the sound, its `.from.json` and the project file together. Keep project files in `music/`.
