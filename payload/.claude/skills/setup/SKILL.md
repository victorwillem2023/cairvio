---
name: setup
description: Guide someone through Cairvio in this repository, explain current settings and help them choose changes.
tier: build
disable-model-invocation: true
---

# Walk through Cairvio

Start with a tour. If the user only wants an explanation, leave all files alone. On repeat visits, focus on what changed or what they asked about.

## Inspect before asking

Run `node -v`, `cairvio --version` and `git status --short --branch` in the user's project folder. If the CLI is missing, check Node (26+), then ask where the trusted release archive or Cairvio checkout is. Never install a guessed package.

If no `cairvio.json` exists here or in Git parents, check for a legacy workflow layout; stop on legacy and explain automatic migration is unavailable. Otherwise run `cairvio init --found`, ask its questions, preview `cairvio init --cards cairvio --agents codex --checks here --dry-run` with their answers, and review files before applying. Never reinitialize an existing project.

In an initialized repo run these separately so one failure does not hide the rest.

```sh
cairvio status
cairvio doctor
cairvio config show --scope project
cairvio levels
cairvio protect --check
```

Report the project, branch, pinned version, language, agent integrations, branch protection and modules in plain language. Compare configured test and typecheck commands with scripts or docs. Doctor checks config only; never claim tests passed without running them. If a pin is missing, ask for its archive and checksum. For integration drift preview `cairvio sync --dry-run`. Never delete files to silence an error.

## Let the user steer

Give one short finding and one recommendation, including “keep the current settings” when appropriate. Ask one question at a time. Start with “Would you like to try a small task, fix the checks, protect your main branch, or personalize how we work?” Skip questions already answered.

- **Try a task.** Show `cairvio gate --list` and explain it. Suggest one small task for this repo, where to work and how to review it.
- **Checks.** Show the actual command, its source (`cairvio config explain project.commands.test`) and any replacement. Never use a command that always passes. If no checks exist, say what is missing.
- **Branch protection.** If `cairvio protect --check` shows the default branch is unprotected locally or on GitHub, explain `cairvio protect` blocks force-pushes and deletion (without overwriting custom hooks) and offer to run it on approval.
- **Preferences.** Ask which agent and reply style (`plain`, `technical`, `detailed`) they want. Explain phase and review rules from `cairvio phase` and `cairvio levels`. Offer personal settings or modules only when relevant, without printing secrets.

## Make only agreed changes

Show old value, new value, file, who is affected and how to undo each change. Wait for approval before writes. Use `cairvio config set project.commands.test "npm test"` only when verified. For integrations preserve existing agents, preview sync and review before applying. `~/.cairvio/config.json` affects other projects too.

Only the owner may change `.cairvio/levels.json`. Give them the command, e.g. `cairvio config set owner.replies technical`. Never edit that file, bypass a refusal or lower checks to make setup pass.

Verify with `cairvio doctor`, the relevant `config get` or `levels` command and `git status --short`. Separate confirmed results from remaining actions. End with one next step, e.g. after settings are committed on main, `cairvio work fix-empty-state` opens a separate folder to review and run `cairvio gate --all`. A tour grants no permission to commit, push or create remote resources.
