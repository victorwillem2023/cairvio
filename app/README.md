# The window, for developers

Only want to use it? Read [Use the window](../docs/WINDOW.md).

## Start it

Run these in this folder:

| Command | What it does |
| --- | --- |
| `npm install` | Fetches what it needs |
| `npm run demo` | Starts practice mode, with a made-up agent |
| `npm start` | Starts the real one |
| `npm test` | Tests the engine with the made-up agent |
| `npm run typecheck` | Checks the types |
| `npm run exe` | Makes `dist/Cairvio-Setup.exe` for Windows |

**Change it while it is open:** choose "Change Cairvio" at the bottom of the menu. You get a live copy beside the talk, with made-up projects.

## Where things are

| Folder | What it does |
| --- | --- |
| `src/engine` | Runs Claude Code and Codex, and turns what they do into a timeline and questions |
| `src/main` | The program: the window, projects, sessions and signing in |
| `src/preload` | The only door between the window and the program |
| `src/renderer` | What you see |
| `src/shared` | What the window and the program both use |

## Rules to keep

- **Only the person can say yes.** Nothing the program, a page or an agent sends may count as their words.
- **Never guess.** A check is green when it ran and passed, not when the agent says so.
- **Read changes from git**, not from what an agent tells about them.
- **Nothing an agent draws may run code.** Scenes, sprites and videos are plain data, and scripts in a drawing are blocked.
- **Open a port only when the person presses for it**, and close it again.
- **Keep the person's work in their project.** Cairvio's own folder holds only lists, drawings and taste.

[The notes](NOTES.md) explain each part and why it works that way. Search them for the file you are changing.
