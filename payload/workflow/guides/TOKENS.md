# Keeping AI sessions cheap

Why the flow and the docs are shaped the way they are. An agent pays for every token it has read again on every later turn of
the same chat, so the cost of a session is mostly what it read early and carried along. Each rule below cuts one of those.
The binding rules are in `CLAUDE.md` (*Reading the code cheaply*, *Never read*); this page is the reasoning, for the owner.

## A tool before a model
A model is paid per token and can be wrong; a script is free to rerun and is the same every time. So everything that can be
checked or produced by an existing tool is: the gate (layers, sizes, names, sorted lists, secrets, versions, settings,
sign-offs), the scanners and the weekly report, Renovate's updates, the board, the file map, the access review, the setup
proof. A model is asked only for what needs judgement or writing: the plan, the code, the review, the words for the owner.
A model that is asked the same mechanical question twice is a sign a script is missing: `/lesson` turns it into a check.

## Which model for which job
| Job | Model (Claude Code / OpenCode / Antigravity) | Why |
|---|---|---|
| Hard tasks (`tier: plan` / `deep`): `/arch`, `/debug`, `/review`, `/secops`, complex or sensitive builds | Opus 5.6 (`high`) or Fable 5.2 (orchestration) / `planModel` / high effort (`pro` subagent) | a wrong design or missed flaw costs every later step; it is a small part of the tokens |
| Everyday work (`tier: build` / `primary`): `/work`, `/build`, `/spec`, `/ship`, `/setup`, `/shape`, `/advise`, `/anatomy`, `/estimate`, `/launch`, `/market`, `/retro`, `/spike`, `/ui` | Opus 5.6 (`medium`, esp. UI/visual) or Sonnet 5.6 / `model` / medium effort (`inherit` subagent) | balanced reasoning and coding without paying high-effort cost everywhere |
| Lightweight jobs (`tier: fast` / `fast`): `/next`, `/idea`, `/docs`, `/check`, `/lesson`, `/plugin`, `/tidy` | Haiku 5.5 / `cheapModel` / low effort | easy to check; a wrong answer costs a rerun |
| Searching the code | explore helper on small model / `exploreModel` / `research` + `flash` | reads a lot, decides little |
Each skill's front matter carries its `tier:` line (`plan`/`build`/`fast`); `npm run harness` turns it into the OpenCode command's model and writes `GEMINI.md` on first run (`workflow/config/models.json` is the live source of truth).

## Chats
| Rule | Why |
|---|---|
| **A new chat per build.** `/work` plans and stops at the yes; `/build <topic>` runs in a new chat. For mockups, `/ui <n>` draws and stops at the pick; `/ui <n>` again in a new chat builds it. | The spec carries everything the build needs. Without the split, the whole planning read (cards, docs, code searched for the plan, a 35-100 KB board page) is sent again on every feedback round. A small bug without a spec stays in one chat. |
| **Small and medium cards are built in the `/build` chat itself; a large one by a subagent** that reads the spec and the `CLAUDE.md` of the folders it touches. | The `/build` chat is already fresh, so a feedback round is paid once; a large card keeps the lead chat small, and its feedback goes to the same builder. |
| **Cheap helpers on a small model**: `/idea`, `/docs`, `/check` (`model: haiku` in Claude Code, the `cheapModel` in OpenCode). | They are easy to check and to rerun. The flow itself never runs on a free model: a free model that runs out mid-build stalls it. |

## What is loaded by itself
| Rule | Why |
|---|---|
| **Root `CLAUDE.md` holds only what every chat needs** (budget 20 KB, the generated lines not counted): each rule once, in full words; what only some work needs goes in a skill or a folder file. | It is read at the start of every chat, and cached after; its real cost is attention: the more rules it holds, the less each one is followed. One misread rule costs a feedback round, far more than its bytes. |
| **Folder `CLAUDE.md` files hold only their rules** (bullets, 1-4 KB). Where things are lives in `docs/code/<folder>.md`, read by `grep -n`. | A folder's `CLAUDE.md` is loaded with every file read in that folder. |
| **`/build` reads its rare cases only when needed** (`build/several.md` for several topics or work packages). | The skill text is loaded on every build. |

## Reading code and docs
| Rule | Why |
|---|---|
| **The file map is searched, never read**: `npm run map -- --find <word>` prints at most 25 lines, without imports (`--imports` adds them); `--uses <file>` lists importers. | The map of a grown project is 100 KB or more. |
| **The guide is an index plus one file per part** (`docs/GUIDE.md` + `docs/guide/*.md`); a part past about 15 KB is split by topic. | A session opens only the part a change touches. |
| **Big reference docs are read by the section** (`grep -n '^## '`): `docs/ARCHITECTURE.md`, `workflow/tools/README.md`, the design index of the ui module (by row). | Each is 15-25 KB once the project grows. |
| **Every source file opens with a one-line comment**; `head -5` before opening, `grep -n` for the function, read only that range. | The map is built from those comments, and a whole-file read is rarely needed. |
| **A never-read list** in `CLAUDE.md`: `node_modules/`, `dist/`, lock files, `.env`, data folders, generated files, recorded test output, board HTML pages. | One accidental read of a lock file or a results folder can cost more than the whole task. |

## Output
| Rule | Why |
|---|---|
| **`npm test` prints only failures and one total** (`workflow/tools/lib/quiet-reporter.mjs`); `npm run test:full` keeps a line per test. | The default reporter printed 684 KB for a passing run of about 1,300 tests. |
| **The gate is quiet when it passes** (one line per check) and names only what failed, with file and line. `cairvio gate --said <check>` prints all it said. | The agent reads the result, not a log. |
| **Small files** (the size rule: 400 lines for a new file, baselined giants may only shrink). | A change reads and rewrites less, and the gate runs fewer tests. |

## Checking what a session spent
`npm run cost` adds up what Claude Code recorded for this project and its session folders: tokens by model, by command (the
skill that answered) and by day, for the last 7 days (`-- --days 30` for longer). Money appears once `session.prices` in
`workflow/config/` has each model's prices per million tokens from the provider's price page, with `pricesChecked`
(`"2026-11"`): the kit holds no prices, they change. `/retro` shows the week's line. A command that keeps topping the list, or
an answer count far above the card's size, is where the next rule here comes from; for one chat, the agent's own cost view
(`/explain-usage` where it has one) says which reads dominated. OpenCode's sessions are not in these records.

**Did a kit update make things cost more?** `npm run cost -- --by-kit` compares one use of each command across the kit
versions the project has had, and `npm run shipped` does it per card; both need three uses under each of two versions.
`npm run cost -- --unused` names the skills and npm scripts nothing used in two weeks: text carried for nothing.
