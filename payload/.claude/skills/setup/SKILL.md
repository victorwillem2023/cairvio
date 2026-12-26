---
name: setup
description: Guide someone through Cairvio in this repository, explain current settings and help them choose changes.
tier: build
disable-model-invocation: true
---

# Walk through Cairvio

Start with a tour. If the user only wants an explanation, leave all files alone. On repeat visits, focus on what changed or what they asked about.

## Inspect before asking

Run `node -v`, `cairvio --version` and `git status --short --branch` in the project folder. If the CLI is missing, check Node (26+), then ask where the trusted archive or checkout is. Never install a guessed package.

If there is no `cairvio.json` here or in Git parents, check for an older workflow layout; stop on legacy installs (no auto-migration). Otherwise run `cairvio init --found` to inspect and suggest answers, ask those questions, preview `cairvio init --cards cairvio --agents codex --checks here --dry-run` with their answers, and review before applying. Never reinitialize an existing project.

In an initialized repo run these separately so one failure does not hide the rest.

```sh
cairvio status
cairvio doctor
cairvio config show --scope project
cairvio levels
```

Report the project, branch, pinned version, language, agents, modules and `docs/STACK.md` (if present) in plain language. Compare configured test and typecheck commands with scripts or docs. Doctor checks configuration; only claim tests passed if you ran them. If a pin is missing, ask for the matching archive and checksum. For integration drift preview `cairvio sync --dry-run`. Never delete files to silence an error.

## Let the user steer

Give one short finding and one recommendation, including “keep the current settings” when appropriate. Ask one question at a time. Start with “Would you like to review the stack, try a small task, fix checks, or personalize how we work?” Skip questions already answered.

- **Stack.** For a new project or stack change, read `.claude/skills/setup/stack.md` (and `shown.md` when cards can be shown). Pick a sensible default, explain why and when it would change in plain words, and write agreed choices to `docs/STACK.md`.
- **Try a task.** Show `cairvio gate --list`, explain the result, suggest one small task, and explain where to work and how to review.
- **Checks.** Show the actual command, its source (`cairvio config explain project.commands.test`) and proposed replacement. Never use a command that always succeeds. If checks are missing, say so.
- **Preferences.** Ask which agent they use and whether they want plain, technical or detailed replies. Explain current phase and review rules from `cairvio phase` and `cairvio levels`. Offer personal settings or modules only when relevant. Avoid printing secrets or dumping personal config.

## Make only agreed changes

Show old value, new value, file, impact and undo steps. Wait for approval before writes. Use `cairvio config set project.commands.test "npm test"` only when verified. For agent integrations preserve existing agents, preview sync and review before applying. `~/.cairvio/config.json` affects other projects too.

Only the owner may change `.cairvio/levels.json`; give them the command to run themselves, e.g. `cairvio config set owner.replies technical`. Never edit it, bypass a refusal or lower checks.

Verify with `cairvio doctor`, the relevant `config get` or `levels` command and `git status --short`. Separate confirmed results from remaining actions, and end with one next step (e.g. after committing on main, `cairvio work fix-empty-state` and `cairvio gate --all`). A tour grants no permission to commit, push or create remote resources.
