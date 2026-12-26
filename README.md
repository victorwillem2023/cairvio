![Cairvio logo and wordmark: Scripts check. The AI judges. You decide.](docs/assets/cairvio-banner.jpg)

# Cairvio

A window and terminal command around your coding agent (Claude Code, Codex, OpenCode, Antigravity or Pi). You see the plan, live result and proof, and you decide.

**Version:** `6.12.0` · **Needs:** [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 24+ (mostly tested on Windows).

## Install

**Practice mode** (no account, touches no projects):

```sh
git clone https://github.com/victorwillem2023/cairvio.git
cd cairvio/app
npm install
npm run demo
```

**On your projects** (sign in to [Claude Code](https://claude.com/claude-code) or [Codex](https://openai.com/codex); Studio and AI game player need Claude Code).

Download the latest release from [GitHub Releases](https://github.com/victorwillem2023/cairvio/releases):

- **Windows:** download and run `Cairvio-Setup-6.12.0.exe` (installs the window and the `cairvio` command; see [Windows](docs/WINDOW.md#install-it-on-windows)).
- **Mac:** download `Cairvio-mac-arm64.dmg` (Apple chip) or `Cairvio-mac-x64.dmg` (Intel) (see [Mac](docs/WINDOW.md#install-it-on-a-mac)).
- **CLI only (Windows, Mac or Linux):** download `cairvio-6.12.0.tgz`, then run `npm install --global ./cairvio-6.12.0.tgz` and `cairvio setup`.

Or build from source in `cairvio`:

```sh
npm run pack:cairvio
npm install --global ./dist-cairvio/cairvio-6.12.0.tgz
cairvio setup
```

Open `app/Cairvio.cmd` on Windows, or run `npm install` and `npm start` in `app` on Mac and Linux.

<details>
<summary>What you see after setup</summary>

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

  Cairvio v6.12.0
  ✓ Installation complete

  Where to next?

  cairvio init     Set up a project
  cairvio new      Scaffold a new project
  cairvio help     Explore commands
```

</details>

## From idea to finished work

![Animated walkthrough of Cairvio 6.12: What's next board, reviewing the plan before building, safety pause, and checking the proof before saying Save it.](docs/assets/app-walkthrough.webp)

### 1. Shape the idea and map the project

Throw ideas on a wall with agents sketching along, map your parts and brand, or start from one sentence with a plain-English setup summary and stack advice.

![Cairvio project part map showing project parts grouped and connected.](docs/assets/app-parts.webp)

### 2. Design before you build

Describe a screen, picture, video, sprite, 3D scene or music in the Studio, pick from three takes, paint 3D materials, or raise a 2D drawing into 3D before code changes.

![Cairvio Studio music timeline with three versions at the top, six instrument and sound tracks, and a prompt box to change one part.](docs/assets/app-music.webp)

### 3. Plan and pick what is next

See which card to start next, edit the plan before building, follow inline issue and file links, and work in separate folders with automatic branch protection while `main` stays untouched.

![Cairvio What's next board showing Next, Working on it, Waiting for your check and Blocked cards, a goal bar, code health warnings and package updates.](docs/assets/app-board.webp)

### 4. Change it while it runs — or talk to Cairvio

Run your app or game beside the chat to point, draw, try a look, view on your phone, tune sliders, or let AI and real people play. Talk to Cairvio by **Voice** (with a local speech model or your phone as the mic, including connected tools), and see who is working along on every project page or in external apps like Blender and Godot.

![Pointing at part of a running app beside the chat in Cairvio.](docs/assets/dinners-point.webp)

### 5. See the proof, then say yes

Each promise shows what backs it, checks and a fresh agent review the work, Safety controls stay one click away, and saving, discarding or pushing waits for your yes.

![Cairvio Proof panel showing the steps from Plan to Your yes, each promise with its proof, and an unasked change with Keep it and Undo it buttons.](docs/assets/app-proof.webp)

### 6. Keep it in shape and add tools

See how parts connect and hold rules between them, reuse parts, pick models per step, carry boards across computers, and add free tools for Godot, Blender, Unity, Unreal, LÖVE, Reaper, FL Studio, Jira, Linear or Steam.

![Cairvio Architecture view showing code parts, lines between them, a timeline slider, and rules between parts with Try to break it buttons.](docs/assets/app-architecture.webp)

## Read more

[The window](docs/WINDOW.md) · [Apps](docs/APPS.md) · [Games](docs/GAMES.md) · [Content](docs/CONTENT.md) · [Commands](docs/FEATURES.md) · [Settings](GUIDE.md) · [Extras](docs/EXTRAS.md) · [Install and fix](docs/CAIRVIO-GUIDE.md) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/victorwillem2023/cairvio/issues) · [MIT licence](LICENSE)

Cairvio guides an agent rather than locking it in; keep your agent's own permissions on. Your code stays in your repository.
