---
name: synkopa
description: Writes, changes, mixes and exports music in Synkopa, a free program in the style of FL Studio. Use it when the person works in Synkopa, or for a file that ends in .synkopa.
---

# Synkopa

`synkopa_run` takes the words of one command as a list, such as `["bpm", "92"]`. `["help"]` names them all. If the tools aren't there, Synkopa has to be installed and opened once.

## Where you work
- Without `project` you change the song the person has open, and each change is one step they can undo. Nothing is saved until they save.
- With `project`, the full path of a `.synkopa` file, you work on that file and the program can stay closed. A file that is open in the program is refused with `FILE_OPEN`: change it in the program then, and never use `--force`.
- `synkopa_context` first, always. Take the ids from it. Give `ifRevision` or `--if-revision` with each change: `REVISION_CONFLICT` means the person changed something, so read again.

## Working together
- One musical change is one step, named for the person (`"label": "Calmer in bars 9 to 12"`).
- Asked for some bars or one instrument, change only those. Read the pattern with `full: true`, change those notes, and put it back with `putPattern`. A note without `v` is at full strength.
- A part the person made stays as it is unless they ask.

## Making a tune
1. A tune from the Sounds page has its notes in `sounds/<name>.json`. Use the same notes, tempo and loop.
2. Instruments: `["channels", "--keys", "--instrument", "harp"]`; `["catalog"]` names them. Most are fetched once in the program (Instruments, Download), so ask the person. There are no recorded horns, trumpets or choirs: say so instead of passing off a synthesizer as one.
3. Give each instrument its own place in the mixer, and one room for all of them: an insert with a `reverb`, reached by `sends`.
4. Vary how hard the notes are played, or it sounds like a machine.
5. `["render", "--out", "<file>.wav", "--from", "0", "--to", "64", "--wrap-tail", "--wav-bits", "24"]`, with `--project` or in the program. `--wrap-tail` lets the end ring on into the start, so use it for what repeats and leave it out for the rest. It says how loud the peak is.

You can't hear it. Measure it, say so, and let the person listen: their ears decide.
Models it can fetch (`--install`) are large and have a licence of their own: ask first.

## Handing a sound to the game
The sounds of a game stand in `sounds/<name>.wav`, and the game, the story and the Sounds page of Cairvio all use that name. Read how in the skill of the Music and sounds plugin; its folder has `take.mjs`. If that plugin isn't on, ask the person to switch it on.

1. Export to a file outside `sounds/`, as WAV of 16 or 24 bit.
2. `node <folder of the music skill>/take.mjs sounds/<name>.wav <export> --from Synkopa --project <the project file>`, with `--loop` when it repeats. It puts the finished sound in the place of the sketch and keeps the sketch's notes beside it.
3. When it says that the file there is the person's own, ask them. Use `--replace` only after their yes.
4. Commit the sound, its `.from.json` and the project file together. Keep project files in `music/`.
