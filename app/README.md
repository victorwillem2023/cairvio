# The Cairvio window

One window around the agent you already use. You pick a card, Claude Code does the work, and you see it as a timeline
with one question at a time. The `cairvio` commands stay underneath: the agent runs them, you don't have to.

## Start it

- **Windows:** double-click `Cairvio.cmd` in this folder. The first time it fetches what it needs, which takes a few minutes.
- **Anywhere else:** `npm install`, then `npm start`.
- **Only look around:** `npm run demo` plays made-up cards with a made-up agent. Nothing real is touched.

It uses the Claude sign-in you already have on this computer. Cards come from GitHub through `gh`.

## How it is built

| Folder | What it does |
|---|---|
| `src/engine` | Runs Claude Code through its official SDK, and turns what it does into a timeline, stages and questions. No window code. |
| `src/main` | The program itself: the window, the list of projects and sessions, signing in. |
| `src/preload` | The only door between the window and the program. |
| `src/renderer` | What you see. |

- **Your yes stays yours.** Only words you type and buttons you press reach the agent as yours, and that is what Cairvio's
  stop points look for. A message the program sends by itself, to go on after a break, is never marked as yours. The program
  opens no port, so there is no door for an agent to press a button through.
- **A stage is never guessed.** "Checks" turns green when the check command ran and passed, not when the agent says so.
- **What changed comes from git.** The card reads the session's own folder, not what the agent says about it, and marks each
  file the approved plan didn't name. Names come from the project's `names.json`.
- **Nothing lives only here.** The program keeps a list of projects and sessions. The work is in your repo, on GitHub and in
  Claude Code's own history.

`npm test` runs the engine against the made-up agent. `npm run typecheck` checks the types.
