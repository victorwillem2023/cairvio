<h1><img src="assets/head-window.webp" alt="Use the window"></h1>

[Start](../README.md) · [Commands and skills](FEATURES.md) · [Extras](EXTRAS.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

## Open it

| You want to | Do this in the `app` folder |
| --- | --- |
| Look around, with nothing real | `npm install`, then `npm run demo` |
| Use it on Windows | [Install the command](CAIRVIO-GUIDE.md#install-the-command) once, then double-click `Cairvio.cmd` |
| Use it on Mac or Linux | [Install the command](CAIRVIO-GUIDE.md#install-the-command) once, then `npm install` and `npm start` |

The first start takes a few minutes. Cairvio uses the sign-in that Claude Code or Codex already has.

### Install it on Windows

1. Run `npm install` and `npm run exe` in the `app` folder.
2. Double-click `dist/Cairvio-Setup.exe`. Windows may warn you, because the file has no paid signature.

This also installs the `cairvio` command. It asks before it fetches Git or Node.js.

## Your first card

![A card goes from the board to a plan, a build, checks, proof and a yes.](assets/app-card.webp)

1. **Open a project**, or choose "Start a new one". Cairvio shows what it will add before it adds anything.
2. **Pick a card** on "What's next". No card yet? Type what you want in the box at the bottom.
3. **Read the plan.** Change a point, or press "Yes, go ahead".
4. **Let it build.** It works in a separate folder. It asks you when it needs a yes.
5. **Try it.** Your app opens beside the talk.
6. **Look at the proof.** Each promise in the plan shows what backs it up.
7. **Say yes.** "Done, commit it" keeps the work on your computer. "Push it" sends it to GitHub.

## Change something you see

![Pointing at a part of the running app and saying what should change.](assets/app-point.webp)

| Button | What it does |
| --- | --- |
| Point | Click a part of your app and say what should change. |
| Draw | Circle something, or write on top of your app. |
| Browser, Phone | Show your app in that size. |
| On your phone | Opens your app on your own phone, on the same Wi-Fi. |
| Plus | Adds a picture or a file. |
| Stop | Stops the agent until you say something. |

> [!WARNING]
> **On your phone:** others on the same Wi-Fi could read along. Use it at home, and press Stop when you are done.

## Draw it first in the Studio

![Three versions of a screen, one of them picked and changed.](assets/app-studio.webp)

1. Describe what you want: a screen, post, banner, 3D scene, pixel character, video or music.
2. Click the version you like best.
3. Click a part to change it yourself, or write what should be different.
4. Use it. Until then, nothing goes into your project.

| You made | Press |
| --- | --- |
| A screen or 3D scene | "Build this" |
| A pixel character | "Put it in my game" |
| A video or music | "Use this one" |
| A post or banner | "Save as picture" |

## Find your way

| Page | What you find there |
| --- | --- |
| What's next | Your cards, and your ideas |
| How it works | The ideas in your app, drawn |
| Architecture | The parts of your code, and what uses what |
| Docs | Your project's pages, and which are out of date |
| Collection | Everything you made, and parts to use again |
| How it goes | How the project is doing, and what Cairvio learned from you |
| What it may do | What your app can reach, and its limits |
| Scripts | Scripts you saved to use again |

Ctrl K searches all of it.

## Good to know

- **Agents:** Settings, Agents sets who plans, builds and reviews.
- **Asking:** the agent works on by itself, and risky steps wait for you or are refused. Settings can make it ask before each step.
- **Games:** you can rewind a game to where it went wrong, tune it with sliders, or let an AI play it. This works for browser games and Godot.
- **Closing:** a closed session keeps its work, under "Closed". Finished ones close by themselves after ten minutes, but never with uncommitted work.
- **Throwing away:** you can bring a project back for thirty days.
- **Backup:** Settings, Backup saves what git doesn't keep. It can hold keys, so keep it to yourself.

Something not working? See [install and fix](CAIRVIO-GUIDE.md#when-something-goes-wrong).
