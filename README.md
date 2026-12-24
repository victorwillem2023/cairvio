![Cairvio. Scripts check. The AI judges. You decide.](docs/assets/cairvio-banner.jpg)

# Cairvio

**Make apps, games and content with a coding agent, and stay the one who decides.** Cairvio is a window around the agent you already use, such as Claude Code or Codex.

## What do you want to make?

<table>
<tr>
<td width="33%" valign="top"><a href="#apps-and-software"><img src="docs/assets/cover-apps.webp" alt="An app that shows routes on a map"></a><br><a href="#apps-and-software"><b>Apps and software</b></a><br>Websites, tools and programs</td>
<td width="33%" valign="top"><a href="#games"><img src="docs/assets/cover-games.webp" alt="A small game in which you jump over a gap"></a><br><a href="#games"><b>Games</b></a><br>In the browser or in Godot</td>
<td width="33%" valign="top"><a href="#content"><img src="docs/assets/cover-content.webp" alt="A shot from a short film about a morning ride"></a><br><a href="#content"><b>Content</b></a><br>Pictures, videos and music</td>
</tr>
</table>

<sub>All pictures come from the real window of Cairvio 6.7.0 in practice mode. The projects and the agent's answers are made up, and waiting is shortened. With a real agent, a card takes minutes.</sub>

## Apps and software

You pick a card. The agent plans it, builds it and checks it. You see what changed, and you say yes.

![A card goes from the board to a plan, a build, checks, proof and a yes, with the app open beside the talk.](docs/assets/app-card.webp)

- **Point at what is wrong.** Click a part of your running app and say what should change.
- **See the proof.** Each promise in the plan shows what backs it up, or that nobody tried it yet.
- **See it before it is built.** Get three versions of a screen, and pick one.

**[Make an app](docs/APPS.md)**

## Games

You play your game beside the talk, and change it while you play.

![Playing a small game, making it lighter with a slider, and letting an AI play it and say what is too hard.](docs/assets/app-game.webp)

- **Change how it feels.** Pull a slider for speed, jumping or gravity.
- **Let an AI play it.** It tells you what is broken, unclear or too hard.
- **Go back to where it went wrong.** Cairvio keeps the last three minutes you played.

This works for games in the browser and in Godot. For Blender, Unity and Unreal there are free tools, and [the games page](docs/GAMES.md#work-with-the-real-programs) says which were tried.

**[Make a game](docs/GAMES.md)**

## Content

You describe what you want in the Studio. You get three versions, pick one, and change any part of it.

![Asking for a short film, picking one of three, and playing it on a timeline with pictures, titles and music.](docs/assets/app-video.webp)

- **Pictures:** posts, stories and banners in the style of your app.
- **Videos:** drawn shots with titles, music and sound, saved as a video file.
- **Music:** made from notes, so nothing has to be licensed.

A plugin for Shorts, trailers and ads is planned. It isn't in 6.7.0.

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

1. Install the `cairvio` command, in the folder of this repository:

   ```sh
   npm run pack:cairvio
   npm install --global ./dist-cairvio/cairvio-6.7.0.tgz
   cairvio setup
   ```

2. Open the window from the `app` folder. On Windows, double-click `Cairvio.cmd`. On Mac and Linux, run `npm install` and then `npm start`.
3. Open a project, or start a new one.

Cairvio is mostly used and tested on Windows, so expect rough edges on Mac and Linux. There is no installer to download yet, but you can [make one yourself](docs/WINDOW.md#install-it-on-windows).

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

  Cairvio v6.7.0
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
