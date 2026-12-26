---
name: itch
description: Prepares a game for itch.io, as a download or played in the browser, using itch.io's own upload program butler. Use it when the person wants their game on itch.io, or a new version of it there.
---

# A game on itch.io

itch.io costs nothing and has no review, so it is a good first place for a demo or a game that isn't finished. Prepare everything, and leave these to the person: making the account and the page, signing in, a price and papers for money, and making the page public. Never ask for their password or key, and never type one. Never upload without their yes for this version.

`itch.mjs` stands beside this file. It signs in nowhere and uploads nothing.

1. `node <folder>/itch.mjs start <project>` makes `itch/itch.json`. Fill in each finished game, as players get it: a release build in a folder of its own. A channel is where it goes: `windows`, `linux`, `mac`, or `web` for a game in the browser. Someone who only has to click plays sooner, so ask whether the game can run in the browser.
2. Make the page in `itch/page`: `cover` (630 by 500, readable at half that size), three or more in `screenshots` from the game itself while it is played, `short.txt`, `about.txt` and `ai.txt`. itch.io asks whether something was made with AI. Read that from the project, and let the person read it: they answer for it.
3. `node <folder>/itch.mjs check <project>` says what is missing or wrong, and what would stop a game in the browser. Look at the pictures yourself as well.
4. The person makes the page on https://itch.io/game/new and leaves it as a draft. Its address gives the name for `itch.json`: `name.itch.io/my-game` is `name/my-game`.
5. `butler` comes from https://itch.io/docs/butler/installing.html. Ask before you install it. The person runs `butler login` once themselves.
6. `node <folder>/itch.mjs push <project>` says the commands. Run the one to try, and read the list: are these the right files? Then ask, and only then upload. On a public page players get it at once.
7. The first time with a game in the browser, the person sets the kind of project to HTML on the page, and turns on "This file will be played in the browser" for that upload.
8. The person opens the page in a private window, plays the game for five minutes from there, and only then makes it public.

- For a new version: build, `check`, `push`, try, ask, upload. butler sends only what changed.
- When itch.io says something else than this page, itch.io is right: see https://itch.io/docs/butler/pushing.html and https://itch.io/docs/creators/html5.
