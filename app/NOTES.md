# Notes on how the window is built

These notes are to search, not to read from start to end. Each one says how a part works and why. Start with [the short page](README.md).

**The installer** holds the window, Claude Code and this repo's Cairvio, and puts the `cairvio` command on the computer. Git and Node.js it fetches when they are missing, after a yes. New projects then keep their stop points on the computer, not in the project. Uninstalling takes all of that off again.

## Change it while it is open

- **Your app:** "Open your app" on the project or on What's next opens it with a talk beside it. What the agent saves shows a moment later, and it sees the same screen you do. An app that doesn't refresh itself is loaded again, and a plain `node` server is started again. Any project with a `dev`
  script can; another way to start goes under `"cairvio": { "live": "…" }` in its `package.json`.
- `node beside/run.mjs` starts such a copy by hand, as a page.

## The look

The logo and the altitude lines in `src/renderer/brand` come from Cairvio's banner. The lines hold on to the window, so they run on under the
sidebar and stay still while you scroll. `build/icon.ico` is the same logo, with a simpler one for the small sizes.

## How it is built

### Your yes and the agent

- **Your yes stays yours.** Only words you type and buttons you press reach the agent as yours, and that is what Cairvio's
  stop points look for. A message the program sends by itself, to go on after a break, is never marked as yours. The program
  opens no port by itself, so there is no door for an agent to press a button through. (The practice app has one, for its page, "On your phone" opens one while you use it, and so does scanning with your phone.)
- **It works by itself.** Claude Code runs in its auto mode, and Codex with its own reviewer: they go on without asking, and what looks dangerous
  is held for you: it asks, or it refuses the step and the timeline says so. What you ask for in so many words it may do at once. Cairvio's stop points stay as they are, so a plan, a commit and a push still need your yes. Settings
  switches it to asking before each step (Codex follows from its next turn), and has the model of each agent.
- **A stage is never guessed.** "Checks" turns green when the check command ran and passed, not when the agent says so.
- **What changed comes from git.** The card reads the session's own folder, not what the agent says about it, and marks each
  file the approved plan didn't name. Names come from the project's `names.json`.
- **It stops when it keeps failing.** The same check or command failing the same way three times in a row stops the agent, and you choose: find the
  cause first, let the other agent look, or let it try again. The other agent can also go on when a plan is used up or a sign-in ran out. It
  works in the same session, and reads where the work stands from a file. Each agent keeps its own part of the conversation.
- **Codex speaks the same language here.** `src/engine/codex.ts` talks to Codex's own app server and turns what it does into the messages
  Claude Code sends, so nothing else knows the difference. Codex runs a project's stop points only after you approved them in Codex
  (`/hooks`). Until then the window starts nothing with it. By itself it changes files in the project only, and its own reviewer looks at the rest.
- **Settings are Cairvio's own.** Its pages General, Steps and Checks read and write the project's `.cairvio/levels.json` and hold it against Cairvio's own list of
  checks and phases, so the window can't know a check the gate doesn't. The file keeps only what you chose yourself, also when you go to another phase. Saving commits that
  one file on main, because sessions start from there, and undoes itself when git refuses. "How it goes" runs commands that only read, and
  draws the answer. What it doesn't recognise is shown whole, with everyday names in place of the commands.
- **The message box holds only your words**, with the plus, Point and the send button. How freely the agent works, which model it uses and what your words become stand on a line under it (`under` in `Composer.tsx`), so a long text keeps the whole width.
- **What the agent can do has one list.** `src/shared/skills.ts` names each skill in everyday words, and says where it is offered: on a card, beside the box
  under the board and in Search. A press starts a session with it. `src/shared/plain.ts` holds the everyday name of every command, and the window
  shows that name instead of the command: what a button sends to the agent stays the same, and what you typed stays as you typed it. Switching an extra on or off goes the same way, so you see the change before it is committed.
- **Started from the code, it leaves nothing behind.** `npm start` sets a production mode of its own. `src/main/index.ts` takes that away first,
  or the tests of your project would fail in it.

### From plan to handed over

- **New work starts with three lines.** What it is for, what good looks like, and what it must not become. The agent fills them in and goes straight on (`src/engine/brief.ts`). Press a line to correct it; small changes get none, and neither does work another agent takes over halfway.
- **A project has the same three lines.** They stand once, under "In short" in `docs/PRODUCT.md`, and on the About tab of the project page (`src/engine/compass.ts`). Saving commits only that page, and only when nobody else has changes in it. Every agent hears them when it starts. When a new idea clearly goes against a line, it says so once on a card with something that would fit; "Build it as I said" always works.
- **The project page walks from idea to finished.** `src/engine/path.ts` reads how far a project is, and only what was really found or what the person said themselves counts, never a guess. There is at most one suggestion, with its reason, and it stands on the page and in Good to know. "Not now" keeps all of them away until something changes, and that one until something about it changes or five pieces of work later. What the person said stays in Cairvio (`path.json`), not in the project. The big picture is what they chose, or else the app as Cairvio saw it, or a drawing. What an agent looked at for a test stays in the Collection, since that can be an error screen; any of those can be put on top from there. A file that somebody else can open (`toSend`) stands beside it, and the suggestion to let somebody try it makes that file first.
- **Each part of a project goes its own round** (`src/engine/rounds.ts`). A part is one page, `world/<key>.md` or the page a character has, with its step on top and why it was opened again under "Rounds". There is no fixed order: a part can go back at any time, and a page can name a step or a kind of its own.
- **The project page is a map of those parts** (`PartMap.tsx`). A part can lie in another one, so the map has layers. The person drags, connects and groups; a change goes to the page of the part at once (`src/engine/partpages.ts`), one press takes it back, and it is refused when the page changed elsewhere meanwhile. The pages are committed together when the person leaves, and only those. Where a card lies, which views and blocks are on and what got "Not now" stays in Cairvio (`map.json`), not in the project.
- **The map is shared with the agents.** (`src/shared/mapink.ts`, `src/renderer/MapInk.tsx`) The person draws on the map or leaves a note, and a script says what it means: round parts, from one to another, on one, or an empty spot.
- **The team stands in the project.** (`src/shared/roles.ts`, `src/shared/team.ts`, `src/engine/team.ts`, `src/renderer/TeamView.tsx`) `.cairvio/team.json` holds the agents that can be called, and it is only written once the person changes something. A role they made up has a name and one sentence, and that sentence is what the agent is told. Who looks after a part answers there first, or else the maker, which is why the maker can't be taken out. Who left stays in the file as `gone`, so old answers keep their name. The suggestion counts what is in the project; no agent is asked.
- **The bar and the map show who works along.** (`src/shared/agent-now.ts`, `src/renderer/WhoIsHere.tsx`, `src/renderer/WhoPanel.tsx`) What an agent does comes from what is really underway on the marks, the same for the Team page and the map: it answers, comes next, asks something or suggests a part. The talks that run are there too. In the bar it is a row of faces with the whole list above it, and on the map a list at the right that folds. Pressing somebody opens what it says, or calls it when nothing waits.
  An agent answers on that same spot, only after a press: the maker first, and the dreamer, the user or the doubter when asked. A drawing goes along as a picture that the window makes itself. A suggested part is nothing in the project until "Keep it".
  Somebody is called by role, with a press or by name ("Salesperson, help me with a pitch"): `src/shared/roles.ts` holds the names, one list for every place where somebody can be called. Without a part picked the answer is about the whole map.
  The marks are Cairvio's own (`map-ink.json`). "I'll do this myself" stands on the page of the part (`maker: the person`), because that is where every agent looks.
- **One button to talk, for all of Cairvio** ("Talk" in the bar at the bottom, or Ctrl+Space, which stands on every page). A speech model on the computer itself (`src/main/hearing.ts`) hears one sentence at a time.
  Claude reads it, on the person's own plan (`src/engine/warm.ts` keeps one started, `src/shared/meaning.ts` holds the rules and the screen). It only picks from the one list in `src/shared/actions.ts`; a new order goes there, never as another sentence pattern. Scripts check what was picked, do it, ask before removing, sending or spending, and one Undo takes a whole sentence back.
  Stop, undo, yes, no and send work without it (`exact.ts`). In practice, or when Claude can't be reached, a script reads short orders instead (`spoken.ts`, `talking.ts`), and the bar says so. What Cairvio says back stands above the bar and never over the map; `map-sight.ts` keeps new drawings in the free part.
  Speed comes from not waiting: words are read at the first quarter second of silence (`hearing.ts`), an order that is plain in every word is done then without Claude (`sure.ts`), and Claude begins on the rest meanwhile (`useAhead.ts`). How long each order took is kept without its words in `talk-times.csv`.
  A sentence can go on over other pages: Claude gives back the words that are about a page it can't see yet (`later`), and they are read again there. Every field, slider and list in sight can be set too (`fields.ts`, `on-screen.ts`), so a new page needs nothing for it.
  What no order does is offered to the maker as a talk of its own (`try`), after a yes. What is missing in Cairvio itself is kept with one press in `wishes-for-cairvio.txt`, on this computer.
  What wasn't done is always said. A question stays open until it is answered, and what comes next is read as the answer first. Deleting, sending and making a card are asked first.
  A page lays what it can do in `useHands`, and does it the way a press goes. The tips come from the same list of orders (`spoken-tips.ts`): an order without a tip doesn't compile, and a test says every tip out loud.
- **Whoever can do something says so itself** (`src/shared/offers.ts`). A page, a plugin or a connected program puts its offers in one
  register and takes them out when it closes. An offer has the shape of an MCP tool: a name, one sentence, and its fields as a JSON
  Schema, so a program needs no code in Cairvio. The register keeps a fixed order, leaves out what it can't check and says why, checks
  every field against the schema and the screen, and decides itself what is asked first (`careOf`): removing, sending, spending and
  publishing always, and a tool of a program unless a plugin the person said yes to says it only reads or destroys nothing.
  The tools of the plugins that are on in a project are asked over MCP (`src/engine/offers-programs.ts`, `src/main/offers.ts`), by the
  same guarded command an agent gets, and only once somebody talks (`linkPrograms` in `src/renderer/offers.ts`). A page uses
  `useOffers`. Starting a project in any engine is an offer too (`offers-start.ts`). Not wired into the talk yet: the orders in
  `actions.ts` still stand there.
- **The prompt you prepare is parked above the bar**, so talking about the board never touches it. The label in the bar says where the words go (`callin.ts`): press into a message box, or say "write a prompt", and they go there until you press the board or say "back to the board".
  A page hands its own things to the bar with `Into` (`slots.tsx`): on the map that is Draw and the faces.
- **Settings, sessions and projects by voice** (`spoken-set.ts`, `useSettings.ts`, `goes-to.ts`): a setting is read again before Cairvio says it changed, and what makes it less careful can't be done by voice alone.
- **Any button by its name** (`on-screen.ts`, `pressing.ts`, `spoken-press.ts`): the list is what stands in the window, so there is no second list to keep. `careOf` asks first unless a button only shows something. Put `data-by-hand` around what guards the work or gives something free, and `data-then` around a switch that counts only after another step. `tests/pressing.test.ts` fails when a button has no name.
- **A drawing you ask for comes in stroke by stroke** (`spoken-draw.ts`, `shared/strokes.ts`, `sketch.ts`). Claude writes a few points, each part under its own name and with its colour, and a script draws a smooth line through them. The pencil never makes anybody wait: the next order finishes it. The pace is a setting. `shared/colours.ts` keeps the colours light enough for the dark map.
- **One pencil draws everything** (`src/renderer/Pencil.tsx`). `Pencil` stands at the end of the line a hand draws, on the map and on the ideas board; `DrawnLine` is a line that draws itself, for what an agent marks, or whatever else comes in without a hand. Its size is that of the screen, and who wants no movement sees the line at once.
- **It starts almost empty.** Views and blocks are there, but not shown until the person adds them or the project gives a reason (`offerOf` and `LIMITS` in `src/shared/partmap.ts`). An offer takes one place in the bar at most and comes once. Off only hides: what was written stays. Parts that Claude proposes look like proposals and count for nothing until they are kept.
- **A part is tied to its real code by a script** (`src/engine/partcode.ts`, on the map of the code). Its files are those with its name, or the ones its page names behind `code:`. Which parts use each other comes from the imports each time, and is never written on a page. When somebody looks at a part, its page keeps a print of what the code held (`seen:`); once the files hold something else, the part asks to be looked at again. When nobody can tell, Cairvio says nothing.
- **The next version is only a choice** (`docs/NEXT_VERSION.md`): a name, and a few parts with the stage each has to reach. How far it is, what is missing and what could wait is worked out from the parts (`src/shared/nextversion.ts`). On the map the rest steps back.
- **Together shows what happens when two parts meet.** Which ones meet is read from what every part uses, each time (`pairsOf` in `src/shared/together.ts`): two that a third one uses, or one that uses the other. Only the answer is written, under “Together” on the page of ONE of the two (`- tide: bad, 2026-12-25 16:40: At low tide nobody can fish. <!-- what the code of both held -->`). It asks for a look when one of the two was opened again later, and mentions it when only the code changed. An answer about a part that is gone shows as left over. An agent tries a pair only when the person asks, and writes no answer.
- **Journey is a plan, and says so.** When a part comes stands on its own page (`journey: 3-5`), and only how long it all is and how tense it should feel stand in `docs/JOURNEY.md`. Beside it lies what is real, read each time (`src/shared/journey.ts`): which way the doors in the level files go, and when real players got to a place that the game itself names. Each warning is counted, and none is stored. Only “It’s meant so” is kept, until what it was about changes.
- **A plan can still change.** Before you say yes you can see three ways it can look, and after it you can take one point back ("Change something in it"). An
  agent that only reads offers other ways. What you pick travels as a file, and the code is read back against the changed plan.
- **More than one question under "Needed from you" gets an answer each**, a button or a few words, and they go in one message (`askFrom` and `answersTo` in `src/engine/ask.ts`).
- **An agent can make a card for the chat, out of Cairvio's own blocks**: text, points, a picture, a choice (with its advice picked already) and a question to type at (`src/engine/chatcards.ts`). It writes the card as words in a file of its session, so
  every agent can, and the window draws it. A card has one of three endings, and an agent can't make others: "Add to the board", for something new you bring up in the middle of other work, "Send my answer", and "Challenge this" on a choice the agent made. What you send stands between quotes,
  so a card never counts as your yes to a commit or a push. Pictures come only from the folder of that session. The idea is that of A2UI; its own library isn't used, because it brings a second way of drawing and older packages.
- **How the code is divided is chosen by the agent, and shown.** You can't judge that without knowing code, so `/arch design` chooses and writes a card with
  a `shape` (`src/engine/divided.ts` reads it, `src/shared/divided.ts` draws it, `Chosen.tsx` plays it): each wish with what it did to the shape, and what the
  other shapes make harder. "Challenge this" is the one from How it works. The card is never a yes to the proposal. A terminal gets the same as text.
- **What a tool draws in text, the window draws itself.** The kit's tools find the folder of the session in `CAIRVIO_SHOW` and leave their data there
  (`payload/workflow/tools/lib/inwindow.mjs`), `src/engine/figures.ts` reads it and `Figures.tsx` shows it. The agent copies nothing, so it costs no words and is
  never retold wrong. The board goes when you go on, because it moves on too. In a terminal, or with an older kit, it stays text.
- **Something new you ask for gets a talk of its own.** The agent answers in a line and writes a card with `asked`; Cairvio puts it on the board and starts it by itself (`src/engine/followup.ts`, `src/main/followup.ts`). It waits while what it builds on isn't on main, while your plan is tight or while all places are taken. "Keep it here" brings it back. What is new and what stays is said in one place, `OWN_WORK` and `SAME_WORK` in `src/shared/followup.ts`.
- **The same goes for something big in the bar on Godot.** The quick one may answer with a `card`; the bar asks once, and after a press the card waits until the open game is committed and on main, because its copy starts from there (`src/engine/barcards.ts`, `src/main/barcards.ts`). "Switch to it" puts that copy's Godot in the place of the open one, which steps aside, and the bar names the version.
- **The code is read back.** After planned work is handed over, a fresh agent that can only read files says what the change does,
  without knowing what you asked. Only then it is laid beside your words and the plan. A difference becomes a question that comes
  before "done". It reads each version of the code once, on your own plan.
- **The other agent can check the work.** "Let Codex check it" stands under the agent's last words once the work stands still, or "Let Claude check it" when Codex built it. That agent
  gets the change and what you asked, can only read, and lists what is wrong. You tick what goes back; the list travels as a file, because
  another agent wrote it. It never starts by itself, since it uses that agent's plan.
- **A change can show itself.** "See how it works" lets a fresh agent follow the change through the code and give back a few steps: what goes from where to where,
  before and now. `src/engine/story.ts` checks those steps and the window draws them. It never starts by itself, and one change is told once.
- **The agent sees its own work.** When it hands over a change that can be seen, `src/main/seen.ts` opens the app out of sight and takes a picture, or
  six in two seconds when something moves. The agent looks at that before you have to, and repairs what looks wrong: at most three times, then it is yours to judge. The same picture stands on the timeline
  as "How it looks now", beside how it was. `src/engine/seen.ts` reads from git whether anything new can be seen. When nothing can, no picture is sent, so it costs nothing of your plan.
  The same goes when the agent looked by itself. Cairvio starts an app for this only when it runs in a browser and isn't one with a window of its own. It is a copy apart,
  gone after a minute and a half, unless the agent handed that one over. An app that runs already is only in the picture when its program was started from this project's folder (`src/engine/whose.ts`).
- **A choice on a card can hold small working versions**, to hold, slide or press before you pick (`"try"` in `src/engine/chatcards.ts`, `src/main/pieces.ts`). They run the real parts and styles of your project, packed the same way as a window on a part, and the card says so when nothing of your app is in one.
  Each runs in a closed frame (`src/engine/piece-page.ts`): no web, no files, nothing of Cairvio, and nothing comes back out of it. You pick with Cairvio's own buttons under it.

### Your app beside the talk

- **Your app opens beside the timeline.** Each time the agent hands over something to try, the link in its "Open:" line opens in
  the window. It is a page of its own that can't reach the program, and only addresses on this computer open in it.
  Drag the line between the two to make either one wider; a double click puts it back.
- **Show what isn't right in your app.** "Point" lets you click it, and "Draw" lets you circle it or write on top of your live app (`src/main/pick.ts`, `src/main/sketch.ts`). A picture of it and what lies there go along with your words.
  Hold the space bar, or press "Turn", to move the app between two drawings: each view goes along with its own lines, and the app keeps its size and its place meanwhile.
  "Open in the Studio", in the bar while you draw, takes a copy of the screen there to change it yourself.
- **A talk beside your app has its own folder.** `src/engine/workshop.ts` makes it (Cairvio does, where it is on) and runs the app there, so your own folder stays as it is. The talk
  lives in this window and the app in a program of its own, so a change that breaks the app never touches the talk. The agent looks with a tool of its own, see “Your agent can use your app”.
- **Pointing sends files, not words.** What you click in your app reaches the agent as a picture and a small file it reads. A page
  could hold the word "done", and only your own words may count as yours.
- **An app can hand something over.** An app that is open here finds `window.cairvioBeside.tell({ text, picture, where, state })`, for a menu of its own. It becomes a draft in your message box. Only you send it.
- **Whether Claude knows you is one thing for the whole window** (`src/engine/account.ts`). The agent's own program says it, also for a key or
  another cloud. A new project says it before the first question. Every question to Claude outside a session goes through `account.watch`, so a
  refusal always ends with the words of `SIGN_IN`. Show an error with `Trouble` (`src/renderer/SignIn.tsx`): it puts the button there, and
  `onAgain` goes on after signing in. A page without that gets one line over it. `CAIRVIO_SIGNED_OUT=1` starts practice as on a new computer.
- **Cairvio can be looked at as a page, for who builds it.** `node beside/run.mjs` serves the window with Vite and runs the program behind it out of sight, always in practice. Its door (`src/main/door.ts`) is a line to
  the program that started it, not a port, and the exe has no such door.
- **Feel it in three ways.** In the menu beside the box: one idea becomes three small versions on a card (`src/engine/three-ways.ts`), and the one you take gets built. A game made in an engine gets sketches of the feeling, not three versions of the real game.
  Every card with working versions opens on a stage (`src/renderer/PlayStage.tsx`): one fills the window, 1, 2 and 3 switch while you play, and you press what you like. The way stands behind the # of the page, so nothing has to be sent in or out of a version, and one file with all ways in it goes on in the same moment.
- **Try a look on your app.** "Try a look" lays a whole style over the app that is open, such as pixel art or a foggy evening, blends two of them, or makes one of your own words with Claude (`src/main/style.ts`,
  `src/engine/style-*.ts`). It works on the colours in your app's style, and on its corners, shadows and letters; pictures, maps and games stay as they are. Nothing in your app changes: closing it takes the style off.
  It says which text on the screen gets hard to read. "Make this my look" has your agent build it, with a picture of before and after. The letters it tries are free (OFL).
- **Your app can become a page on claude.ai.** "Share" beside your app has the agent make one page of it (`src/engine/share.ts`), in the folder of its session and not in your project.
  You look at it in a window that is cut off from the web, as it would be there. Only your yes to the very page you looked at opens a Claude window (`claude`, in a terminal) that puts it online as a private
  artifact: Claude Code doesn't do that in the way Cairvio starts its agents. The page and its address stay in `shared` in Cairvio's own folder. A page with a key in it, a folder of your computer, or a picture, script or style that lies beside it is stopped. What it loads in another way is only mentioned when Cairvio sees it, so your own look counts.

### Your phone

- **Your app can go to your phone.** "On your phone" shows a code to scan, on the same Wi-Fi. Only then `src/engine/phone.ts` opens a port on your network. It leads to the app you have open and to nothing else, and
  only a phone that scanned the code gets in, but it is plain http: who listens in on your Wi-Fi can read along and get in too. It shuts when you press Stop, open the debug panel, go to another session or app, or close the window, and soon after the app itself stays away. An Expo app
  opens in Expo Go instead, from its own dev server: while that is on, others on your Wi-Fi can open it too. A live copy of Cairvio never opens a port for a phone.
- **Your phone can hand in papers.** The phone button beside the words takes scans, photos, PDFs, drawings and 3D scans (`src/engine/scan.ts`,
  `scandesk.ts`, `scanpage.ts`). The page on the phone finds the paper and lays it flat before it is sent. A scan waits beside your words until
  you send those, reaches the agent as a file with a name of ours, and one you leave out is thrown away. The desk only takes in files. The way
  to it (`scanway.ts`) is a port like the one of "On your phone", with a code that works once, and plain http too. It opens when you press the button, leads to the desk only,
  and shuts when Cairvio closes, with the code when no phone came in, soon after the last page on a phone closes, or when the phones were silent for ten minutes.
- **Your phone can be the microphone.** The arrow beside "Talk" shows a code. The page behind it (`src/engine/talkpage.ts`, `talkdesk.ts`, `src/main/phone-talk.ts`) has one button: hold it, or tap once and it goes on listening, sentence by sentence.
  While a phone is in, "Talk" on the computer starts and stops the phone; when it leaves, the computer's own microphone is used again. The sound goes over your own network to the speech model on the computer.
  A phone only gives a page its microphone over https, so this port has a certificate that Cairvio makes itself (`own-cert.ts`), and the phone warns about it once. The model loads when the code opens and stays while a phone is in.
  Letting go says that a sentence is over, so Cairvio doesn't wait for a silence. The code works once, and it shuts like the one for papers.
- **Every page of Cairvio on a phone has one look** (`src/engine/phone-look.ts`): the letters, the lines and the logo are in the page itself, so nothing is fetched from elsewhere.
- **The firewall opens for your phone, and closes again.** Windows keeps phones out until a rule lets them in. When a code for your phone shows and there is no such rule, Windows asks for your permission, once for as long as a code or phone page is open.
  Then `src/engine/letin.ts` makes a rule for Cairvio only, on private networks only, for devices on your own network. A small helper takes it away when the last phone page shuts, and also when Cairvio stops or crashes.
  Shutting Windows down or a power cut while it is open can leave that rule behind, until the next time you say yes. It never touches a rule you made yourself.
  With "Don't ask again" the rule stays, for the same program and network, and Windows asks no more. Cairvio still only listens while a code or phone page is open. "Ask me each time" takes that rule away.
  It stands under the code for your phone. Removing Cairvio leaves the rule behind: press that first, or delete "Cairvio: your phone, always" in the firewall of Windows. For Expo Go, which runs in Node.js, Cairvio only says what is wrong.
- **An Expo app can become a real app for Android.** "Make an app for Android" in that same column makes one file (an APK), and a code to scan brings it to the phone. `src/engine/apk.ts` builds it in a copy
  in `.cvapk` in your home folder, with a short path because Windows needs that, so your project's folder never changes. The copy holds your `.env` too, and stays for the next time: throw `.cvapk` away and only time is lost.
  With a long name, or one with spaces, that folder is `C:\cvapk`, closed to the other accounts of the computer. Cairvio touches nothing in a folder that it didn't make itself.
  The Android tools stand in `cairvio-android` in your home folder, or where you say. Cairvio says what is missing there, and doesn't fetch it.
- **Each app has a key of its own.** `src/engine/apk-key.ts` makes it once and never writes over it: with another key, Android refuses the new version until the old one is gone, with its data. The build never
  sees the key, since the file is signed afterwards. Key and password stand together, readable, in the program's own folder and in your backup, because a lock of this computer would make the backup worthless. So keep that backup to yourself.
  Of a project with more than one Expo app, the button only makes the first one that "On your phone" finds too.
  A lost key stays in every next backup. When a project was moved, another app stands in its folder, or a backup brings a second key, Cairvio asks which one is right and keeps the other.
- **The file leaves through a door of its own.** `src/engine/apk-door.ts` gives that one file, on your own network, to who scanned the code. It closes after a quarter of an hour, but not halfway through a download. One door is open at a time.

### The Studio

- **The studio draws before anything is built.** `src/engine/draw.ts` starts a fresh Claude that can read the project's style and put
  drawings on the easel, and has no way to change a file or run anything. After each drawing it gets a picture of it back, so it sees
  its own mistakes. Drawings stay in the program's own folder until you press "Build this". They are shown as still pages: no script of
  theirs runs and nothing in them can reach the web. The one script in there is ours (`src/main/touch.ts`), for clicking and changing parts.
  You can also start from a screen of your running app (`src/main/snapshot.ts` copies how it looks, without its scripts), and save parts that move as a film.
- **"Make it like this" goes with a note.** A note can carry an example (`Like` in `src/shared/types.ts`): a picture beside the
  drawing, or only what was measured in it, plus what to take over. The window reads it (`Ask` in `src/renderer/Notes.tsx`), so a
  photo loses the place where it was taken. The agent sees it with its tool `look`, and small pictures of the materials it finds.
- **A 3D scene is a drawing too.** It has the same rounds, notes and way back as a screen. The scene is a file of plain data
  (`src/shared/scene.ts`): materials, effects, blueprints made of those, and the things placed from them. Anything else in the file is
  dropped, so nothing an agent writes there can run. `src/scene/make.ts` draws it with three.js in a page of ours (`src/scene/page.ts`)
  that can't reach the web either. Before the agent builds a thing from shapes it looks for a ready-made one (`src/engine/models.ts`):
  KayKit's cartoony furniture comes with the program (`models/kaykit`), and models and photographed surfaces of Poly Haven are fetched
  the first time a scene uses them, by name only, and then stay on this computer. All of it is CC0: free to use, change and sell. "Build this" hands the session the scene, two pictures and the code that made its things and its light.
- **A model of your own** (from Blender, for example) is a `.glb` in `~/.cairvio/models`. `src/engine/models.ts` finds it by its file name, and refuses
  one that is over 30 MB or has files beside it.
- **Effects and materials** (`src/engine/effects.ts`, `src/engine/clips.ts`) stand on the shelf of parts as kinds of their own, for games in Godot. Their preview is always a film by Godot, never a drawing: `film.mjs` of the
  Godot tool makes it in an empty game, `Clips` keeps it by what is in the files, the version of Godot and the way the game draws, and gives the older one, marked, while a new one is made. `data.mjs` refuses anything that could run.
- **Your shelf** (`src/engine/keep.ts`) keeps things and materials from scenes, in the program's own folder and for all projects.
  Each is a small scene of its own, so it is checked and shown the same way.
- **A sprite is a drawing too.** Its file (`src/shared/sprite.ts`) holds each picture as rows of letters, one for each pixel, so an agent can
  write it and nothing in it can run. You draw in it yourself in `src/renderer/Pixels.tsx`, or point at a picture or a few pixels and say what should
  change; the agent then draws only those pictures again, by their id. "Put it in my game" hands the session one see-through sheet at real size, with
  a list of where each picture is in the way Aseprite writes it, which many game engines read.
- **Videos and music are drawings too.** Each is a file of plain data (`src/shared/reel.ts`): tracks under each other, with clips from
  one second to another. A shot is one SVG that moves by itself, a title is words, and music is written as notes. `src/shared/sound.ts`
  plays those notes on instruments it makes itself, so nothing is downloaded, bought or licensed, and the same file always sounds the
  same. Your own pictures, films and songs go on tracks too.
- **Point at a moment.** Click a clip, or pull over a few seconds of a track, and say what should change; only that piece does. A note
  holds the track and the seconds. The agent can't hear, so after each change it gets how loud every track is over time.
- **"Make it like this" with a song** (`src/shared/listen.ts`): the window measures its tempo, key, colour and build-up, in the
  seconds you choose. Only those words go to the agent. The song stays where it is and isn't kept.
- **Saving**: a video becomes an MP4 (or WebM) of 1080p at 30 pictures a second, made here with `mediabunny`; music becomes a WAV.
  "Use this one" hands the session those files and one sound file for each track.

### Games

- **A game gets more beside it.** `src/engine/menus.ts` sees in the code whether what is open is a game; for any other app none of this shows.
- **Pull the game back.** The last three minutes you played are kept in memory (`src/engine/tape.ts`): pictures, keys, what the game says of
  itself and its errors. Pull the bar under the game back to where it went wrong, click in the picture and say what is wrong. Only then that one
  moment goes to files for the agent. What you type in a field of the game is left out, and nothing is kept while nobody plays.
- **Sliders for how it feels.** The numbers live in one `feel.json` of the game, and the game puts them on `window.__cairvio.feel`. A slider changes
  the running game at once; "Keep" changes only those numbers in the file (`src/engine/feel.ts`), in the session's own folder. A game without them gets a button that asks the agent.
- **Real people play it.** `main/players.ts` gives the window to somebody else (`PlayerSeat.tsx`) and `engine/visits.ts` keeps what they did: a picture every two seconds, that something was pressed but never what, the game's own words about where they are, notes and answers. It is in memory only until they say yes at the end, then in `players/` of Cairvio's own data, never in the project or a backup. Where players stopped is counted, not guessed (`stopsOf` in `shared/players.ts`). At home a Godot game asks the same with `people.gd`, which `windows.mjs --people` puts in a copy of the game. Its file comes from outside, so `readSent` takes only words, times and JPEGs.
- **An AI plays it.** `src/engine/playtest.ts` starts a fresh Claude that has only the screen, a keyboard and a mouse: no code, files or web. The game
  opens without your saved game, and with a clock of ours (`src/engine/clock.ts`) that stands still while it thinks. That is why it isn't Playwright's MCP:
  there the game goes on between two moves. It reports what is broken, too hard, not clear or no fun yet, each with its moment, and you tick what the agent solves. It never starts by itself.
  It hears nothing, and sound and web workers don't stand still with the rest.
- **A Godot game works there too**, as its web export. The free Godot tool has a small server for it (`templates/plugins/godot/skills/godot/preview.mjs`)
  that exports the game again when a file changed. Tried with Godot 4.8, with and without threads, on Linux. A Unity or Unreal project is seen as a game,
  but nothing here makes it into a page yet.
- **The page Sounds is a strip that opens into a stage.** `SoundStrip.tsx` shows one way through the story with the real waves, and plays it; `SoundStage.tsx` shows one moment large. The waves come from the files themselves (`shapeOf` in `hear.ts`), and a moment without a scene has no picture, because a picture there would look like the game.
- **A large game is shown a part at a time.** Over 24 scenes or moments (`MANY`), `SoundParts.tsx` shows the places of the story, or the folders of the code that plays the sounds, with a search over all of them. How it is divided is in `src/shared/soundparts.ts`; the names come from the game itself, so nobody has to keep a list.
- **A sound has one name.** It is `sounds/<name>.wav` in the game (`game/sounds/` when Godot's project stands in `game/`), with its notes in a `.json` beside it, and scenes of the story and the code both say that name. So another sound for the same moment only replaces the file. `src/engine/sounds.ts` finds who says it,
  has an agent write three as notes, and turns those into sound with the script of the Music plugin (`tune.mjs`). It never writes over a file that wasn't made here or that somebody changed. The Sounds page is `src/renderer/Sounds.tsx`; the choice on a scene is in `SoundPick.tsx`. In Godot `sounds.gd` of that plugin plays them. Music can be played by recorded instruments: `band.mjs` beside `tune.mjs` is built from the Sound lab project (never change it here), and `instruments.mjs` fetches the recordings once into `~/.cairvio/instruments` after the person said yes. Such a sound has `made` in its notes: it says which file was made of them, so a newer player never makes it look like somebody changed it. An agent can’t hear: `tune.mjs` measures a song with instruments (who covers the melody, where it jumps), and `listen.mjs` lets another AI listen, only after a press or an agent’s own call, with the person’s key in `~/.cairvio/keys/<id>`. The list of AIs (`EARS`: Gemini and GPT) stands in that script and the window reads it there, so another one is only added there; `tried` stays false until somebody got a real answer with a real key. For music with notes, Claude judges melody, harmony and form from the notes (`judge` in `src/engine/sounds.ts`), because AIs do that much better than from the sound. The page says of each opinion whether it was measured, read or heard. The window never gets that key back.
- **The real program opens with a bar on top.** "Open in Godot" starts the editor on the session's own files. `src/engine/atop.ts` is everything without a window, `src/main/atop.ts` the bar, and `templates/bars/godot` the
  add-on that reads and changes the open level. They talk through files in a folder of the program's own, so no port is opened. Claude gets the level as data and no tools, and gives back a list of plain changes: no code and no files
  can be in it. The add-on checks the whole list first and does it as one step to undo. What has to be made goes to the agent of the session (`fromBar`), never as words of the person that could be a yes. That one makes new files and writes `godot-ready.json`; only a list from there may name files of the game. While Godot is open, Claude in the chat can't write that game's levels with its own editing tools, because Godot would wipe that out. The level is saved before and after each change and whenever Cairvio gets the focus (`keep`), never over a change from outside, with the last twenty files in the notes of the session. Going there minimizes Cairvio when both lie over each other (`src/main/aside.ts`, for every program).
- **A drawing is one thing with its steps** (`shared/drawn.ts`, `main/drawn.ts`). The first time a drawing on the map is saved or put in the prompt it gets `of`, the id of that thing; from then on every change to it on the map is a next step (`laid`), and a look it had before is gone back to instead of added again. The steps are Cairvio's own (`drawn.json`). Only “Save it” writes in the project: `drawings/<name>.svg` and a png beside it, never over a file somebody else made or changed. “Add to my prompt” lays the png beside the words of the project's prompt, the way a dropped file comes there. “Make a page” writes `drawings/<name>.html` (`main/drawn-page.ts`, `pageOf`): how it looks now and every step, with no script and nothing from the internet in it, so it goes nowhere until the person shares the file. `renderer/useDrawn.ts` has the orders (`saveDrawn`, `promptDrawn`, `pageDrawn`, `stepDrawn`), each with its way back, for a button and for the voice alike.
- **Paint on a 3D model with a brush** (the page “Paint”, reached by its name; `renderer/Paint.tsx`, `PaintBox.tsx`, `paintstage.ts`). A stroke colours the corner points of the model under it, for each material one number per point (`shared/paint-mask.ts`), and the graphics card lays the materials over what the model is made of (`paint-shader.ts`). So a stroke shows at once, and “a bit more” or “Age” only change a number. Every stroke is kept as what the hand did (`shared/paint.ts`, `paint.json` of Cairvio's own data, by project and model), so one can be left out or taken back and the rest is done again. A material is one file in `renderer/paint-materials/` with a name, a sentence and one function in GLSL; a new file is a new material, and nothing else knows them. A model with too few points is refused with the reason. Nothing is written in the project and the model's file never changes: the page says “Example. Not in your game yet” until the engine shows it.
- **An agent of the person is a file of Claude Code.** `src/engine/agent-files.ts` keeps its words in `.claude/agents/<name>.md` of the project, or in the same folder of the person for all projects, with `cairvio: team` at the top and only tools that read. Who is in the team, what they look after and who is paused stands in `.cairvio/team.json` (`src/engine/team.ts`). A file that is gone takes the agent out here, but not for somebody who still has it. The five that Cairvio brings are only words in `BROUGHT` (`shared/roles.ts`) and are changed in the same way. `src/engine/agent-idea.ts` thinks one up from a sentence; the orders `agent` and `staff` do it out loud. On the ideas board they are guests: `board.guests` reads them from the team, they join per board with a press (`joined`), because everybody who thinks along uses the plan, and a note that starts with a name calls that one, joined or not. A guest that left the team keeps its name on what it said. The board's own three keep their words for the board, so a change to the doubter on the Team tab doesn't reach them there yet.
- **Who works along shows in Godot itself.** `src/engine/atop-who.ts` says who does what in the open editor, from what really runs there, and writes it in `who.json` of the same folder; `who.gd` of the add-on draws it over the right side of the level. The mouse goes through it, a button at the top hides it (kept in Godot's own `.godot/editor`), and it goes away by itself when Cairvio was silent for eight seconds. A name in front of the words in the bar calls that agent, and then the quick one answers in that role (`as` in `planner`). A level has a Player of its own, so there only a name with a comma or a question behind it calls, or one with an @; the words stay whole. For the picture that an agent gets of the level, the list steps aside for two frames.
- **In a game the agent can come with an idea of its own**, for a system that fits that game, as one card when it hands over work and never more than two in a talk (`ideaHint`). You pick where it lives: only in this game or in your other games too (a card on the board; the second
  one can go in the Collection once all of it is on main), or as a skill for the agent (a plugin, made in a session of its own). "Try it first" builds it in a try-out. "Not for this game" is remembered for that game.

### Projects, cards and code

- **A new project starts with questions.** "Start a new project" is in the menu with your projects. Until you say yes to how it fits
  together, nothing is made. Then `src/engine/starting.ts` has your own `cairvio` make the folder, writes what you answered in its docs,
  commits that, and lets the studio draw the first screen in three looks. The look you pick and the first cards are
  committed too. It starts in the prototype phase.
  The step before it is made also asks where the code goes (only this computer, GitHub, GitLab, Bitbucket, Azure DevOps or another address)
  and where the cards live. `cairvio code` (`src/places.mjs`) sets both and sends nothing. Settings has the same two questions.
- **Your projects are found too.** `src/engine/nearby.ts` looks for folders with git in them, in your own folder, beside the projects you opened and
  on the drives of this computer, each time you open a project. It reads names of folders, never files, and doesn't start git. It skips where programs keep their
  own things, goes five folders deep and stops after 15 seconds. "Choose a folder" opens anything it didn't find.
- **Switching Cairvio on adds one commit.** For a project without it, `src/engine/switchon.ts` asks your own `cairvio` what it would add, shows that, and
  commits only those files. It refuses when one of them has changes of yours that aren't committed.
- **Cairvio picks what comes first.** The window asks this repo's own `cairvio board --next` and `--room` and only shows the
  answer, so the window and the agents never disagree. The cards themselves come from `gh`, and stand there while it thinks.
- **Linked repos are found, not set up.** `src/engine/linked.ts` reads a project's packages and the table in its README for repos of the
  same owner, and looks for their folders beside it. "Is out" means a newer version tag in that folder, not yet used by the project.
- **Repos that belong together are one group.** `src/engine/linked.ts` finds them in the project's Cairvio (`project.repos`), its packages and its
  README. The sidebar shows them as a tree, "Needs you" covers all of them, and the board shows the cards of every part. Each card stays in
  its own repo; a press on a part shows only that one.
- **One piece of work can cross repos.** "Change an engine first" starts a session in a linked repo, with its own folder, checks and yes, because
  Cairvio keeps each repo's edits in that repo. The app's session shows the row of repos and waits. `src/engine/legs.ts` waits
  until GitHub has the version that holds this very change, or, without versions, until main there has it. Another new version is not enough.
  Then it tells the app's agent to take it in. That message comes from the program, so it never counts as your yes. "Go on now" stops the waiting.
- **Two sessions in one place.** `src/engine/beside.ts` lets git try the merge of two sessions on commits nothing points at. Only a real clash is
  asked about, once, and you say who goes first.
- **Newer versions come to you.** `src/engine/packages.ts` reads the packages of a project from main, and asks npm, and GitHub for your own repos, what is
  newer and which versions have a known security hole. The end of a finished timeline shows it as one folded line, and "What's next" in its one box. Cairvio's own
  rules (`updates.mjs`) say what is a small step and what needs a look, and a changed licence always needs one. A version waits a week, unless it closes a hole.
  A press starts a session with the list as a file, so your tests run and it waits for your yes. "Not now" lasts until there is something newer. It knows npm packages in
  the `package.json` at the top of a project; it sends their names and versions to npm, never those of another registry.
- **What's next opens with the person's own next card.** What is good to know about a project is one box under the board (`GoodToKnow.tsx`), made like the one at the end of the work. Only a package with a dangerous hole (critical or high) stands above the board, and
  "Not now" on the other updates leaves it. All else waits behind "Good to know": a smaller hole, a design review, updates, something you keep saying, a plugin. Something new to tell about a project goes in there. With nothing to say there is no box.
- **Taking back is a new change.** "Shipped lately" under the board lists what went to main and what was built on it since. Taking one back starts
  a session that undoes it as a new change, with its own plan, checks and your yes.
- **Healthy code is asked about where you decide anyway.** Before you say yes to a plan, you hear when it lands in a spot that
  Cairvio warns about. After the work, the timeline shows whether the change made the code simpler or more tangled, measured from
  git with Cairvio's own rules on both sides of the change. That stands at the end too (`src/shared/ending.ts`), only about the code as it is now:
  a warning in the bar on top when something got worse, one quiet line when not, and nothing while the agent works. After the commit it is a folded line in the talk.
- **The end is one box** (`Ending.tsx`). Code that got worse stands in the bar on top, with "Make it simpler" and "Why?"; while something else goes first there it waits with the rest. All else waits behind one line, "More about this" (`moreOf` names what is in it), so something new for the end goes in there. Only what the agent chose and isn’t small stays in sight (`DecidedCard`): one amber line while another question goes first (`heavyFolds`), open otherwise. Small scripts it made show only when a key is in them. After the commit one thing is offered at a time (`offerNow` in `src/shared/ending.ts`): a system you chose to keep, the next card, an idea of the agent, and then newer packages, a habit or a plugin. An idea that has to wait stands with the rest behind the quiet line. What happened before stays in the talk as thin lines you can open. "What's next" recommends one design review at a time, only on numbers
  from `cairvio health`, `arch` and `drift`. What you set aside stays quiet until it is clearly worse; only a change
  to the map of your app that waits for your answer comes back after a day. That change stays yours: the window only opens a terminal for it.
- **The pages a game can have stand on its project page** (`GamePages.tsx`, the list is `src/shared/gamepages.ts`): one press adds the plugin for it, switches it on for this project and opens the page. A new page for games gets one line in that list. They also stand under "Add a view" on the map.
- **The window writes in five sizes**: 12, 13, 15, 18 and 22 px (`tests/letters.test.ts` holds it). Big titles that grow with the window, maps that zoom and samples of the person's own brand are free.
- **What you decided is read from the talks, never kept a second time** (`src/shared/decisions.ts`, `src/engine/decisions.ts`, `src/main/decisions.ts`): what you picked when an agent asked with a list or a card (`picked`), changed in a plan (`swaps`) or chose otherwise (`decided`, `to`). What you only typed isn't in it. A plain yes to a step such as a commit, anything with a key or a folder of this computer, and spikes stay out. The last word on the same thing counts. Every talk hears it at its start; what is decided elsewhere meanwhile comes with your next message as a file (never with a short yes or a command), and with Claude also before its next step. For work that is on main, git says whether its files changed since. The list stands on the architecture page, with "Decide this again".
- **`cairvio status` is the one answer to "where am I?"** (`payload/workflow/tools/lib/whereami.mjs`), for every agent and in a terminal: the job, its plan, the files it changed and which the plan doesn't name, what the last checks said and whether files changed since, who works on the same files, and what you decided. All of it is read at that moment. The window lays the decisions in git's own folder for it (`cairvio-decided.jsonl`, never committed) each time something happens in a talk.
- **`npm run opens` starts the built app in practice and waits until its first page stands there** (`beside/opens.mjs`). GitHub does it after each build, and "ready for main" passes only when that and all tests did, on Linux and Windows. The Mac has jobs of its own, because GitHub often has none free. `.github/main-ruleset.json` is the setting that makes GitHub refuse the rest; only the owner turns it on.
- **The architecture page is measured, not drawn.** `wholeOf` in `src/engine/shape.ts` reads the parts and what uses what from git on
  main, and lays them beside a month ago. Blue is new since then. The slider reads the same from earlier commits. "Try to break it" adds one line to
  the picture only and lets Cairvio's own check judge it, so no file changes.
- **Docs say when the code moved on.** That comes from git: which files a page names, and which of them changed after the page did.
  Decisions and plans are records, so they are never marked. "Compare with the code" reads one page against the code.

### What it remembers and suggests

- **It remembers what you like.** `src/engine/likes.ts` keeps which drawings you picked and turned down, what you asked for on the way, and why, for all your projects. An agent can add a sentence of yours, but only one you typed letter for
  letter in a box for your own words. What a button sent, a quote and a question never count. From another project only your reasons go along, never the names or designs of that app. A new drawing gets what fits its kind; a session finds it in a file it reads before it makes something you see or hear. You change it or throw it away under "What it learned". It stands in the program's own folder and in your backup, never in a project.
- **What it learned is read, not kept apart.** That tab of “How it goes” shows your taste lines, the rules in `CLAUDE.md` where `/lesson` writes them, and what
  git says about repairs and files that keep changing. "Teach it something" starts `/lesson`, which shows you the rule first.
- **The collection keeps a copy.** Once a session got long, the agent's own saved session no longer gives back its oldest pictures. So
  each picture and plan is kept beside the program's list as well. Things with the same name in one session are versions of each other. "Your taste"
  comes from git: each commit on main that changed the colours of your style sheet or a taste line in `docs/STYLE.md`.
- **An agent uses what is there first, and asks when it misses something.** When it starts it hears which plugins are here but off, and which free tools come with Cairvio (`src/engine/toolbox.ts`). In the middle of its work it can ask
  for one of those, or to make a new one, as a skill or as code. That is one card with its reason, and the agent waits. A yes to a new one lets it make it, and a second card shows what it can do before it is switched on. That counts for this project
  only, and the agent goes on in the same talk: skills are read by command, tools are given to the program that runs. After a no it goes on without, and after two it stops asking in that talk. Of a plugin that is off the agent hears only the name, since its
  own words could be instructions. Only Claude can ask; the other agents have no way in for a tool of this window.
- **An agent can suggest what is missing.** A new kind of still drawing for the Studio, a plugin, a part to keep, or a part of the app that the work has outgrown and should be rewritten. It writes that in a file of its own session (`src/engine/wanted.ts`),
  and the window shows it as one folded line once the work is handed over. Nothing is made before your yes: a kind is added at once, a plugin or part is made in a session of its own, and a plugin still waits
  for your switch. It never suggests what is there or what you refused, at most twice in a session, and after a no it rests for a week in that project. Your own kinds stand in `kinds.json` in the program's own folder. Codex and Claude know about
  this; the other agents don't yet.
- **The same correction for the third time can become a rule.** Only words the person typed count, and never the first ones of a session. Counting is local (`engine/habits.ts`); when three sessions share a
  word, one small reading, at most three a day, says whether they ask for the same. The offer is one folded line, and nothing holds before "Remember it". A rule that could decide something for the person is never offered.
  It all stands in `habits.json` in the program's own folder, under "What it learned", with a switch for each and one that stops the noticing.
- **You see what your words become, and can decide it.** When you type what you want, the agent says whether it makes a part of the app, a card, a script,
  a skill or a plugin, as a small label under your words. Press it to change that. Or decide it first: in the menu under the box, or by starting with
  `/app`, `/card`, `/script`, `/skill` or `/plugin` (`src/shared/becomes.ts`). Nothing reads along while you type.
- **Cairvio suggests a plugin that fits.** Each plugin says when it is useful (`when` in its `plugin.json`, read by `src/plugin-when.mjs`). When a
  project starts, a card is added or work is committed, Cairvio lays the words beside that (`src/engine/fitting.ts`), which uses no AI. Only when
  something matches, one small reading by Claude picks at most one and says why, at most six times a day in all. You see one folded line with Add it,
  Not now and Not for this project (`src/main/fitting.ts` keeps your answer). Of your own plugins only those you use in another project come up.
  `tests/fitting-examples.ts` holds projects that must or must not get one; with `CAIRVIO_REAL=1` your own Claude reads them too.
- **Small choices don't stop the work.** A label, an order or a default that is undone in a minute the agent chooses itself, and writes down (`src/engine/decided.ts`). You see them folded under the work, and one press or a line of your own has it done the other way, until it is committed. A plan, a commit, a push and everything that is hard to undo are asked as before. A choice about deleting, money, people's data or going online never counts as small: it stands open, by words in `src/shared/decided.ts`.
- **Deleting many things is asked first** (`src/engine/deleting.ts`), in every mode: before a command runs, the files it would take away are counted on the disk, and from ten on you see how many and where. A whole table of a database asks too.
  What a tool makes again (`node_modules`, `dist`), the computer's temporary folder and what the agent made itself in its own folder don't count. It can't see what a script deletes from the inside, or a folder named only by a variable. Claude is held by a hook; the other agents only when they ask for the command themselves.
- **One long talk per piece of work.** When the agent's own session holds too much, your next message goes to a fresh one (`src/engine/onward.ts`). It reads
  notes that Cairvio wrote from the talk, without asking a model. You see one talk, with a small line where that happened. It waits while something runs, a question
  is open or you say yes. Codex only gets a fresh one after Cairvio was closed, since nobody can tell what still runs beside its talk. The other agents don't say how much they hold, so they go on as they are.
- **Your agent can use your app.** In every talk with an app, `look` shows the agent what you have on your screen, and `use` presses, types, scrolls and turns things to find something out (`src/main/using.ts`). That
  happens in a copy you don't see (`src/main/copy.ts`): it takes along your sign-in and what your app keeps in the browser, and does again what you did since the page opened, so it starts at your page and your angle. It says so when that
  didn't quite work. The copy has a memory of its own, and only what reads leaves it: anything that would save or send is held back. Your timeline shows what it did with a picture for each step, and "Show me in my app" does it for real in
  yours, when your app stands the same and the copy sent nothing; what throws away, pays or sends is left to you. Codex, OpenCode, Antigravity and Pi reach the same two tools through a small program that leads back to the window over a line on this computer, not a port (`src/main/bridge.ts`).
  A game keeps standing still while the agent thinks. A game that runs in the engine itself isn't in this window: there the engine's own tool does this, such as the Godot plugin's.

### Sleeping, closing and throwing away

- **What nobody uses goes to sleep.** `src/engine/rest.ts` decides that, once a minute. Claude with nothing to do ends after ten quiet
  minutes, or sooner when more than three wait, and the next words start it again in the same conversation. An app of a "Change it live" talk
  ends ten minutes after nobody needs it, and comes back at the same address. An agent that works, waits for an answer in the middle of
  something, runs something beside the talk or set itself an alarm stays, and so does the session on the screen. The other agents stay too: they don't say what they still have running.
  The localhost app of a work card ends after three hours in which nobody used it: not shown here, no browser connected to it, and no agent
  at work. `src/engine/served.ts` asks `cairvio session --rest` for that, which only ends what `--serve` started. One that Claude keeps
  running with a plain `npm run dev` ends with Claude after the same time. Opening it starts it again in the same place.
- **A closed session is only out of the list.** The cross beside a session, or "Close" in it, ends its agent and its app and puts it under "Closed". Its talk, folder and
  work stay, and opening it brings it back as after a restart. A finished one goes there by itself, ten minutes after the person last had it open (`src/engine/shut.ts`):
  committed work, or a talk that changed nothing. One that asks something, was not read, or has a change that isn't committed never does.
  Pointing at one shows a card (`src/renderer/Glance.tsx`) with its last pictures, its plan and pages, and the last words the person typed. `src/engine/glance.ts` reads those
  from the saved talk without opening the session, so nothing about it changes. Words that a button sent are never shown as theirs.
- **Throwing a project away can be undone.** "Throw away" stands in the menu with your projects. It either only takes the project out of Cairvio, or its folder
  goes too. A project that is only taken out keeps its folder. After thirty days `src/engine/unlink.ts` takes Cairvio's own files out of it with `cairvio eject`, as one
  commit on this computer: without that commit the stop points would hold every agent there. Its settings stay in git's history, what you changed in its part of a file
  stays, and nothing is pushed. Opening the folder again brings its sessions back. A folder that goes stays where it is
  for thirty days, and then `src/engine/bin.ts` hands it to the computer's own bin with the folders of its sessions, unless
  something in it changed after you threw it away. A folder that isn't one whole git project, or that has another project in it, always stays. Nothing online is touched.
- **What the agent does in a real program shows in the talk.** After each step in Blender, Unity, Unreal or Godot, `src/main/programs.ts` takes one still of that program's
  window and says how old it is. It never takes the rest of the screen, keeps nothing on the disk and sends nothing away. A press brings the program to the front,
  and Cairvio steps aside when it lies over it (`src/main/aside.ts`).
  `src/engine/programs.ts` knows the window by its title: one of another project is never shown, and with two that can be it, it says so instead of guessing.
  Without a window it shows the last picture the program made, and opens the saved model.
- **A project comes along to another computer from GitHub.** `src/engine/online.ts` asks `gh` for the list, clones one, and puts the linked parts beside it. Packages go in by themselves only for a project on the person's own list, because they can run something; from a pasted address (GitLab, Bitbucket, Azure DevOps) they wait. `.env` is never read or sent: Cairvio only makes one from the names in `.env.example`.
- **Putting a project online looks at every saved step first.** A key in an old step goes along too, so `secretsSent` (`src/engine/keys-sent.ts`) reads the whole history and one find stops it. It also stops at copies of a settings file, such as `.env copy` or `prod.env`. A new project there is always private.
- **Boards, drawings, ideas, the brand, your own looks and the cards of Cairvio's own board travel through one private project** (`<you>/cairvio-boards`, `src/engine/private-place.ts`), off until the person turns it on. Before each round and again right before sending, `src/engine/only-mine.ts` asks GitHub whether the place is private, still has the same name and owner, and is shared with nobody. A project is found by its address online, not by its folder. `src/engine/meeting.ts` joins what changed on both computers: two texts of one thought both stay, a drawing changed on both becomes two, and for cards the person chooses (the ones that lose are kept there as `cards-before.json`). A project that is closed or moved here never counts as thrown away. Neither does a folder that was lost, a file that was damaged, or a place that is empty. When one side has to win, the other is kept there as `<name>-before.json`. A project that is open twice goes along from one folder, and the page says which.
- **These stay on their computer:** talks with agents, keys, files of over 95 MB and the history of a plan.
- **Work that isn't finished** can go along as `unfinished/<topic>` (`src/engine/unfinished.ts`). It is made without touching the folder, the branch or `main`, and the other computer starts a new session from it.
- **Nothing lives only here.** The program keeps a list of projects and sessions. The work is in your repo, on GitHub and in
  Claude Code's own history.

## Any engine or language

`cairvio.json` says what a project is made with: `"language": "other"` with `madeWith` (title, kind, code, in). It stands there and not in a
plugin, because another computer doesn't have that plugin. `src/other.mjs` makes the checks from it; `starter/others.json` holds the ones
known by name, as data. A plugin says in `com.cairvio/start/start.json` how to start, know and check one (`src/plugin-start.mjs`). It can't
bring files that steer Cairvio, git or an agent, and for a language Cairvio knows it can't change the checks. The window gets the list from
`cairvio new --starts --json`, and what a press gives along is looked up again in the main process.

## Work that goes through a pull request

A project on GitHub can choose this under Settings, Code and cards (`cairvio code --work pull-request`, `session.flow` in cairvio.json).
Straight to main stays the default. `src/engine/pulls.ts` asks GitHub with `gh` how the pull request stands, about once a minute, and never
takes that from what the agent says. `src/shared/pull.ts` makes the last step of the flow out of it. Opening one and merging it each wait
for the person's own words. What reviewers write goes to the agent only after a press, in a file that says those are other people's words;
only people of the project count. The session stays in the list until its work is on main here too.

## What an app can tell Cairvio

While it is being built, an app may put one thing on its window. The preview then shows its switches, jumps and state beside it, and what
you point at or say there goes to the agent with that state. All of it counts as data from the app, never as your words, and it has to
stay out of the release build: Cairvio looks for it there. How it is read stands in `src/engine/inside.ts`.

```js
window.__cairvio = {
  state: () => ({ level: 3, player: { health: 80 }, paused: false }),
  actions: [
    { name: 'No internet', on: () => offline, run: () => setOffline(!offline) }, // a switch
    { name: 'Go to level 3', run: () => goTo(3) }, // a jump
  ],
};
```
