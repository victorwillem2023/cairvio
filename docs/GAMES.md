<h1><img src="assets/head-games.webp" alt="Games"></h1>

[Start](../README.md) · [Apps](APPS.md) · **Games** · [Content](CONTENT.md) · [The window](WINDOW.md) · [Commands and skills](FEATURES.md) · [Extras](EXTRAS.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

A game goes through the same steps as [an app](APPS.md#your-first-card): a plan, a build, checks and your yes. This page shows what a game gets on top.

<img src="assets/ridge-drive.webp" width="100%" alt="A red buggy drives up a mountain road, passes a fuel stop, jumps and rolls over.">

<sub>Ridge Runner is a test project in Godot. Claude wrote it, partly outside Cairvio, and took it through Cairvio's steps. Its rocks, ground and plants are free scans from [Poly Haven](https://polyhaven.com).</sub>

## Start a game

- **In the window:** choose "Start a new project" and describe your game. Say "in Godot" if you want that engine.
- **In the terminal:** run `cairvio new my-game --lang godot --agents claude`.

Then press "Open your app". The game opens beside the talk.

## Play it and change it

![Ridge Runner beside the talk, with sliders for the camera, the engine, gravity and turning in the air.](assets/ridge-feel.webp)

| Beside your game | What it does |
| --- | --- |
| Feel | Gives you sliders for speed, jumping and more. "Keep" saves them, "As it was" puts them back. None yet? Press "Make the sliders", and your agent adds them. |
| Let AI play | An AI plays like a player, without seeing your code. It says what is broken, unclear or too hard, and you choose what the agent solves. |
| Real players | Lets a real person play, and shows you where they stopped and what they said. |
| The slider under the game | Goes back through the last three minutes you played. Click what went wrong and say it. |
| Point, Draw | Click or circle something in the game, and say what should change. |

- This works for games in the browser and in Godot. Unity and Unreal games don't open here yet.
- The AI hears no sound. Whether your game is fun stays your call.
- Letting an AI play needs Claude Code, and uses your Claude plan.

## Let real people play

An AI finds what is broken. Only people show you where it gets boring.

1. Press "Real players" under your game, then "Let someone play here". The whole window is theirs, and your own saved game stays as it is.
2. They first read what is kept: pictures of the game, when they do something, how long they play and what they write. No sound, no camera, and not which keys they press.
3. They play, write something down when they want to, and press "I stop here". Then they say why, and choose whether you get it. If not, all of it is gone.
4. You see where players stopped, what they said, and the pictures of their whole play. Tick what matters, and your agent looks at it. Only what you tick goes to your agent, and the player reads that beforehand.

**Somebody somewhere else:** for a Godot game, "Make a test version" makes one Windows file that asks the same questions. It sends nothing. The player gets a file on their desktop and sends it to you, and you press "Add a player's file". When they leave with the game's own quit button, the questions are skipped, but the file is still made. When the game crashes, there is no file.

What players did stands in Cairvio's own folder on your computer, until you throw it away. It never goes in your project, a commit or a backup. When the game changed since somebody played, Cairvio says so.

## Say what you see

![The same spot in the game twice: first bright and flat, then with low sun, thick grass and snowy peaks.](assets/ridge-steer.webp)

In this test, one round of feedback made the difference: late afternoon light, thick grass, a lower camera so you see the peaks, and paint that looks used. Say what you want to see, not how to build it.

## Make things for your game

![A fuel stop made in the Studio, and the fuel stop built from it beside the road in the game.](assets/ridge-stop.webp)

This fuel stop was designed in the Studio from free 3D models, and then built into the game. Choose 3D scene, and look under "More" if you don't see it.

## Draw characters

![Three versions of a pixel character with a lantern, each with its walking pictures.](assets/app-sprites.webp)

<sub>From practice mode, with made-up answers.</sub>

1. Open the Studio and choose Sprite, under "More" if you don't see it.
2. Describe the character and what it does.
3. Pick one, and draw in it yourself or say what should change.
4. Press "Put it in my game".

The Studio also makes [music](CONTENT.md#make-music).

## Write the story

Add **Story** under Settings, Plugins. Your project then has a Story page.

1. Answer three questions, such as what the player should feel at the end.
2. Make scenes as cards and drag them around. Lines show where a choice splits the story.
3. Stuck? Press "Three directions". Your agent gives three, and nothing changes until you take one.
4. Write who your characters are and how they talk in the story book. Your agent reads it before it writes.
5. Does the story get long? Give a scene another chapter. Each chapter is a file of its own, so two writers don't get in each other's way.
6. Press "Read it" to go through the story as a player, and "Check the story" to find dead ends.
7. Press "Add to What's next" to have a scene built.

### Have it translated and spoken

Open "Languages" on the Story page.

1. Choose a language. Cairvio makes one file with every text, which translators open in Poedit, Weblate or Crowdin. Beside each text stands who says it, and where.
2. Press "Make the lists" for the voices. Every character gets a list with their lines and what is said just before. It opens in Excel.
3. Put what you get back in the folder. You see how far each language and each voice is.
4. Did you change a line? Cairvio keeps the translation and the recording, and says which ones to do again.

Only the voices in the language of the story are counted. Ask your agent to put the languages and voices in your game.

The story stands in your project, in `story/` and `characters/`. When you leave the page, Cairvio commits those files and nothing else, if your project folder is on main. A scene written by hand with more in it than a card can show stays exactly as it is.

## Design your characters

Add **Characters** under Settings, Plugins. Your project then has a Characters page.

![Three directions for one character, each drawn from the front, the side and the back.](assets/app-characters.webp)

<sub>From practice mode, with made-up answers.</sub>

1. Give someone a name and say who it is. Press "Give me three directions", or put someone together yourself.
2. Choose one. It becomes a sheet: the front, side and back, the faces, the colours and the height.
3. Say what should change, or press a button. You see now and after next to each other, and nothing changes until you keep it.
4. Look at everyone side by side, also as shapes only. Can you still tell who is who?
5. Press "Make the 3D model" or "Make sprites" to put the work in What's next.
6. Open "In the game" to see them in a scene of your own game. Godot makes that picture, with your light. It needs Godot on your computer, and a game made with it.

A drawing always says "Concept". When you change the sheet later, Cairvio says that the game still has the older look. The sheets stand in `characters/` in your project, in the same files that Story uses.

### Make them walk

![A character on a stage in the Moves window, with three takes, eight poses and sliders.](assets/app-moves.webp)

<sub>From practice mode.</sub>

As soon as there is a 3D model, open "Moves" on the page of a character.

1. Choose one of three walks: cheerful, heavy or brave.
2. Press "Heavier" or "Sneaky", move a slider, or say in words how it should feel.
3. Click one of the eight poses and drag a hand, a foot, the hips or the head.
4. Press "Put it in the game". Blender puts the walk in the model, and Godot films it in your scene.

The preview is quick and shows every change at once, but it is not the game. Only "Filmed in the game" is. Blender has to be on your computer, and closed while Cairvio uses it. "As sprites" turns the walk into small pixel pictures that you can go on with in the Studio.

Everything else in the model stays. Did your agent make a walk before? Then that one stays too, as "Walk before".

For now this works for walking, on two legs. For running, jumping or an animal you say what you want, and your agent makes the movement in Blender.

## Find out how hard your game is

Add **Balance** under Settings, Plugins. A project with a Godot game then has a Balance page.

1. Press "Let your agent set it up". It puts the numbers that decide how hard your game is in one file, `balance.json`, and teaches four AI players to play it.
2. Press "Play rounds". The players play hundreds of whole rounds on your own computer, usually in a minute or two. That uses nothing of your Claude or Codex plan.
3. See who wins, how rounds end, what stands out, and on a map where they were lost.
4. Change a number and play again. The page says what changed, and when a difference can be luck.
5. Not sure which number to change? "What does one number do?" plays one lower and higher.
6. Press "Keep in my game" to put your numbers in the game. Until then your game stays as it is. If your project folder is on main, Cairvio commits those files and nothing else.

How well the players play is a guess, so trust what changes between two sets of numbers more than the count itself. The rounds don't say whether your game is fun.

## Get it ready for players

These things cost little on the first day and much when a game is almost done. With the free tool `godot` on, your agent knows how to build them in, and has a script that checks each one. There is no page for it: ask in the talk, for example "Check my game with a controller".

| What | What the check does |
| --- | --- |
| Saves | Keeps a save of each version, opens all of them in the game of today, and says what a player would lose. It also tries a damaged save. |
| Other languages | Finds text a translator can't reach and mistakes in the table. Then it opens the screens in each language, and says what is cut off or runs off the screen. |
| Controller and own keys | Names what has no button on a controller, keys no player can change, and buttons a controller can't get to. The AI players can play whole games with a controller, and it says what they couldn't do with it. |
| Colour-blind players | Shows a picture of your game as they see it, and measures whether two things in it look alike. |
| Speed over time | Plays the same route in your earlier versions and in the game of today, and says which version got slower. |
| Rough 3D levels | Walks and jumps from the start to the exit through a level of grey blocks. It names what can't be reached and where a player gets stuck, and draws that in two pictures. |

- This works for games made in Godot. The one for colours takes a picture from any program, and a rough level can come from Blender.
- The controller is not a real one. Play a minute with yours before you give the game to others.
- A saved moment nobody kept can't be checked, so keep some with much in them.

## Put your game on Steam or itch.io

Turn on the free tool `steam`, and tell your agent when you want your game to come out. It works for any engine.

1. It gives you the last day for each step. From nothing, a release takes at least a month and a half.
2. It checks the finished game, the pictures and the texts of the store page, and says what is missing. Steam also asks what was made with AI, and shows that to players. Read that text yourself.
3. It writes the files for Steam's own upload program, with one to try first that sends nothing.

These stay yours: the account, your papers, the $100 for each game, signing in, and the button that releases it. The upload hasn't been tried with a real Steam account yet.

**itch.io** is free and quick, so it is a good place for a first demo. The same free tool does it: say "Put my game on itch.io".

1. It checks the finished game and what you need for its page: a cover, pictures and texts. For a game in the browser it also finds what would stop it there, such as too many files.
2. You make the page and sign in to `butler`, itch.io's own upload program.
3. Your agent first shows which files would go. After your yes it uploads them. You make the page public.

This hasn't been tried with a real itch.io account yet.

## Work with the real programs

![Settings, Plugins: free tools, each with an Add button.](assets/app-tools.webp)

For levels, models and animation you use the real program, and your agent works in it with you. Find these free tools under Settings, Plugins, or with `cairvio plugin free`. They are off until you say yes. Cairvio says which programs you still need.

| Tool | For | Tried |
| --- | --- | --- |
| `godot` | 2D and 3D games, with [Godot MCP Runtime](https://github.com/Erodenn/godot-mcp-runtime) | Yes, on Linux and Windows |
| `blender` | 3D models, with [MCP for Blender](https://github.com/ahujasid/mcp-for-blender) | Yes, on Linux |
| `unity` | 2D and 3D games, with [Unity's own CLI](https://docs.unity.com/en-us/unity-cli/unity-cli) | Its connection, on Windows |
| `unreal` | Large 3D games, with [Unreal's own server](https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor) | Yes, on Windows |
| `love` | Small 2D games in [LÖVE](https://love2d.org/), which also play in the browser | On Linux, with a small game |
| `scans` | Free 3D models, surfaces and skies from [Poly Haven](https://polyhaven.com) | Yes |
| `levels` | 2D maps for [Tiled](https://www.mapeditor.org) | Yes |
| `music` | Music and sounds as WAV files | Yes, but nobody has judged the sound |
| `flstudio` | Music in FL Studio, with [fLMCP](https://github.com/geezoria/FLStudioMCP) | Not yet with a real FL Studio |
| `synkopa` | Music in the free [Synkopa](https://github.com/miskibin/synkopa), with its own server | Yes, on Linux |
| `reaper` | Music and sound effects in REAPER, with [REAPER MCP](https://github.com/TwelveTake-Studios/reaper-mcp) | Yes, on Linux |
| `fmod` | Sound for larger games, in [FMOD Studio](https://www.fmod.com/studio), with [fmod-studio-mcp](https://github.com/EYamanS/fmod-studio-mcp) | Its check of names, not FMOD Studio itself |
| `wwise` | Sound for larger games, in [Wwise](https://www.audiokinetic.com/wwise/), with [wwise-waapi-mcp](https://github.com/Li-Major/wwise-waapi-mcp) | Its check of names, not Wwise itself |
| `characters` | How everyone in the game looks, from every side | On Linux, with a 3D model in a small Godot game |
| `steam` | Your game ready for Steam or itch.io | Its checks, without an account |
| `story` | The story of a game on a storyboard, for [Ink](https://www.inklestudios.com/ink/) | On Linux, with the dialogue in a small Godot game |
| `balance` | How hard a Godot game is, with AI players that play rounds | On Linux, with one small Godot game |

For a video of a web app or a game in the browser, there is also [`shorts`](CONTENT.md#film-your-own-app).

> [!WARNING]
> **Blender runs code from the agent.** Safe mode stops most risky code, but not all. While Blender is open, other programs on your computer can reach its add-on.
>
> **Godot, Unity and Unreal can run code from the agent too.** That code doesn't pass Cairvio's stop points. Unreal also has tools that run Windows commands and Python, and fetch from Fab with your account. Your agent switches those off before the first use. Python helps your agent to measure a game, but it can start any program on your computer, so only you can switch it on. While Unreal is open, other programs on your computer can reach its server.

- **Godot:** your agent can make a Windows version of your game, and one for Linux, the Steam Deck or a Mac. The one for Linux has been made on Windows, but nobody has started it on a Linux computer or a Steam Deck yet. The one for a Mac hasn't been tried. A Mac blocks a game without Apple's paid signature until its owner allows it. On Windows, Cairvio can install Godot for you.
- **Unity:** on Windows, Cairvio can install Unity's CLI for you. Unity itself you get from Unity. Before work is finished, Unity compiles your code and runs its EditMode tests. Without Unity, or while the game is open there, Cairvio says "not checked".
- **Models, pictures and sound:** the check names what is far too big before it ends up in the game, and files with a note that says you may not sell them. The page "What your app is built on" shows in which folders nobody has looked at that yet. How many triangles an `.fbx` has, Cairvio can't read, so it says "not measured".
- **FMOD and Wwise:** your agent works in the sound project you have open there, and checks that the game and the sound project use the same names. The two free servers behind it can also start programs, run code or commit. Cairvio passes on only their tools for sound. While FMOD's console or Wwise is open, other programs on your computer can reach it. Both programs have a licence of their own, free for small games.
- **A game you already have:** Cairvio sees that it is a Godot, Unity or Unreal game and gives it quick checks for missing and broken files. Only the engine can say whether the code works, and so far Cairvio only asks Unity. It also reads the scripts of Godot and Unity games for names, long files, long methods and copies. Every computer that works on such a game needs a Cairvio that knows this, so update it there first.
- **Another engine or language:** Cairvio checks what it can read, such as very long files, and says "not checked" for the rest. It knows GameMaker, Defold, LÖVE, Roblox, Ren'Py and PICO-8 by their files. For anything else: `cairvio init --made-with "Name" --code .abc`. A plugin can also [start a project in one](EXTRAS.md).
- **Your own 3D models:** put a `.glb` of at most 30 MB in `~/.cairvio/models`. Use only letters, digits, hyphens and underscores in its name. Export it without compression. The Studio finds it by name, and shows it without its animation.
