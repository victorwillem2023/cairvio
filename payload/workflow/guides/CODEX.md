# Use Cairvio with Codex

Open your repository in Codex and ask it to run `cairvio skill show setup` and follow the instructions with you. If the command is missing, verify that the Codex terminal has Node 24+ and can run `cairvio --version`.

## Connect a project

- New to Cairvio? Run `cairvio init --agents codex --dry-run` in the Git root. Review the files, then repeat without `--dry-run`.
- Already initialized? Run `cairvio config show --scope project`. If `codex` is missing from `agents`, add it to the array in `cairvio.json` while keeping other agents. Preview `cairvio sync --dry-run` before applying `cairvio sync`.
- Inspect the managed instructions and `.codex/hooks.json`. Run `cairvio doctor`. Review the hooks in Codex before trusting them. Keep your normal sandbox and approval settings.

## Add personal shortcuts

Preview `cairvio skill install --user --agents codex --dry-run`. Remove `--dry-run` to install. Start a fresh session in the project and try `$setup`. If the shortcut is missing, use the direct request above.

## Try a task

Ask “What does `cairvio gate --list` select for my current changes, and what should I check manually?” Review the answer before asking for edits. Give commit and push instructions separately.
