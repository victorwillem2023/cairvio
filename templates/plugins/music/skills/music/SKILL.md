---
name: music
description: Writes music and sound effects for games with code, as WAV files. Use it when the person wants music, a tune, a jingle or a sound, also wind, water, rain, thunder or wood.
---

# Music and sounds

`tune.mjs` stands beside this file. It turns notes into sound; nothing is downloaded.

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

6. You can't hear it. Say so, and ask the person to listen. Keep the JSON beside the WAV, so one word from them ("calmer", "less bass") changes it.

## One name for each sound

The person sees, hears and changes the sounds on the Sounds page of Cairvio. That works because everything says the same name:

- A sound is `sounds/<name>.wav` in the game, beside `project.godot` if there is one, with its notes in `sounds/<name>.json`. The name says the moment, not the sound: `rock_hit`, not `crack_2`. Small letters, digits and `_`.
- The name never changes. Another sound for that moment replaces the file, so the code and the story stay as they are. A file without its notes beside it, or that somebody changed since, is the person's: never write over it. Look in `sounds/` first: two places with the same moment use one name.
- **Godot**: copy `sounds.gd` from beside this file into the game, and make it an autoload called `Sounds`. Then `Sounds.play("rock_hit")`, `Sounds.under("sea")` for what goes on below everything, and `Sounds.scene(runner.get_current_tags())` after each line of an Ink story, for its `# sound:` and `# under:`. Don't write a second player.
- Elsewhere: load `sounds/<name>.wav` by that path, so it can be found.
