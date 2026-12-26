---
name: music
description: Writes music and sound effects for games with code, as WAV files. Use it when the person wants music, a tune, a jingle or a sound, also wind, water, rain, thunder or wood.
---

# Music and sounds

`tune.mjs` stands beside this file. It turns notes into sound. For music it can use recorded instruments, which are fetched once.

1. Ask, or take from the game: the mood, how fast, and whether it repeats.
2. Write the song as JSON:

```json
{ "bpm": 110, "loop": true, "tracks": [
  { "sound": "pluck", "volume": 0.8, "notes": "A4:1 C5:1 E5:1.5 D5:.5 C5:1 B4:1 A4:2" },
  { "sound": "soft", "volume": 0.4, "notes": "A3+C4+E4:4 F3+A3+C4:4" },
  { "sound": "bass", "volume": 0.7, "notes": "A2:1 -:1 A2:1 -:1 F2:1 -:1 F2:1 -:1" },
  { "sound": "drums", "volume": 0.6, "notes": "kick:1 hat:.5 hat:.5 snare:1 hat:1 kick:1 hat:.5 hat:.5 snare:1 hat:1" } ] }
```

A note is its name and octave, then how many beats it takes. `+` plays notes together and `-` is a rest. Sounds: `square`, `triangle`, `saw`, `soft`, `pluck`, `bell`, `bass`, and `drums` with `kick`, `snare`, `hat`. With `loop` the last notes ring on into the start, so it repeats without a gap, in Godot too without a setting. `"loud": 0.5` makes all of it softer.

3. `node <folder>/tune.mjs sounds/rock_hit.json sounds/rock_hit.wav` makes the sound and says how long each track is. Tracks of a song that repeats should be equally long.
4. For a sound effect add `"slide": 12` to a track: every note then goes that many steps up, or down with a minus. A jump is one short `square` note with a slide up, a coin two `bell` notes.
5. Nature has sounds of its own, and the note says how high: `wind` (A4, a whistle at A5), `water` (each note is one wave; short and high is a splash), `rain` (A4), `thunder` (A2), `creak` (rope or a mast, A2), `wood` (a knock, A3) and `crack` (A2). Wind or rain that repeats is one note as long as the loop. Hitting a rock at `"bpm": 60`:

```json
{ "bpm": 60, "tracks": [
  { "sound": "crack", "notes": "A2:.3" },
  { "sound": "creak", "volume": 0.4, "slide": -7, "notes": "-:.2 E3:.5" } ] }
```

6. You can't hear it yourself. Say so, and ask the person to listen. Keep the JSON beside the WAV, so one word from them ("calmer", "less bass") changes it.

## Recorded instruments

Use these for music: a melody on a real cello says more than a computer tone. They need a file of 76 MB on this computer, for all projects together. `node <folder>/instruments.mjs` says whether it is there and names all the instruments with their keys. If it isn't there, ask the person before `node <folder>/instruments.mjs get`, or let them press "Get the instruments" on the Sounds page. Songs with only the sounds above keep sounding as they did.

<!-- rules -->
A song with recorded instruments is written the same way, with a few more things that may be left out:

```json
{ "bpm": 76, "loop": true, "bar": 4, "feel": 0.6, "room": "hall", "tracks": [
  { "sound": "cello", "role": "melody", "volume": 0.7, "notes": "D3:3 F3:1 A3:2 G3:2 F3:3 E3:1 D3:4" },
  { "sound": "violins", "role": "chords", "volume": 0.6, "notes": "D4+F4+A4:8 D4+F4+A4:4 C#4+E4+A4:4" },
  { "sound": "harp", "role": "colour", "volume": 0.5, "notes": "D4:1 A4:1 D5:1 F5:1 D4:1 A4:1 D5:1 F5:1 D4:1 A4:1 D5:1 F5:1 C#4:1 A4:1 C#5:1 E5:1" },
  { "sound": "basses", "role": "bass", "volume": 0.6, "notes": "D2:8 Bb1:4 A1:4" } ] }
```

- Bowed: `violins`, `quick_violins`, `celli`, `quick_celli`, `basses`, `violin`, `viola`, `cello`, `fiddle`. Blown: `flute`, `piccolo`, `recorder`, `pan_flute`, `ocarina`, `oboe`, `english_horn`, `clarinet`, `bassoon`, `trumpet`, `horns`, `trombone`, `tuba`, `brass`, `accordion`. Plucked: `harp`, `guitar`, `steel_guitar`, `electric_guitar`, `mandolin`, `banjo`, `dulcimer`, `upright_bass`, `bass_guitar`, `pizzicato`. Keys: `piano`, `electric_piano`, `celesta`, `music_box`, `church_organ`. Struck: `glockenspiel`, `vibraphone`, `marimba`, `kalimba`, `tubular_bells`, `church_bell`, `timpani`, `taiko`, `big_drum`. Voices: `choir`, `ooh`. Still: `bowed_glass`, `space_voice`, `halo`.
- `kit`, `brushes` and `orchestra_drums` play `kick`, `snare`, `hat`, `open`, `tom`, `low`, `cymbal`, `ride`, `shaker`, `tambourine`, `clap` and `rim`.
- `role` is `melody`, `chords`, `bass`, `beat` or `colour`. The balance is measured from it, so `volume` 0.7 is good to begin with. `room` is `none`, `room`, `hall`, `church`, `cave` or `sea`. `feel` goes from 0, exactly on the beat, to 1, very loose.
- Good music has one clear melody that breathes, with rests in it and a shape that comes back a little changed. Give each track its own height, move the chords by small steps, and use 3 to 6 tracks.
- Don't put `wind`, `water`, `rain` and the others above in the same song. They are a sound of their own.
<!-- end of rules -->

## Listen before you say it is done

- `tune.mjs` measures music of recorded instruments and says it: who covers the melody and in which bars, who is hardly heard, whether it grows, and whether it jumps where it repeats. Repair what isn't meant.
- **Judge the music from its notes.** Read them in the `.json` bar by bar: does the melody breathe and come back changed, do the chords carry it, does the bass clash, does the end lead back to the beginning? You know every note, and AIs judge music much better from written notes than from the sound.
- `node <folder>/listen.mjs sounds/theme.wav "calm, a little sad, night at sea"` lets another AI hear the sound itself: instruments, balance, space, mood, clicks. It uses the listener the person chose on the Sounds page (Gemini or GPT), with their own key; `--with gemini` or `--with openai` takes another one. It costs them one to a few cents, so do it once you think it is good and at most twice for a sound. The sound leaves the computer. Without a key it says so: then go on without it, and never ask for a key in a talk.
- Say where each opinion comes from: measured, read from the notes, or heard. A listening AI can make things up. When it and the measurements differ, say both, and trust the measurements. The person's ears decide.

## One name for each sound

The person sees, hears and changes the sounds on the Sounds page of Cairvio. That works because everything says the same name:

- A sound is `sounds/<name>.wav` in the game, beside `project.godot` if there is one, with its notes in `sounds/<name>.json`. The name says the moment, not the sound: `rock_hit`, not `crack_2`. Small letters, digits and `_`.
- The name never changes. Another sound for that moment replaces the file, so the code and the story stay as they are. A file without its notes beside it, or that somebody changed since, is the person's: never write over it. Look in `sounds/` first: two places with the same moment use one name.
- A finished sound from a composer or another program takes the place of a sketch with `node <folder>/take.mjs sounds/<name>.wav <file> --from <program or person>`, with `--loop` when it repeats and `--project <file>` for the project it came from. It keeps the notes of the sketch in `sounds/<name>.from.json`, and refuses to go over what is the person's own. `--replace` only after their yes.
- **Godot**: copy `sounds.gd` from beside this file into the game, and make it an autoload called `Sounds`. Then `Sounds.play("rock_hit")`, `Sounds.under("sea")` for what goes on below everything, and `Sounds.scene(runner.get_current_tags())` after each line of an Ink story, for its `# sound:` and `# under:`. Don't write a second player.
- Elsewhere: load `sounds/<name>.wav` by that path, so it can be found.
