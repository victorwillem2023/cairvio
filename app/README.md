# The Cairvio window

One window around the agent you already use. You pick a card, Claude Code does the work, and you see it as a timeline
with one question at a time. The `cairvio` commands stay underneath: the agent runs them, you don't have to.

## Start it

- **Windows:** double-click `Cairvio.cmd` in this folder. The first time it fetches what it needs, which takes a few minutes.
- **Anywhere else:** `npm install`, then `npm start`.
- **Only look around:** `npm run demo` plays made-up cards with a made-up agent. Nothing real is touched.

It uses the Claude sign-in you already have on this computer. With Codex installed too, you choose under the board which of the two
new work goes to. Cards come from GitHub through `gh`.

## How it is built

| Folder | What it does |
|---|---|
| `src/engine` | Runs Claude Code through its official SDK and Codex through its app server, and turns what it does into a timeline, stages and questions. No window code. |
| `src/main` | The program itself: the window, the list of projects and sessions, signing in. |
| `src/preload` | The only door between the window and the program. |
| `src/renderer` | What you see. |

- **Your yes stays yours.** Only words you type and buttons you press reach the agent as yours, and that is what Cairvio's
  stop points look for. A message the program sends by itself, to go on after a break, is never marked as yours. The program
  opens no port, so there is no door for an agent to press a button through. (Only the practice app has one, for its page.)
- **Codex speaks the same language here.** `src/engine/codex.ts` talks to Codex's own app server and turns what it does into the messages
  Claude Code sends, so nothing else knows the difference. Codex runs a project's stop points only after you approved them in Codex
  (`/hooks`). Until then the window starts nothing with it. In this window it may only read by itself, and asks you before it changes a file.
- **A stage is never guessed.** "Checks" turns green when the check command ran and passed, not when the agent says so.
- **What changed comes from git.** The card reads the session's own folder, not what the agent says about it, and marks each
  file the approved plan didn't name. Names come from the project's `names.json`.
- **Your app opens beside the timeline.** Each time the agent hands over something to try, the link in its "Open:" line opens in
  the window. It is a page of its own that can't reach the program, and only addresses on this computer open in it.
- **Pointing sends files, not words.** What you click in your app reaches the agent as a picture and a small file it reads. A page
  could hold the word "done", and only your own words may count as yours.
- **The code is read back.** After planned work is handed over, a fresh agent that can only read files says what the change does,
  without knowing what you asked. Only then it is laid beside your words and the plan. A difference becomes a question that comes
  before "done". It reads each version of the code once, on your own plan.
- **Healthy code is asked about where you decide anyway.** Before you say yes to a plan, you hear when it lands in a spot that
  Cairvio warns about. After the work, the timeline shows whether the change made the code simpler or more tangled, measured from
  git with Cairvio's own rules on both sides of the change. "What's next" recommends one design review at a time, only on numbers
  from `cairvio health`, `arch` and `drift`. What you set aside stays quiet until it is clearly worse; only a change
  to the map of your app that waits for your answer comes back after a day. That change stays yours: the window only opens a terminal for it.
- **The architecture page is measured, not drawn.** `wholeOf` in `src/engine/shape.ts` reads the parts and what uses what from git on
  main, and lays them beside a month ago. Blue is new since then.
- **Linked repos are found, not set up.** `src/engine/linked.ts` reads a project's packages and the table in its README for repos of the
  same owner, and looks for their folders beside it. "Is out" means a newer version tag in that folder, not yet used by the project.
- **The collection keeps a copy.** Once a session got long, the agent's own saved session no longer gives back its oldest pictures. So
  each picture and plan is kept beside the program's list as well.
- **The studio draws before anything is built.** `src/engine/draw.ts` starts a fresh Claude that can read the project's style and put
  drawings on the easel, and has no way to change a file or run anything. After each drawing it gets a picture of it back, so it sees
  its own mistakes. Drawings stay in the program's own folder until you press "Build this". They are shown as still pages: no script of
  theirs runs and nothing in them can reach the web. The one script in there is ours (`src/main/touch.ts`), for clicking and changing parts.
- **A new project starts with questions.** "Start a new project" is in the menu with your projects. Until you say yes to how it fits
  together, nothing is made. Then `src/engine/starting.ts` has your own `cairvio` make the folder, writes what you answered in its docs,
  commits that on this computer only, and lets the studio draw the first screen in three looks. The look you pick and the first cards are
  committed too. It starts in the prototype phase.
- **Docs say when the code moved on.** That comes from git: which files a page names, and which of them changed after the page did.
  Decisions and plans are records, so they are never marked. "Compare with the code" reads one page against the code.
- **Cairvio picks what comes first.** The window asks this repo's own `cairvio board --next` and `--room` and only shows the
  answer, so the window and the agents never disagree. The cards themselves come from `gh`, and stand there while it thinks.
- **Settings are Cairvio's own.** The gate page reads and writes the project's `.cairvio/levels.json` and holds it against Cairvio's own list of
  checks and phases, so the window can't know a check the gate doesn't. The file keeps only what you chose yourself, also when you go to another phase. Saving commits that
  one file on main, because sessions start from there, and undoes itself when git refuses. "Your project" runs commands that only read, and
  draws the answer. What it doesn't recognise stays in Cairvio's own words.
- **Nothing lives only here.** The program keeps a list of projects and sessions. The work is in your repo, on GitHub and in
  Claude Code's own history.

`npm test` runs the engine against the made-up agent. `npm run typecheck` checks the types.
