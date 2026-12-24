<h1><img src="../docs/assets/head-developers.webp" alt="The window, for developers"></h1>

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

> [!TIP]
> **Change it while it is open:** choose "Change Cairvio" at the bottom of the menu. You get a live copy beside the talk, with made-up projects.

## Where things are

![The window talks through one door to the program, which runs the engine.](../docs/assets/how-it-is-built.webp)

| Folder | What it does |
| --- | --- |
| `src/engine` | Runs Claude Code and Codex, and turns what they do into a timeline and questions |
| `src/main` | The program: the window, projects, sessions and signing in |
| `src/preload` | The only door between the window and the program |
| `src/renderer` | What you see |
| `src/shared` | What the window and the program both use |

## Rules to keep

<table>
<tr>
<td width="33%" valign="top"><img src="../docs/assets/icons/person.svg" width="36" alt=""><br><b>Only the person can say yes</b><br>Nothing the program, a page or an agent sends may count as their words.</td>
<td width="33%" valign="top"><img src="../docs/assets/icons/ok.svg" width="36" alt=""><br><b>Never guess</b><br>A check is green when it ran and passed, not when the agent says so.</td>
<td width="33%" valign="top"><img src="../docs/assets/icons/fork.svg" width="36" alt=""><br><b>Read changes from git</b><br>Not from what an agent tells about them.</td>
</tr>
<tr>
<td width="33%" valign="top"><img src="../docs/assets/icons/pen.svg" width="36" alt=""><br><b>Drawings run no code</b><br>Scenes, sprites and videos are plain data. Scripts in a drawing are blocked.</td>
<td width="33%" valign="top"><img src="../docs/assets/icons/phone.svg" width="36" alt=""><br><b>Open a port only on a press</b><br>And close it again.</td>
<td width="33%" valign="top"><img src="../docs/assets/icons/folder.svg" width="36" alt=""><br><b>Work stays in the project</b><br>Cairvio's own folder holds only lists, drawings and taste.</td>
</tr>
</table>

[The notes](NOTES.md) explain each part and why it works that way. Search them for the file you are changing.
