# Cairvio migration baseline

Captured on 19 December 2026 on Windows 10.0.26320 with Node 26.13.1, npm 11.20.0 and
Git 2.35.1.windows.2. The starting checkout was bde239390b2f446e1a21c74c7a35b411e6ece9c8
plus the in-progress installer banner, its test, README link and plan. No version bump.

| Starting check | Observation |
|---|---|
| npm run typecheck | Passed in about 11 s with all modules and AI |
| node scripts/text-sizes.mjs | Passed, 476.8 KB measured and 473.3 KB recorded |
| npm run test:quick | 237 of 238 passed in 160 s, none skipped. The fake provider exceeded its 500 ms startup allowance while the self-test also ran the suite |
| node scripts/selftest.mjs --quick | Concurrent run hit the same timeout in 159 s. On an isolated retry the helper suite passed, then the 400-line guard stopped at stop-points.mjs (474 lines). Full and lean gate runs did not start |

The size failure predates the prototype. The external gate milestone moved shell policy into
stop-shell.mjs and extracted the health snapshot printer. Both original limits now pass.
The isolated retry used a disposable local clone with the banner changes.
The helper test timeout occurred on different fake responses (malformed and quota).
After adding the prototype, a separate quick run passed all 241 tests in 118 seconds.
The full and edited comparisons also passed after isolating inherited Git index settings.

## Reproduce the legacy comparison

From the repository root with Node 26, run `node scripts/cairvio-baseline.mjs`.
Pass names such as `full edited` for a subset. Use `--record` only for an intentional baseline
replacement and review install.json before accepting changes. Each variant creates its own
temporary Git repository and home. No real GitHub calls or application dependency installs are needed.

The two passes matched across 15 installs. The snapshot records install flags, staged file count,
effective readConfig JSON digest, check names, commands and gate --list output. Full also records
board --labels output, harness check and OpenCode file digests. The runner asserts allowed status and
blocked push hook decisions without executing either command. The edited case changes the project
name and separately asserts exit 1 and a planted error from gate --only. These are selection and
focused failure checks. Full gate outcomes, remote board fixtures and real agent parity remain open.

## Ownership and migration inventory

Run `node scripts/cairvio-inventory.mjs` for a JSON report from tracked paths. It lists asset owners,
file and line references, package script translations and dependency declarations. A null translation
requires manual review. Candidate commands describe migration work, not advertised CLI support.

| Proposed owner | Core payload | Including modules and starters |
|---|---:|---:|
| Distribution | 438 | 496 |
| Internal tests | 125 | 134 |
| Project templates | 14 | 135 |
| Integration | 4 | 6 |
| Owner levels | 0 | 1 |
| Total | 581 | 772 |

The first run found 60 script entries. Review embedded commands separately, especially testFiles,
testnet and quiet-reporter. Bundle Babel parsing and reporting with Cairvio in step 3. Application
dependencies include TypeScript, tsx, types, configured linters, happy-dom, esbuild and any SDK or
Zod used by application modules. Git and Node are host prerequisites. Language-specific host tools
include uv, Go and Rust tooling. Move the module tool code in step 9. Audit generated docs and
integration exceptions before step 10. This classification never authorises file removal.

## Prototype walkthrough

From the kit checkout, use Node 26, Git and a TypeScript compiler on PATH.

```powershell
fnm use 26
npm run demo:cairvio
```

The demo creates a temporary folder with a shop, a local bare Git remote and a linked
discount session. Only cairvio.json and .claude/settings.json are added to the application
for Cairvio. The repository has no package installation, workflow folder or kit test suite.
The demo makes local fixture commits. It never pushes, merges or changes global settings.

An order of 1000 cents qualifies for a discount. The initial code only discounts larger
orders. Watch the original test pass, the new boundary test fail and the corrected code pass.
Use the printed gate command again or substitute `status`, `gate --list`, `session --list`
or `ship --check`. Try changing `>=` to `>` in the session's src/price.ts and running the gate.
The main checkout stays unchanged. Delete the entire printed temporary folder when finished.

The prototype comparison runs the installed and external board search against the same
fake gh responses. In a real repository, setting `"repo": "owner/name"` in cairvio.json
and running `board --search "shipping fees"` makes a read-only GitHub request.

### Agent evidence

On Windows, a fresh Codex review received the actual review skill text, session diff,
plan and test file through stdin. It identified the threshold bug and missing assertions.
Codex shell approvals prevented its own probes. Claude Code 2.1.353 separately ran the
generated hooks against a local model stub. Git status returned the discount branch,
a dry-run push stopped at the owner check and a missing launcher blocked the prompt before
any model request. The live Claude subscription was unavailable. The test launcher was
outside the project on a temporary PATH. Opening Claude in the demo still needs a launcher.
Native discovery of the review skill and a complete live agent workflow remain for Alpha 2.

## Try the source prototype in a trusted scratch repository

Run `node bin/cairvio.mjs help` or `node --test tests/cairvio.test.mjs`. The latter makes
temporary projects and a linked worktree, so no change to an existing application is needed.
To try manually, create cairvio.json in a disposable Git repository with no legacy installation.

```json
{
  "schemaVersion": 1,
  "version": "5.6.0",
  "profile": "solo",
  "language": "typescript",
  "modules": [],
  "commands": { "test": "npm test", "typecheck": "npm run typecheck" }
}
```

Use the version from `node bin/cairvio.mjs --version`. This is the source VERSION, not a published
Cairvio release. With the kit repository as the current directory run the following commands.

```sh
node bin/cairvio.mjs --project "../scratch app" status
node bin/cairvio.mjs --project "../scratch app" board --labels
node bin/cairvio.mjs --project "../scratch app" gate --list
node bin/cairvio.mjs --project "../scratch app" gate --all
node bin/cairvio.mjs --project "../scratch app" session --list
```

Status shows local Git state. Labels use bundled defaults. The TypeScript preview follows imports
under default roots for tests/**/*.test.ts. Other languages conservatively report the full suite
for changes. The list is a preview only. Both gate and gate --all run the full project suite
and typecheck with no cached passes. Replace the sample commands with the project's own trusted
shell commands. Missing commands stop the gate. Owner levels use the existing reader and its
production default when absent.
Only empty module lists and the current source version are supported. No project files are installed.

The execution commands currently require a project at the Git worktree root. Standard gate checks
come from the existing runtime. For TypeScript the prototype detects Biome, Knip, npm lockfile
audit, infrastructure and web weight checks from project files. Other languages use the checks
in starter/lang.json. The gate checks an existing map. Browser startup, speed, style drift and
publishing are outside this prototype. Application commands may use the network and create build artifacts.

Without a recorded count, each configured ratchet starts at zero. The gate flags new size
and test exceptions even if .cairvio/baseline.json is new or was empty. When Knip runs for
the first time, it writes .cairvio/unused-baseline.json. Review and commit that file to share
the starting point across worktrees. Deleting it or expanding the list compared with the Git
base fails the gate.

### Local sessions

Commit the settings in the scratch project's main branch first. Run
`node bin/cairvio.mjs --project "../scratch app" work small-fix` to create the sibling
`../scratch app-small-fix` on a new branch at HEAD. The command leaves the main worktree alone.
It does not fetch, copy local secrets, link packages or start an agent. Install application
dependencies in the new worktree as needed. Run status and gate there using its own pin.

Run `ship --check` from a committed session with both worktrees clean. It checks that local
main can fast-forward, runs the full shipping gate and checks both tips again. It does not
fetch, grant approval, write a shipping pass, merge or push. A remote may have newer changes.

### Hook integration

The private package exposes a cairvio bin for development. Ensure the agent can resolve it on
PATH (for example via npm link from this checkout). Run `cairvio harness --print` in the
scratch project to get the Claude hook fragment. Merge it with any existing .claude/settings.json.
Use `cairvio harness --check` to verify the declarations. Add `"agents": ["claude"]` to
cairvio.json to require this check before the gate or a new session. The check inspects the
file only. The generated commands return exit 2 if the launcher fails.

`cairvio stop-points` accepts --prompt, --tool, --edit, --codex and --status. The tests pass
JSON through stdin, including a Codex patch event, and execute the generated shell command
through a temporary launcher. No AI account, live chat, commit or push is involved in hook tests.
These are workflow checks within a cooperating agent. They cannot enforce OS permissions.
