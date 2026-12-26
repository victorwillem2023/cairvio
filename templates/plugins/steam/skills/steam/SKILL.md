---
name: steam
description: Prepares a game for sale on Steam, whatever engine it is made with, using Steam's own upload program. Use it when the person wants their game on Steam, or a new version of it there.
---

# A game on Steam

Prepare everything, and leave these to the person: making the account, papers and bank, paying, signing in, sending something in, setting a build live, and Release. Never ask for their password or a code, and never type one. Never upload without their yes for this version.

`steam.mjs` stands beside this file. It signs in nowhere and uploads nothing.

1. `node <folder>/steam.mjs dates <project> 2027-05-01` gives the last day for each step. Do this first: from nothing to a release takes at least a month and a half, and a store page that is online for months gets more players. Put the steps of the person on the board, with their day.
2. `node <folder>/steam.mjs start <project>` makes `steam/steam.json`. Fill in the finished game, as players get it: a release build, never a debug build, in a folder of its own. For Godot on Windows that is `windows.mjs` of `godot:godot`, with `--for linux` or `--for mac` for those.
3. Make the store page in `steam/store`:
   - Pictures: `header`, `small`, `main`, `vertical`, `library-capsule`, `library-header`, `library-hero`, `library-logo`, `icon`, `shortcut`, and five or more in `screenshots`. The check says the size of each. On the first six stands the name of the game and no other word; on the hero none at all.
   - Screenshots come from the game itself, while it is played. A sketch or a made picture is never one of them.
   - A trailer is asked for too, and the first one has to show the game being played.
   - `short.txt`, `about.txt`, and `ai.txt`. Steam asks what in the game was made with AI (pictures, sound, texts, translations), and shows the answer to players. Read it from the project: what came from the Studio or an agent is in there. Let the person read it, because they sign for it.
   - Say only what the game has now. Controller, languages, saves in the cloud and achievements are checked by Steam.
4. `node <folder>/steam.mjs check <project>` says what is missing or wrong. Look at the pictures yourself as well, also at the size of a stamp: can the name still be read?
5. When the person has the account and paid for the game, they give you two numbers for `steam.json`: the app and its depot. Then `node <folder>/steam.mjs files <project>` writes `try.vdf` and `upload.vdf`, and says the commands.
6. `steamcmd` is part of Steam's SDK (Steamworks, Downloads), in `tools/ContentBuilder`. The person signs in once themselves, in their own window, best with a second Steam account that may only change and publish this game. After that `steamcmd` remembers it, and you can run `try.vdf`. Read the log in `dist/steam/log`: are the files the right ones? Then ask, and only then run `upload.vdf`.
7. The person sets the build live, installs the game from Steam, and plays it for five minutes. Steam looks at whether somebody did.

- Saves in the cloud need no code: in Steamworks under Cloud, Auto-Cloud takes the folder where the game keeps them. A Godot game keeps them in `Godot/app_userdata/<name of the game>` under the roaming app data of Windows. The name may not change after that.
- Achievements and the like need Steam's own library in the game, for Godot [GodotSteam](https://github.com/GodotSteam/GodotSteam). A game can be sold without it, so ask first whether they want it.
- For a new version: build, `check`, `files`, try, ask, upload. With `beta` in `steam.json` it goes to a beta branch first.
- Steam changes its rules. When Steamworks says something else than this page, Steamworks is right: see https://partner.steamgames.com/doc/store/review_process.
