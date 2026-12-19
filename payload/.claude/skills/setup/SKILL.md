---
name: setup
description: Set up the project for the AI workflow right after the kit is installed: interviews the owner, fills CLAUDE.md and the settings, makes the board.
tier: build
disable-model-invocation: true
---

# /setup

Turns the installed skeleton into this project's rules. It writes docs and config only, never app code, and ends with one
commit on the owner's yes. Run it again later only to fill gaps: it never overwrites a section the owner wrote.

## 1. Look before asking

Run `cairvio doctor` (or `node workflow/tools/doctor.mjs` in 5.x). Explain any FIX lines before setup. Use direct commands for script conflicts.

Read, briefly: `package.json` (scripts, dependencies), `tsconfig.json` or the equivalent, the folder tree two levels deep under
the source root (`ls`, not every file), `README.md` when there is one, and `git log --oneline | head -20`. Answer what you can
yourself: the stack; the dev, build, test and typecheck commands; the folders that look like layers.

- **A new project** (including only starter or generated code): shape the product, then choose its architecture before the first build.
- **A project that already has code**: follow `workflow/guides/TAKEOVER.md` from *1. Accept today as the starting line*. Say that
  path to the owner in three lines:
  - the folder notes describe the code as it is ("today: ...; aim: ...");
  - the baseline is its own commit, before any change;
  - the first cards are tests around the riskiest untested code, never a big clean-up.
- **A team** (`project.audience: team`, question 0): ask for the roles of `workflow/guides/TEAM.md` (who decides, who reviews),
  and write them in `CLAUDE.md`, *This project's own rules*. Propose `"flow": "pr"` with a required review.

## 2. Ask the owner

AskUserQuestion, each question with your best guess as the recommended option. An existing project: two rounds at most. Ask
only real decisions, never what the code already says.

**0. Who it is for**: just you (a personal, learning or hobby project), your team or company, or customers (people outside,
who may pay). Write it as `project.audience` (`me`, `team`, `customers`) in `workflow/config/project.json`. It decides how much of the
kit speaks up: for `me`, nothing about access reviews, restore drills, launch, market, privacy texts or "does this already
exist?" unless the owner asks; they stay in the kit, one command away. It can change any day (a hobby that gets users).

**1. What the app does**, in one or two sentences, and for whom (a package: what it gives the apps that use it, and which).
If it would reuse a part of the owner's other app (an engine), offer that part as a package, with its cost (`npm run library -- --show split`). Then, in this order:

- **Shape a new product now.** Follow `/shape` (`.claude/skills/shape/SKILL.md`, steps 0–3) here, once. Cover the problem, what people
  do today, the first ten users, the smallest useful version, how we will know it worked, when to stop. For
  `project.audience: me`, only the smallest useful version and the sign it works for you: a project you want is worth building.
  - Confirm the brief and save it in `docs/PRODUCT.md` before architecture. Defer card creation until the board exists.
  - The smallest version becomes the first cards, each with its `Depends on: #n` line, labelled `first version`
    (`npm run board -- --next` ranks them first).
  - Say plainly when the answers point to a spike before any stack (`/spike`).
  - An existing project: fill `docs/PRODUCT.md` from what the owner says in one round, and skip what they do not know yet.
- **What it has several kinds of** (sports, trip types, plans): one question, before the first feature, with your guess from
  `docs/PRODUCT.md` first. Each answer is a seam in the config (`workflow/tools/README.md`, *seams*): its name, its kinds'
  names as `values`, the interface file it will have; the first feature's spec builds on it. An existing project: propose
  what `npm run anatomy -- --seams` finds, and write the ones the owner says yes to. These are the kinds of case in
  *Rules and where each lives*.
- **What people use it on**: one question, before the stack, because it decides much of what follows. One or more of:
  - a web app on a computer (`web`);
  - a web app also used on phones (`web-phone`: the same pages at phone width);
  - a phone app beside the web app that does less (`phone-companion`);
  - a phone app only (`phone`);
  - a desktop app (`desktop`);
  - a command line (`cli`);
  - only an API (`api`);
  - a package other apps use (`package`: an engine, a library; no screens, nothing to start or deploy).

  It goes in `project.surfaces` and sets the rest: the widths `/ui` draws and checks (`npm run surfaces -- --widths`), whether
  pages are weighed and tested in a browser (only with web pages), and a phone or desktop app as an app of its own
  (`apps/mobile`, `apps/desktop`: an entry in `apps`, with Expo for a phone app, `workflow/guides/FRONTEND.md`). An existing
  project: read it from the code and say it back. A package: no ui or deploy module; its apps' folders in `project.usedBy`.
- **New screen projects**: include one optional question about feel and references with the product questions. Defer visual choices until the first real UI card unless the owner already has a direction.
- **A new project: the product first, then what to build it with.** Read `stack.md` in this folder.
  - Ask its product questions in batches of four, in the owner's words, skipping what an earlier answer already settled.
  - Then show one page, *What I would build*: every part chosen (language, what runs it, screens, backend, data, sign-in, where
    it runs, tests), each with one sentence on why it follows from the answers and what would make it change.
  - Never ask the owner to pick a technology they cannot judge: choose it and say why. The owner changes a line or says yes;
    only then write `docs/STACK.md`.
  - An existing project: fill `docs/STACK.md` from what the code already uses.
- **Architecture before the first build, every audience.** Use the approved product brief and stack to follow
  `.claude/skills/arch/design.md` here (the design procedure of `/arch design`). Use the personal path for
  `me`. Reuse answers and approved maps. Check `npm run arch -- --proposals` and resume a waiting first proposal instead of creating another. The owner approves the proposal themselves. If pending, keep the
  setup resumable and make approval the next step. Do not start a feature or repeat the layer interview.

**2. The layers**: use the approved map. On an existing project, show the discovered folders and proposed import rules
for confirmation. Keep the existing architecture unless the owner chooses a redesign.

**3. Untrusted input**: where does outside data come in (requests, uploads, third-party pages, webhooks)? Will the server ever
be reachable by other people (a tunnel, a deploy)?
- **Sensitive work**: which parts handle money, health or safety advice, legal texts, personal data or access? Propose the
  folders from the code or the plan (`workflow/guides/SENSITIVE.md`, *What counts*). Those become `sensitive.paths`: every change
  there needs the owner's own sign-off. Who checks the sources: the owner, an accountant, a lawyer, an expert?
- **Accounts and stored data**: do people sign in, and who may see whose things (the roles, in the owner's words;
  `workflow/guides/PERMISSIONS.md`)? What does the app store, and where (`workflow/guides/DATA.md`)? Neither yet: skip it.

**4. The dev loop**: the command the owner runs while working, its port, and whether it restarts by itself.

**5. The board**: the area labels (offer 3 to 6 from the folders and the app's parts), and whether the GitHub project already exists.

**6. Files every feature touches** (the shared files for parallel work), when there are any beyond `README.md` and the guide.
- **How work reaches main**: keep one worktree per card for isolation. Recommend local main for solo work
  (push only on request) and pull requests for shared repos (`session.flow: "pr"` in `workflow/config/sessions.json`).
  Respect the existing choice.

**7. The quality score**: is there a set of real cases whose pass count should never drop (typed requests and what must come
out, sample files, recorded inputs)? If yes: the command that runs them and prints "N of M", for `quality` in the config.

**8. Agents and models**: Confirm the agents doctor listed and ask which paid and free models to use (the kit's defaults:
`npm run config -- harness` and `workflow/config/models.json`)? Which folders hold private data that must never be read or sent to a model provider?

## 3. Write

Show a short summary of each before writing it.

- **`workflow/config/`** (each setting in its own file, `npm run config -- <key>` names it; write only what differs from the kit's default):
  - `roots`, `tests`, `commands` (typecheck, testAll, testFiles); `code` and `testPicking` for a language other than TypeScript; `functions`;
  - `quality` from answer 7 (`{ "command": "npm run cases", "when": ["src/**"] }`);
  - `boundaries` from answer 2;
  - `security.inputFolders` and `security.server` from answer 3;
  - `session.mainPort` from answer 4;
  - `board.labels.areas` from answer 5 (keep the effort and feasibility lists unless the owner changes them);
  - `harness` from answer 8 (`"opencode": false` / `"gemini": false` to turn either off; `private`: the data folders);
  - `docs.include` with any other doc folder.
- **`CLAUDE.md`**: replace every `<...>` with the answers, short. Keep the rest of the file as it is: those are the working rules.
  - *How a request flows*: one line per step, with the file that does it.
  - *Layout rules*: the same rules as `boundaries`, in words.
  - *Security* (and *Rules for code* in `docs/SECURITY.md`): name the real places outside data comes in, and the guard to copy
    (`src/core/guards.ts` when the security module is installed).
  - *Reading the code cheaply*: the large files. The big docs are listed by itself (a generated block).
  - *Never read*: the data folders, generated files, recorded output, lock files.
  - *Shared files*: answer 6.
- **A folder `CLAUDE.md`** for each layer with rules of its own (`src/core/CLAUDE.md` is the pattern): only rules, as bullets,
  about 1-2 KB, because it is loaded with every file read in that folder. None for a folder with nothing special to say.
- **`docs/code/<folder>.md`** for each big folder (`docs/code/core.md` is the pattern): where each part lives and how it connects,
  read by `grep -n`. A new project: headings only; they fill as code arrives.
  - Its first line under the title says what it covers (`<!-- covers new files: src/<folder>/** -->`), so the gate asks for it
    when a part comes or goes. Give each guide part and other hand-written doc the covers line of the files it describes.
  - Facts the config already holds go in a generated block (`<!-- generated: layers -->`, `versions`, `settings`, `sensitive`,
    `naming`; `workflow/tools/README.md`, *What it checks*), never typed.
- **The guide**, for users: `docs/GUIDE.md` is the index, one line per part; each part is a file in `docs/guide/` with a link
  back to the index (`docs/guide/getting-started.md` is the pattern). A new project: one or two parts.
- **`docs/ARCHITECTURE.md`**: the layers, the flow of a request, where state lives, and *Rules and where each lives* (the kinds
  of case this app has, and the three to six rules every feature must keep, each with its home file; an empty table on a new
  project). Short; it grows with each feature, as the guide does.
- **`docs/SETUP.md`**: fit its marked steps to the app (the install, the settings, the start command and its ready address,
  `session.mainPort`); then `npm run setup-check` must pass.
- **`docs/CONVENTIONS.md`**: the names the owner's team already uses, and `naming` in the config to match (the kit's defaults
  follow the language): the app's short code and the environment and place codes in *Names of things in the system* and
  `naming.resources`, and the files whose lists stay alphabetical in `naming.sorted`.
- **Security**: `npm run secops -- --enable` (Dependabot alerts and security updates); the weekly report starts with the first push.
- **Then read `.claude/skills/setup/when.md`, section by section**: *Versions*, *Tools*, *Sensitive and access* and *The deploy*
  for every project; the others only for a part this project has: the ui module (installed or not), the map module, a framework
  starter, the security module, checks from the stack (a database, screens, personal data), the production module.

## 4. Make it real

```sh
npm run board -- --init        # labels, the project (when board.project is 0) and the columns
npm run board -- --check
npm run protect                # main can no longer be deleted or rewritten: a guard on this computer, and the rule on GitHub
npx biome check --write src tests   # TypeScript, once: a framework starter's files into the kit's format; fix what it cannot
npm run map
npm run harness                 # OpenCode + Antigravity files from the skills; opencode.jsonc and GEMINI.md when missing
node workflow/tools/gate.mjs --update-baseline
npm run gate
```

- If `npm run protect` fails on GitHub, report why. Continue setup with the local guard. For team PRs, explain that
  merging needs a GitHub review rule so approval can be verified.
- A board step that fails (gh missing, or not signed in): say the one line it printed, give `gh auth login` and
  `gh auth refresh -s project`, and carry on; the owner runs `--init` later.
- The gate must pass. A stale doc reference means a doc names a file that does not exist yet: write the file or take the name
  out; never baseline it away.

## 5. Stop

Show what was written (the files, one line each) and what you guessed rather than were told, and ask for a yes. On yes, one
commit: "Workflow: set up the AI workflow (CLAUDE.md, config, board, agent commands, guide and architecture docs)". Then name the next step. Pending architecture approval comes first. Otherwise `/next` can offer the first unblocked card.
**This project's own**: when `.claude/project/setup.md` exists, read it before you start: it holds this project's own steps and rules for /setup, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner. The kit's updates never write that file (`.claude/project/README.md`).
