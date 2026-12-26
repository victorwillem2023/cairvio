---
name: love
description: How a game in LÖVE (Love2D) is built, played and looked at in this project. Use it for any work on the game itself.
---

# A game in LÖVE

- The game is in `game`. `game/main.lua` starts it and `game/conf.lua` sets its window. Give each part a file of its own (`game/enemies/bat.lua`) and take it in with `require("enemies.bat")`.
- `npm run dev` plays it in the browser, on 127.0.0.1 and the port in `PORT`. Leave `tools/preview.mjs` as it is. Open the page again after a change.
- The browser has LÖVE 11.4 without threads, and Lua 5.1 without LuaJIT. So use no `love.thread`, no `ffi` and no `jit`, and no shader that needs more than WebGL 1, unless the owner says the game will never play in a browser.
- `love game` plays it in LÖVE itself, when that is on this computer. Look with `love --version`, and never say it works there when you did not try it.
- `npm run check` reads all the Lua and finds a `require` of a file that isn't there. It does not say whether the game does the right thing.
- Keep the rules of the game (speeds, scores, what hits what) in files that use nothing of `love`, so they can be tested by themselves. Move things by `dt`, never by a fixed step per frame.
- Put the numbers a person wants to turn, such as speed and gravity, together at the top of the file they belong to, each with its unit.
