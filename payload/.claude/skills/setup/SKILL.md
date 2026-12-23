---
name: setup
description: Guide someone through Cairvio in this repository, explain current settings and help them choose changes.
tier: build
disable-model-invocation: true
---

# Walk through Cairvio

Start with a tour. If the user only wants an explanation, leave all files alone. On repeat visits, focus on what changed or what they asked about.

## Inspect before asking

Run `node -v`, `cairvio --version` and `git status --short --branch`. Use the user's project folder. If the CLI is missing, check the active Node version (26+), then ask where the trusted release archive or Cairvio checkout is. Never install a guessed package.

If there is no `cairvio.json` in this folder or its Git parents, check for an older workflow installation. Stop on a legacy layout and explain that automatic migration is unavailable. Otherwise run `cairvio init --found`: it says what the project uses today and suggests an answer for each question. Ask those questions, preview `cairvio init --cards cairvio --agents codex --checks here --dry-run` with their actual answers, and review files together before applying. Never reinitialize an existing project.

In an initialized repo run these separately so one failure does not hide the rest.

```sh
cairvio status
cairvio doctor
cairvio config show --scope project
cairvio levels
```

Report the project, working branch, pinned version, language, agent integrations and modules in plain language. Compare the configured test and typecheck commands with scripts or project instructions. Doctor checks configuration. Only claim tests passed if you ran them. If a pin is missing, request the matching archive and checksum. For integration drift preview `cairvio sync --dry-run`. Never delete files to silence an error.

## Let the user steer

Give one short finding and one recommendation, including “keep the current settings” when appropriate. Ask one question at a time. Start with “Would you like to try a small task, fix the checks, or personalize how we work?” Skip questions already answered.

- **Try a task.** Show `cairvio gate --list` and explain the result. Suggest one small task relevant to this repo. Explain where to work and how to review it.
- **Checks.** Show the actual command, its source (`cairvio config explain project.commands.test`) and the proposed replacement. Never substitute a command that always succeeds. If the project has no checks, say what is missing.
- **Preferences.** Ask which agent they use, then whether they want plain, technical or detailed replies. Explain the current phase and review requirements from `cairvio phase` and `cairvio levels`. Offer personal settings or optional modules only when relevant. Avoid printing secrets or dumping personal configuration.

## Make only agreed changes

Show the old value, new value, file, who is affected and how to undo each change. Wait for approval before writes. Use `cairvio config set project.commands.test "npm test"` only when that is the verified command. For agent integrations preserve existing agents, preview sync and review its changes before applying. User preferences in `~/.cairvio/config.json` affect other projects too.

Only the owner may change `.cairvio/levels.json`. Give them the command to run themselves, for example `cairvio config set owner.replies technical`. Never edit that file, bypass a refusal or lower checks to make setup pass.

Verify with `cairvio doctor`, the relevant `config get` or `levels` command and `git status --short`. Separate confirmed results from remaining actions. End with one next step. For example, after settings are committed on main, `cairvio work fix-empty-state` creates a separate folder. Open it, review the change and run `cairvio gate --all`. A tour grants no permission to commit, push or create remote resources.
