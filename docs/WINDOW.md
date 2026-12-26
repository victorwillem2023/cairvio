<h1><img src="assets/head-window.webp" alt="Use the window"></h1>

[Start](../README.md) · [Apps](APPS.md) · [Games](GAMES.md) · [Content](CONTENT.md) · **The window** · [Commands and skills](FEATURES.md) · [Extras](EXTRAS.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

## Open it

| You want to | Do this in the `app` folder |
| --- | --- |
| Look around, with nothing real | `npm install`, then `npm run demo` |
| Use it on Windows | [Install the command](CAIRVIO-GUIDE.md#install-the-command) once, then double-click `Cairvio.cmd` |
| Use it on Mac or Linux | [Install the command](CAIRVIO-GUIDE.md#install-the-command) once, then `npm install` and `npm start` |

The first start takes a few minutes. Cairvio uses the sign-in that Claude Code or Codex already has.

### Install it on Windows

1. Download `Cairvio-Setup-6.12.0.exe` from [GitHub Releases](https://github.com/victorwillem2023/cairvio/releases).
2. Double-click it. Windows may warn you, because the file has no paid signature.

To build the installer from source instead, run `npm install` and `npm run exe` in the `app` folder, then double-click `dist/Cairvio-Setup.exe`.

This also installs the `cairvio` command. It asks before it fetches Git or Node.js.

### Install it on a Mac

You need macOS 13.5 or newer. Download `Cairvio-mac-arm64.dmg` (Apple chip) or `Cairvio-mac-x64.dmg` (Intel) from [GitHub Releases](https://github.com/victorwillem2023/cairvio/releases). To build it yourself on a Mac instead, run `npm install` and `npm run dmg` in the `app` folder.

1. Open the file and drag Cairvio to Applications.
2. Open Cairvio. The Mac stops it, because the file has no paid signature. Close that message.
3. Go to System Settings, Privacy & Security, and choose **Open Anyway** at the bottom.

This also gives your terminals the `cairvio` command, with three marked lines in their start file (such as `.zshenv`). It asks before it gets Git or Node.js. For a newer Cairvio, drag the new one over the old one.

## Make something

| You want to make | Go to |
| --- | --- |
| A website, tool or program | [Apps and software](APPS.md) |
| A game | [Games](GAMES.md) |
| A picture, video or music | [Content](CONTENT.md) |

## Find your way

![The board of a project, with the card to start with on top.](assets/app-board.webp)

| Page | What you find there |
| --- | --- |
| What's next | Your cards, and your ideas |
| How it works | The ideas in your app, drawn |
| Architecture | The parts of your code, what uses what, and what you decided about your app |
| Docs | Your project's pages, and which are out of date |
| Collection | Everything you made, and parts to use again |
| How it goes | How the project is doing, and what Cairvio learned from you |
| What it may do | What your app can reach, and its limits |
| Scripts | Scripts you saved to use again |

Ctrl K searches all of it.

## Good to know

- **Agents:** Settings, Agents sets who plans, builds and reviews.
- **Asking:** the agent works on by itself, and risky steps wait for you or are refused. Settings can make it ask before each step.
- **Closing:** a closed session keeps its work, under "Closed". Finished ones close by themselves after ten minutes, but never with uncommitted work. Point at one to see its last pictures, its plan and what you said last.
- **Throwing away:** you can bring a project back for thirty days.
- **Backup:** Settings, Backup saves what git doesn't keep. It can hold keys, so keep it to yourself.

Something not working? See [install and fix](CAIRVIO-GUIDE.md#when-something-goes-wrong).
