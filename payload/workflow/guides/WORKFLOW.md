# How to work with Cairvio

Open the folder containing `cairvio.json`. Ask your agent to run `cairvio skill show setup` and walk you through the result. For a tour without edits, say “Explain my settings and tell me what I can leave alone.”

## Check the project

Run `cairvio status` to see your version, branch and working folder. Run `cairvio doctor` to check setup. Inspect `cairvio config show --scope project` and make sure `commands.test` and `commands.typecheck` actually work with this project's dependencies. (No types at all: no `typecheck`, and the gate says it is off.)

Use `cairvio config explain project.commands.test` to trace a setting. For a project with an npm test script, `cairvio config set project.commands.test "npm test"` changes it immediately. Review `git diff -- cairvio.json`.

Personal preferences live in `~/.cairvio/config.json`. The project owner sets check levels, phase and reply detail in `.cairvio/levels.json`. Run `cairvio levels` for active rules or `cairvio levels --replies` for reply detail.

## Work on one task

1. Agree on the result. For example, “Show a helpful message when the list is empty. Explain how you will test it.”
2. From the main working folder on `main`, with settings committed, run `cairvio work empty-list`. Open the printed folder in your agent. Install project dependencies there if needed. If you already have a task folder, use `cairvio session --list` to find it.
3. Review the proposed edits. Ask for the smallest change that meets the goal and a test that would catch the original problem.
4. Inspect `git diff` and `git status --short`. Run `cairvio gate --list` to preview affected tests and `cairvio gate --all` to run the full checks. Check the user-visible result yourself.
5. When satisfied, approve the commit. In the committed task folder run `cairvio ship --check` to check readiness for a local fast-forward. Merging and pushing are separate decisions.

## Find help

| Goal | Command |
| --- | --- |
| See the available CLI commands | `cairvio help` |
| Find agent instructions | `cairvio skill list` |
| Read a review workflow | `cairvio skill show review` |
| Find reference guides | `cairvio skill guides` |
| Connect Codex | `cairvio skill guide CODEX` |
| Check integrations without changing files | `cairvio sync --check` |
| Preview repairs | `cairvio sync --dry-run` |
| See optional modules | `cairvio module list` |

If a skill suggests a missing script, check `cairvio help` and the project's own scripts before proceeding. A project with a pinned runtime can use different commands from an older checkout.
