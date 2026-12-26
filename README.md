![Cairvio. Scripts check. The AI judges. You decide.](docs/assets/cairvio-banner.jpg)

# Cairvio

**Make apps, games and content with a coding agent, and stay the one who decides.** Cairvio is a window around the agent you already use, such as Claude Code or Codex.

## What do you want to make?

<table>
<tr>
<td width="33%" valign="top"><a href="#apps-and-software"><img src="docs/assets/cover-apps.webp" alt="An app with seven dinners for the week, and the shopping list on a phone"></a><br><a href="#apps-and-software"><b>Apps and software</b></a><br>Websites, tools and programs</td>
<td width="33%" valign="top"><a href="#games"><img src="docs/assets/cover-games.webp" alt="A 3D game in which a red buggy drives down a mountain road"></a><br><a href="#games"><b>Games</b></a><br>In the browser or in Godot</td>
<td width="33%" valign="top"><a href="#content"><img src="docs/assets/cover-content.webp" alt="The last shot of a game trailer, with the title Ridge Runner"></a><br><a href="#content"><b>Content</b></a><br>Pictures, videos and music</td>
</tr>
</table>

<sub>These are test projects. Claude wrote them, partly outside Cairvio, and took them through Cairvio's steps. The game's rocks, ground and plants are free scans from [Poly Haven](https://polyhaven.com).</sub>

## Apps and software

You say what your app should do. The agent plans it, builds it and checks it. You see what changed, and you say yes.

![The dinner app at work: it knows there is spinach at home, plans seven dinners, shows a recipe and puts what is missing on the list on a phone.](docs/assets/dinners.webp)

<sub>The dinner app plans a week from what you have at home, and adds up the shopping list.</sub>

- **Point at what is wrong.** Click a part of your running app and say what should change.
- **See the proof.** Each promise in the plan shows what backs it up, or that nobody tried it yet.
- **See it before it is built.** Get three versions of a screen, and pick one.

**[Make an app](docs/APPS.md)**

## Games

You play your game beside the talk, and change it while you play.

<img src="docs/assets/ridge-drive.webp" width="100%" alt="A red buggy drives up a mountain road, passes a fuel stop, jumps and rolls over.">

<sub>Ridge Runner, a 3D game in Godot. These are shots of the game itself, from its trailer.</sub>

- **Change how it feels.** Pull a slider for speed, jumping or gravity.
- **Let an AI play it.** It tells you what is broken, unclear or too hard.
- **Go back to where it went wrong.** Cairvio keeps the last three minutes you played.

This works for games in the browser and in Godot. For Blender, Unity and Unreal there are free tools, and [the games page](docs/GAMES.md#work-with-the-real-programs) says which were tried.

**[Make a game](docs/GAMES.md)**

## Content

You describe what you want in the Studio. You get three versions, pick one, and change any part of it.

![The trailer of Ridge Runner in the Studio, on a timeline with shots, titles, guitar, bass, drums and sounds.](docs/assets/ridge-trailer.webp)

<sub>The trailer of Ridge Runner. Its music, titles and cut were made in the Studio. The shots of the game were filmed with a separate tool.</sub>

- **Pictures:** posts, stories and banners in the style of your app.
- **Videos:** drawn shots or your own films, with titles, music and sound.
- **Music:** made from notes, so nothing has to be licensed.

The free tool **Shorts and ads** films your web app and makes a short, tall video of it, with three openings to choose from. [How it works](docs/CONTENT.md#film-your-own-app).

**[Make content](docs/CONTENT.md)**

## You decide

- **Apps and games:** the plan, the commit and the push each wait for your yes.
- **Content:** nothing goes into your project until you choose a version and use it.

## Try it

Practice mode needs no account and touches none of your projects. You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/victorwillem2023/cairvio.git
cd cairvio/app
npm install
npm run demo
```

## Use it for real

You need [Claude Code](https://claude.com/claude-code) or [Codex](https://openai.com/codex), signed in. The work counts towards your own plan there. The Studio and the AI that plays your game need Claude Code.

Download the latest release from [GitHub Releases](https://github.com/victorwillem2023/cairvio/releases):

- **Windows:** download and run `Cairvio-Setup-6.11.0.exe` (installs the window and the `cairvio` command; see [Windows](docs/WINDOW.md#install-it-on-windows)).
- **Mac:** download `Cairvio-mac-arm64.dmg` (Apple chip) or `Cairvio-mac-x64.dmg` (Intel) (see [Mac](docs/WINDOW.md#install-it-on-a-mac)).
- **CLI only (Windows, Mac or Linux):** download `cairvio-6.11.0.tgz`, then run `npm install --global ./cairvio-6.11.0.tgz` and `cairvio setup`.

Or build from source in the folder of this repository:

1. Install the `cairvio` command:

   ```sh
   npm run pack:cairvio
   npm install --global ./dist-cairvio/cairvio-6.11.0.tgz
   cairvio setup
   ```

2. Open the window from the `app` folder. On Windows, double-click `Cairvio.cmd`. On Mac and Linux, run `npm install` and then `npm start`.
3. Open a project, or start a new one.

Cairvio is mostly used and tested on Windows, so expect rough edges on Mac and Linux. You can also build an installer yourself for [Windows](docs/WINDOW.md#install-it-on-windows) or a [Mac](docs/WINDOW.md#install-it-on-a-mac).

<details>
<summary>What you see after the first setup</summary>

```text
        ▗▄██▙
        ▝▀▀▀▘
      ▗▄███▓▓▙▄        ▄█████▄    ▄██▄    ██  ██████▄  ██▖    ▗██ ██   ▄█████▄
      ▝▀▀▀▀▀▀▀▘       ██▀   ▀▀   ▟█▘▝█▙   ██  ██   ██  ▝█▙    ▟█▘ ██  ██▀   ▀██
     ▗▄▄▄▄▄▄▄▄▖       ██        ▗██▄▄██▖  ██  ██████▀   ▝█▙  ▟█▘  ██  ██     ██
    ▟█████▓▓▓▓▓▓▙     ██▄   ▄▄  ▟█▀▀▀▀█▙  ██  ██  ▀█▄    ▝█▙▟█▘   ██  ██▄   ▄██
     ▝▀▀▀▀▀▀▀▀▀▘       ▀█████▀ ▗█▛    ▜█▖ ██  ██   ▀█▄    ▝██▘    ██   ▀█████▀
    ▄▄▄▄▄▄▄▄▄▄▄▄▄
  ▗██████▓▓▓▓▓▓▓▓▓▖   Scripts check. The AI judges. You decide.
   ▝▀▀▀▀▀▀▀▀▀▀▀▀▀▘

  Cairvio v6.11.0
  ✓ Installation complete

  Where to next?

  cairvio init     Set up a project
  cairvio new      Scaffold a new project
  cairvio help     Explore commands
```

</details>

## Find your way

| You want to | Read |
| --- | --- |
| Make something | [Apps](docs/APPS.md), [Games](docs/GAMES.md), [Content](docs/CONTENT.md) |
| Know the window | [The window](docs/WINDOW.md) |
| Work from the terminal | [Your first change](docs/CAIRVIO-GUIDE.md#your-first-change), [Commands and skills](docs/FEATURES.md) |
| Change how it works | [Settings](GUIDE.md), [Extras](docs/EXTRAS.md) |
| Solve a problem | [Install and fix](docs/CAIRVIO-GUIDE.md#when-something-goes-wrong), [open an issue](https://github.com/victorwillem2023/cairvio/issues) |
| See what is new | [Changelog](CHANGELOG.md) |

## Good to know

- **Cairvio guides an agent, it doesn't lock it in.** An agent is still a program on your computer, so keep its own permissions on.
- **Your work stays yours.** The code is in your repository. Your agent sends to its own service what it always sends.
- **It changes quickly.** One person makes Cairvio, and new versions come often.

[MIT licence](LICENSE)
