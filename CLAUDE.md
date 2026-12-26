# Working on Cairvio

This repository is Cairvio itself: **`bin/cairvio.mjs`** + **`src/`** implement the standalone Cairvio 6.0 CLI (`npm run pack:cairvio` builds the distribution tarball).
This file is never installed (projects receive a managed `<!-- cairvio:rules -->` block in `CLAUDE.md` or `AGENTS.md` via `cairvio init`/`sync`).

## What we build, and what we leave to a real program
The owner's rule for all software Cairvio works with, such as game engines, Blender and sprite, video and music editors:
- **Built in: the quick first version.** Useful within a minute, without learning a program: describe it, pick one, point at what is wrong. When it starts to need panels full of settings, stop there.
- **In the real program: the deep work**, such as levels, bones, animation and fine pixel work. Reach it through a connection that exists (MCP), free and maintained. Build one only when it adds to what exists and works with more than one program.
- **Between them: the bridge.** What was made here opens there, and the result comes back into the project. Nobody's change by hand is overwritten: with the program open, change things through it and never in its files.

## What Cairvio shows stays true
The owner's rules (25 December 2026), for everything we build:
- **Nothing goes out of sync.** What Cairvio shows is read from the project itself each time: the code, git, the game. What has to be written down, such as a choice, is checked against the project, and Cairvio says so when the two differ. The same fact is never kept by hand in two places. What can't be checked is shown as "written down", not as true.
- **Scripts before AI.** A script finds, counts and compares; the content comes from the product itself. AI is for what a script can't do, such as clear words and a better look, and what it proposes looks like a proposal.

## Every change
- **Scripts first, checks that fit the risk**: run `npm run test:quick` (seconds) and `node scripts/text-sizes.mjs` before judging by hand. Pick the smallest reliable check for each risk; test behaviour rather than grepping prompt wording. Text agents read may not grow without a reason: `node scripts/text-sizes.mjs`
  says which grew and how to record why (`--accept <file> "<why>"`). Shorten first.
- **Cairvio's own code keeps its shape**: `node scripts/shape.mjs` (2 seconds, also in `test:quick`) fails when a file or function
  that is too big grows, or when parts get tangled further. Put the new code in a file of its own, by what it is about, or record
  why it stays (`--accept "<why>"`). After making something smaller: `--update`.
- **Cairvio and module unit tests** (`tests/kit/` and `tests/modules/`): run `npm run test:kit:repo` directly from this repo (1,050+ tests). A change to a `.ts` or `.d.mts` file: `npm run typecheck` (`scripts/typecheck.mjs`, about 15 s once its packages
  are cached) installs every module, checks runtime `.d.mts` declarations, and runs typecheck. The full self-test (`npm test`) runs all quick tests, kit tests, slow skill scenarios, and fresh Cairvio project setups.
- **Review before every commit**: `npm run review` (`scripts/kitreview.mjs`) hands the uncommitted change to a fresh agent that
  had no part in it and looks for bugs only. Fix each finding, or tell the owner in plain words why it is not one. Say what it
  found in the report, even when it found nothing.
- **A change to a figure Cairvio prints** (the change, the plan, the board, the trouble spots: `payload/workflow/tools/lib/textfigure.mjs`
  and what draws with it): run it on a sample change and read it as the owner would. Text only, at most 100 characters wide, and
  only shapes whose lines cannot cross (a row of boxes, bars, a list). Cairvio makes no page and opens nothing.
- **A change to `/anatomy`, `/review` or `/spec`**: `npm run test:quality -- <scenario>` (`scripts/qualitytest.mjs`, costs tokens;
  `--list` names them) grades what the skill answers on a planted project; a score below the "was" it prints (that scenario's last run in
  `scripts/quality-scores.jsonl`) is a finding. Before a release, run every scenario once.
- **When a new Claude model ships, or every six months**: `npm run test:quality -- --bare` (CLAUDE.md and the skills cut to their
  front matter) beside a normal run. Where the bare score holds, the text no longer buys a better answer: cut it, then check the
  cut with `--without <file>`. With it, `npm run cost -- --unused` on a project names what is carried and never used.

## A release
`npm run typecheck` is clean first: a release that fails it breaks every project's gate after the update. Two commits: the change ("What changed for the person using Cairvio", then why), then "Cairvio X.Y.Z: ..." with `CHANGELOG.md`,
`VERSION`, `app/package.json` and the version in `README.md`. An annotated tag `vX.Y.Z` on the release commit, with its subject. Push only when the
owner says so. Commit messages end with the co-author line the conversation gives.
