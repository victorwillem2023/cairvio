![Cairvio. Scripts check. The AI judges. You decide.](docs/assets/cairvio-banner.jpg)

# Cairvio

**Build apps and games with a coding agent, and stay the one who decides.** Cairvio is a window around the agent you already use, such as Claude Code or Codex. You pick a card, the agent makes a plan and builds it in a folder of its own, and Cairvio shows you what changed, what was checked and what nobody has tried yet. The plan, the commit and the push each wait for your yes.

[Try it](#try-it-in-practice-mode) · [Use the window](docs/WINDOW.md) · [Commands and skills](docs/FEATURES.md) · [Extras](docs/EXTRAS.md) · [Settings](GUIDE.md) · [Install and fix](docs/CAIRVIO-GUIDE.md) · [What's new](CHANGELOG.md)

![A card goes from the board to a plan, a build, checks, proof and a yes, with the app open beside the talk.](docs/assets/app-card.webp)

<sub>All pictures here come from the real window of Cairvio 6.7.0 in its practice mode: the project, the agent's answers and its drawings are made up, and the waiting is shortened. With a real agent, a card takes minutes, not seconds.</sub>

## What you get

### You see where the work stands

The board shows what to do next and why. Inside a card, one line shows every step from the plan to your yes, where it stands still, and the button that solves it.

![The board of a project, with the card to start with, what is being worked on, what waits for a check and what is blocked.](docs/assets/app-board.webp)

### "It works" comes with proof

Cairvio turns the plan into a list of promises and shows what backs up each one: a replay, a test, an example, or only the code. If nobody has tried something yet, it says so. If something changed that you never asked for, you hear that too, and you keep it or undo it.

![A list of promises with what shows each one, and a table of what the app did before and does now.](docs/assets/app-proof.webp)

### Point at what is wrong

Your app runs beside the talk. Click a part of it, or draw on it, and say what should change. The agent gets a picture and the exact spot, so you don't have to describe where it is.

![Pointing at a route in the running app, typing "Make these bigger", and the list getting bigger.](docs/assets/app-point.webp)

### See it before it is built

In the Studio you describe a screen and get three versions, on a computer and on a phone. Pick one, click a part and change it yourself or say what should be different. Nothing in your project changes until you press "Build this".

![Three versions of a screen appear, one is picked, and its button is made orange.](docs/assets/app-studio.webp)

The Studio also makes posts, banners, 3D scenes, pixel characters, short videos and music.

![Three versions of a pixel character with a lantern, each with its walking pictures.](docs/assets/app-sprites.webp)

### Your code stays in shape

The architecture page is measured from your code. It shows the parts, what uses what, and what is new this month, and it keeps the rules you set between them.

![The parts of an app and the lines between them, with the rules the parts keep.](docs/assets/app-architecture.webp)

## Try it in practice mode

Practice mode has a made-up project and a made-up agent. You need no account, it uses nothing of your plan, and it touches none of your projects. You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/victorwillem2023/cairvio.git
cd cairvio/app
npm install
npm run demo
```

Press **Start** on the first card and follow it to the end.

## Use it for real

You need [Claude Code](https://claude.com/claude-code) or [Codex](https://openai.com/codex), signed in on your computer. The agent's work counts towards your own plan there.

First put the `cairvio` command on your computer, because the window uses it to set up your projects. Run this in the folder of this repository:

```sh
npm run pack:cairvio
npm install --global ./dist-cairvio/cairvio-6.7.0.tgz
cairvio setup
```

Then open the window:

- **Windows:** double-click `Cairvio.cmd` in the `app` folder. The first start fetches what it needs and takes a few minutes. There is no installer to download yet, but you can [make one yourself](docs/WINDOW.md#install-it-on-windows).
- **Mac and Linux:** run `npm install` and then `npm start` in the `app` folder. Cairvio is mostly used and tested on Windows, so expect rough edges here.

Then open a project you have, or start a new one with a few questions. [How to use the window](docs/WINDOW.md) takes you through a first card.

## Only the command line

You can also use Cairvio without the window, from the terminal and in the chat of your own agent. It works with Claude Code, Codex, OpenCode, Antigravity and Pi, [each with its own limits](docs/FEATURES.md#agents). Install the `cairvio` command [as above](#use-it-for-real), and then go to your own project:

```sh
cairvio init --found   # shows what it finds and changes nothing
cairvio init           # asks a few questions, such as which agents you use
cairvio doctor         # says whether everything is in place
```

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

Is there a `cairvio.json` in your project already? Then skip `init`, and ask your agent: **"Run `cairvio skill show setup` and follow it with me."** [Your first change from the terminal](docs/CAIRVIO-GUIDE.md#your-first-change) shows the rest.

## Good to know

- **It guides an agent, it doesn't lock it in.** The stop points hold back a commit or a push until you say yes, but an agent is still a program on your computer. Keep its own permissions on.
- **Your work stays where it is.** The code is in your repository and your cards are on this computer or on GitHub, whichever you choose. Your agent sends to its own service what it always sends.
- **It changes quickly.** One person makes Cairvio, and new versions come often. The [changelog](CHANGELOG.md) says what may stop you after an update.

Something wrong or missing? [Open an issue](https://github.com/victorwillem2023/cairvio/issues).

## Licence

[MIT](LICENSE)
