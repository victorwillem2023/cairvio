# Use the Cairvio window

[Start](../README.md) · [What it can do](FEATURES.md) · [Settings](../GUIDE.md) · [Install and fix](CAIRVIO-GUIDE.md)

This guide takes you from opening Cairvio to your first finished card, and then shows what else the window can do. How the window itself is built stands in [the notes for developers](../app/README.md).

## Open it

| You want to | Do this in the `app` folder |
| --- | --- |
| Look around first, with nothing real | `npm install`, then `npm run demo` |
| Use it on Windows | [Install the command](CAIRVIO-GUIDE.md#install-the-command) once, then double-click `Cairvio.cmd` |
| Use it on Mac or Linux | [Install the command](CAIRVIO-GUIDE.md#install-the-command) once, then `npm install` and `npm start` |

The window uses the `cairvio` command to set up your projects. Without it, the window opens but can't add Cairvio to a project or start a new one.

The first start fetches what it needs and takes a few minutes. Cairvio uses the sign-in that Claude Code or Codex already has on your computer.

### Install it on Windows

`npm install` and `npm run exe` in the `app` folder make `dist/Cairvio-Setup.exe`. Double-click it to put Cairvio on your desktop and in the start menu. It also brings the `cairvio` command, and it asks before it fetches Git or Node.js when those are missing. Windows may warn you, because the file has no paid signature. A newer one goes over the old one, and your projects and sessions stay.

## Open a project

Cairvio lists the projects it finds on your computer, and "Choose a folder" opens any other. In a project that doesn't use Cairvio yet, it first shows what it would add. You press once, and it adds that as one commit.

"Start a new one" asks a few questions first: such as what you want to make and who uses it. Nothing is made until you say yes to the answers. Then you get the folder, a first screen in three looks and the first cards.

Each project opens on its own page, with what to go on with and what you made last.

## Your first card

![A card goes from the board to a plan, a build, checks, proof and a yes.](assets/app-card.webp)

1. **Pick a card.** "What's next" shows the board, with the best one to start on top. No card for it yet? Say what you want in the box at the bottom.
2. **Read the plan.** It says in a few lines what you will get. Change a point, ask for three ways it can look, or press "Yes, go ahead". If the plan forgot something you asked, Cairvio says so.
3. **Let it build.** The agent works in a folder of its own, so your project stays as it was. You can ask something or send a correction in the meantime. It stops for a question when a step needs your yes.
4. **Try it.** Your app opens beside the talk. The line on top shows where the work stands and what still needs you.
5. **Look at the proof.** Each promise from the plan shows what backs it up. When the code does something else than you asked, you choose which one is right.
6. **Say yes.** "Done, commit it" keeps the work on your computer. "Push it" sends it to GitHub, if your project has a place there. Those are two separate yeses.

## Say what should change

![Pointing at a part of the running app and saying what should change.](assets/app-point.webp)

- **Point** lets you click a part of your running app. **Draw** lets you circle something or write on top of it. Your words go along with a picture and the exact spot.
- **Browser** and **Phone** show your app in both sizes. **On your phone** gives a code to scan, so the app opens on your own phone on the same Wi-Fi. Anyone who can listen in on that Wi-Fi could read along, so use it at home and press Stop when you are done.
- **Add a picture or a file** with the plus beside the box. From there your phone can also hand in scans and photos.
- **Stop** ends what the agent is doing. Nothing starts again until you say something.

## The Studio

![Three versions of a screen, one of them picked and changed.](assets/app-studio.webp)

Describe what you want to see. You get three versions; click the one you like best to go on with it. Then click a part to change its words, colour or size yourself, or write what should be different. "Make it like this" lets you add an example.

It makes screens, posts, stories, banners, 3D scenes, pixel characters, videos and music. Drawings stay out of your project until you press "Build this".

## The other pages

| Page | What you find there |
| --- | --- |
| Ideas (on What's next) | A place to drop thoughts, let Cairvio think along and turn one into cards. |
| How it works | The ideas in your app, drawn. |
| Architecture | The parts of your code and what uses what, measured from the code, with the rules between them. |
| Docs | Your project's pages, and which ones the code has moved past. |
| Collection | Everything you made, and the parts you keep to use again in other apps. |
| How it goes | How the project is doing, and what Cairvio learned from your corrections. |
| What it may do | What your app reaches, what it may, and its limits. |
| Scripts | Scripts an agent made that you saved to use again. |

Search (Ctrl K) finds every page, session and task.

## Games

A game gets more beside it. You can pull the last minutes back to where it went wrong, change how it feels with sliders, and let an AI play it and report what is broken or too hard. This works for games that run in a browser, and for Godot games. Cairvio also brings [free tools](FEATURES.md#free-tools-for-games) for Blender, Godot, Unity, Unreal, levels and music.

## Choose your agents

Settings, Agents has one list for who makes the plan, designs, builds, reviews and does small jobs. Pick a ready list that fits your subscriptions, or choose each one yourself. With both Claude and Codex on your computer, one can check what the other built.

By default the agent works on without asking for each step, and what looks dangerous waits for you or is refused. You can switch it to asking before each step in Settings.

## Close, find back and throw away

- **Close a session** with the cross beside it. Its work and its talk stay, and you find it under "Closed". A finished one closes by itself after ten minutes, but never when it has work that isn't committed.
- **Throw a project away** from the menu with your projects. You can bring it back from the bin for thirty days.
- **Back up** what git doesn't keep under Settings, Backup. Keep that folder to yourself, because it can hold keys.

Something not working? See [install and fix](CAIRVIO-GUIDE.md#when-something-goes-wrong).
