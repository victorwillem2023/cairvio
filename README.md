![Cairvio. Scripts check. The AI judges. You decide.](docs/assets/cairvio-banner.jpg)

# Cairvio

Cairvio helps you work with a coding agent in a Git repository. It records how to test the project, gives each task its own working folder, tracks local plan history and product decisions privately, and runs checks before you bring changes back to `main`.

[Feature guide](docs/FEATURES.md) · [Configuration](GUIDE.md) · [Installation and troubleshooting](docs/CAIRVIO-GUIDE.md) · [Release history](CHANGELOG.md)

## Already have Cairvio in your repo?

Open the folder containing `cairvio.json`. **Skip installation and init.** Paste this into your coding agent to get a tour, even on an older install.

> Walk me through Cairvio in this repo. Run `cairvio status`, `cairvio doctor`, `cairvio config show --scope project` and `cairvio levels`. Explain which checks will run and which agents are connected. Compare the test commands with the project scripts. Ask one question at a time about what I want to change. Show me the exact changes before writing anything. Leave owner settings to me. Finish with one example task.

With the updated [setup skill](payload/.claude/skills/setup/SKILL.md), you can just ask **“Run `cairvio skill show setup` and follow it with me.”** If your agent has the shortcut, use `/setup` in chat. The terminal command `cairvio setup` prepares the runtime on your machine.

Prefer the terminal? Start here.

```sh
cairvio status
cairvio doctor
cairvio config show --scope project
```

Look for `Doctor checks passed.` Then check that `commands.test` and `commands.typecheck` match the commands you normally run. If they do, you can start working with the defaults. [Change a setting](GUIDE.md) or [troubleshoot a failed check](docs/CAIRVIO-GUIDE.md#troubleshooting).

## First time here?

You need Git and Node.js 24 or newer. To install from this source checkout, run these commands at the root of **this** repository.

```sh
npm run pack:cairvio
npm install --global ./dist-cairvio/cairvio-6.7.0.tgz
cairvio setup
```

Now open **your own Git repository**. If it has no `cairvio.json`, set it up. Cairvio looks at what you use today and asks three things: where your cards live, which agents you work with and where the checks run. Press Enter to take its suggestion.

```sh
cairvio init --found   # what it finds; changes nothing
cairvio init
cairvio doctor
```

To start an empty app instead, run `cairvio new my-app --lang typescript --agents codex`. [More installation options and agent shortcuts](docs/CAIRVIO-GUIDE.md).

<details>
<summary>What the first successful terminal setup looks like</summary>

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

## Try one small change

![Choose a change, open a task folder, build and check, try it yourself, then check before merging.](docs/assets/cairvio-task.svg)

From the main working folder on `main`, with the Cairvio settings committed, run `cairvio work fix-empty-state`. Open the **folder it prints** in your agent. Install your project's dependencies there if needed.

> Find where we render an empty list. Suggest clearer text, show me the smallest change and tell me how to check it. Wait for me before committing.

Review the result in that folder. Run `cairvio gate --list` to preview affected tests and `cairvio gate --all` to run the full checks. Once you approve and commit the change, `cairvio ship --check` checks whether the branch can be fast-forwarded. You choose when to merge and push.

Run `cairvio help` for available commands or `cairvio session --list` to find your working folders.

## Explore Cairvio

- [Choose an agent skill](docs/FEATURES.md#agent-skills) for planning, building, reviewing or debugging.
- [Understand checks and review](docs/FEATURES.md#checks-and-review) before you merge a change.
- [Track plan history and decisions](docs/FEATURES.md#local-plan-history-and-decisions) offline across sessions and worktrees.
- [Compare the optional modules](docs/FEATURES.md#optional-modules) for UI, testing, security and deployment.
