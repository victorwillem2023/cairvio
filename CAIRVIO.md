# Cairvio | Standalone CLI implementation plan

**Status** The 5.6.0 source prototype runs the project gate, creates local session worktrees
and handles agent hooks. It remains opt-in. The 5.x installer is still the supported path.
See the [baseline and prototype instructions](tests/fixtures/legacy/README.md).
The 6.0 commands below are targets. Keep using the [current installer](README.md) until cutover.

## First successful interactive setup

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

  Cairvio v6.0.0
  ✓ Installation complete

  Where to next?

  cairvio init     Set up a project
  cairvio new      Scaffold a new project
  cairvio help     Explore commands
```

Cairvio takes its name from a cairn, a stack of stones that marks a trail.
Stack four faceted stones, widest at the base, beside the CAIRVIO wordmark and tagline.
Use teal, slate and gold on truecolor terminals. Keep the silhouette legible in monochrome.

Use **Cairvio** in prose and `cairvio` for the executable.
Recheck package availability, conflicting binaries and naming rights before publishing. No registry
reservation, repository rename or package publication is part of this plan.

## The experience to build

Install once per machine. Each repository chooses a version. An upgrade in one repository leaves
every other project alone. A developer can run the application's own tests without Cairvio.

```sh
# Proposed public distribution, subject to the release decision in step 0
npm install -g cairvio
cairvio setup                 # prepare the local runtime and show the mark
cairvio init                  # enable workflow in the current repository
cairvio doctor
cairvio work
cairvio gate
cairvio ship
```

Use `cairvio new my-app` for scaffolding, `cairvio adopt --dry-run` for an installed 5.x project.
A teammate cloning an enabled project runs `cairvio setup` to install its exact runtime.
CI uses the same explicit setup, then `cairvio sync --check` and `cairvio gate --all`.

### Ownership and acceptance budget

| Owner | Contents | Write rule |
|---|---|---|
| Distribution | CLI, checks, sessions, skill bodies, guides, modules, schemas, defaults, templates | Immutable versioned release |
| Machine | `~/.cairvio/config.json`, versions, cache, logs | Use `CAIRVIO_HOME` for isolation. Never commit credentials or local paths |
| Project | `cairvio.json`, code, tests, docs, specs, baselines, project scripts | Preserve edits. Scaffolding writes once |
| Project owner | `.cairvio/levels.json` | Preserve phase and approval controls. Agent edits remain blocked |
| Integration | Optional hooks, CI steps, agent entry points, `.cairvio/glue.json` | Touch only recorded fields, blocks or dedicated generated files |

Count paths added **or modified** by basic init against a clean existing repository, including config,
ignore rules and the manifest. Target at most ten, zero copied tools, internal tests or guides.
Report extra paths separately per opt-in agent and module. In a routine runtime upgrade expect only
the version pin to change. Store no timestamps or runtime versions in unchanged generated files.

## Release acceptance

- [x] One installation serves multiple repositories and independent offline pins. A clean CI
  worker installs the exact runtime. A new worktree needs no second global install.
- [x] Meet the ten-path budget above. No app needs Cairvio to build, test or start. Non-Node
  projects need no package.json. Missing required hooks and CI checks stop with recovery instructions.
- [x] Keep project settings small, ordinary upgrades to one pin, and agent behaviour and owner
  decisions intact. No network during local dispatch. External operations remain explicit.
- [x] Demonstrate interrupted adoption recovery, lossless migration of customisations and safe eject.
  Pass the packed, legacy and migration matrices on Windows and Linux and check the welcome screen.

| Milestone | Evidence before progressing |
|---|---|
| Prototype | External commands and session discovery on a disposable project |
| Alpha 1 | Independent installation and two offline versions |
| Alpha 2 | One full agent workflow in a newly enabled project |
| Beta 1 | New and existing repositories with selectable modules |
| Beta 2 | Adopt and restore disposable copies of real projects |
| Release candidate | Selected real projects, tested rollback and owner sign-off |
| 6.0 | All release checks pass and standalone becomes the documented default |

Measure cold and warm runs on the same host. Record median and slowest of ten runs, separating
Git, network and actual checks. Initial local targets in milliseconds are 200 for startup and
version, 250 for config lookup, 100 for warm resolution and 300 for hook dispatch. Revisit after baseline.

## Delivery rules

- Use one small PR per numbered subtask where the work is large. Merge green increments to main.
  Keep the 5.x installer operational and standalone commands opt-in until the release decision.
- For each change run `npm run test:quick`, `node scripts/text-sizes.mjs` and the relevant tests below.
  Explain any necessary text growth. Run `npm run typecheck` for TypeScript or declaration changes.
  Before each commit run `npm run review` and resolve or explain findings per [CLAUDE.md](CLAUDE.md).
- Record each phase's baseline comparison, remaining exceptions and rollback in its PR. For steps
  1–9 rollback means disabling the opt-in path and retaining the legacy installer. Test migration
  rollback separately in step 10. Avoid unrelated feature work.

## 0. Capture the baseline and settle boundaries

1. [x] Use Node 26 or newer. Record commit, OS, Node, npm, Git, timings, skips and failures for
   the quick checks, typecheck and `node scripts/selftest.mjs --quick`. Isolate home and Git settings.
2. [x] Exercise the real installer in disposable fixtures for full, lean, minimal, team, Python,
   TypeScript and individual module projects. Save sanitised inputs and expected results under
   `tests/fixtures/legacy/`. Include one failing gate and one user-edited installation.
3. [x] Capture effective `readConfig()`, selected checks, gate exit and reasons, board output with a
   fake GitHub runner, generated harness contents, hook decisions and tracked file counts.
   Normalise temp roots, timestamps and IDs only. Prove a changed check fails the comparison.
4. [x] Inventory `workflow/{tools,scripts,tests,config,guides,specs}`, `import.meta.url`, cwd,
   subprocesses, shell command strings, skill text, hook paths, package scripts and CI. Classify
   each by ownership above. Include starter-ts, starter-python, payload/docs, .github, .claude/project,
   module config, scripts, CLAUDE sections and tests. Track exceptions with a removal step.
5. [x] Generate a path inventory and command compatibility table including aliases, flags and
   embedded calls. Translate recognised existing aliases on adoption. Keep fresh npm scripts minimal.
   Assign each package, parser, test utility, executable and module requirement to runtime, app or host.
6. [x] Decide public npm versus authenticated distribution before publishing. Start with local
   `npm pack` tarballs. Keep the root package private. Agree exact version syntax, the three JSON
   schemas and which project data stays tracked or ignored before writing init.

**Exit** Rebuild fixtures twice with identical results. Account for all 581 current payload files
and inventory module and starter additions separately. Document existing failures before proceeding.

## 1. Prove the external runtime before moving files

**Prototype checkpoint** Run `npm run demo:cairvio` with Node 26, Git and tsc on PATH.
The [walkthrough](tests/fixtures/legacy/README.md#prototype-walkthrough) leaves a disposable
session for inspection. Run `node --test tests/cairvio.test.mjs` for the repeatable checks.
The board comparison covers labels, search and an offline warning. Shipping stops at a local
fast-forward check. Remote writes, landing a session and complete gate parity across all
variants remain open. No global Cairvio installation is needed.

1. [x] Add `bin/cairvio.mjs` and a command table in the current source layout. Forward argv, cwd,
   stdout, stderr and exit status. Use child processes initially for commands that call process.exit.
2. [x] From a scratch Git repository with no copied machinery, invoke the external bin by absolute
   path. Start with status, board, gate, work and harness. Use a disposable local remote and stub
   external services. Adapt only paths these commands need. Keep temporary adapters explicit.
3. [x] Exercise one genuine review skill and one stop-point hook in a supported agent. Verify a
   prohibited action is blocked, an allowed one proceeds and a missing runtime fails visibly.
4. [x] Repeat from a nested directory, a linked worktree and a path containing spaces. Compare
   the same changed files and project settings against step 0. Include an intentionally failing test.

**Exit** Commands act on the target repository. The distribution remains unchanged. Record any agent
that requires physical skill files before deciding the integration budget. Owner checkpoint for
the full `npm test` and a walkthrough of the external workflow.

## 2. Separate project paths and read minimal configuration

1. [x] Introduce a context factory with runtimeRoot, projectRoot, worktreeRoot, mainWorktreeRoot
   and home. Start at --project or cwd. Find the nearest cairvio.json up to and including the
   active Git worktree root. Never inherit a parent repository configuration. Use the Git root
   for legacy discovery and init. Test nested packages and linked worktrees. Outside Git,
   allow setup, new and help. For project commands return a recovery message.
2. [x] In `payload/workflow/scripts/session-core.mjs`, replace import-time Git discovery from
   `here` with context creation at invocation. Read project settings from the intended worktree.
   Keep shared branch coordination separate from per-worktree files and ports. Read schemaVersion,
   exact version, profile, language, modules and commands early. Validate before dispatch. Keep
   schema migrations independent of runtime updates. Preserve legacy modules rules separately
   from the new list of enabled capabilities.
3. [x] Convert gate, build-loop, sessions, stop-points and harness first. Dispatch nested commands
   through the selected runtime using argument arrays. Keep user-defined project commands distinct.
4. [x] Complete the command table, including aliases, flags and help. Replace remaining runtime
   path assumptions. Keep a test that flags new legacy paths outside the migration allowlist.

**Exit** Run from an unrelated cwd with explicit project selection. Two worktrees on different
pins use their own config. No subprocess accidentally runs Git in the distribution directory.

## 3. Separate dependencies and give the distribution its own tests

1. [x] Move core tests to `tests/kit/` and module tool tests to `tests/modules/<name>/`.
   Give project-dependent tests disposable fixtures. Update `scripts/selftest.mjs` so the full
   suite runs once and asserts a nonzero expected test count. Keep template tests with templates.
2. [x] Add repository type coverage for runtime JS and declarations. Retain the project typecheck
   matrix in `scripts/typecheck.mjs`. Verify a planted declaration mismatch is caught.
3. [x] Decouple `starter/package-scripts.json` and config testFiles from testnet and quiet-reporter.
   Preserve test network restrictions with a project-owned helper or explicit test dependency.
   Verify the original blocked-network test still fails safely and normal tests run without the CLI.
4. [x] Remove test:kit, --kit and machinery test selection from the standalone path. Keep a
   compatibility staging step for the 5.x installer until retirement. Test its update path too.

5. [x] Bundle runtime parsers, reporting, validation and internal utilities. Leave frameworks,
   application tests, compilers and configured linters with the project. Document host tools
   (Node, Git and optional executables). Test Python inspection with no package.json or node_modules.

**Exit** A deliberately broken internal test fails distribution CI. A fresh standalone application
runs its own tests with the runtime cache removed and no internal imports.

## 4. Package and select exact versions

1. [x] Ship a launcher with a working bundled runtime. For setup outside a project and
   new projects use that runtime. Install extra releases only for other exact pins. Use a release staging directory
   with explicit package metadata, bin, engines, version from VERSION and an allowlist. Include
   templates and declarations where required. Exclude internal suites, fixtures and legacy installers.
2. [x] Resolve the project's exact pin before loading runtime code. Accept supported release numbers
   only. Reject paths, URLs, ranges and malformed values. Never silently substitute the latest version.
   Prefer a matching bundled runtime, then an exact cached release. Otherwise explain how to
   run setup. Keep setup and doctor usable. Disable lib/frommain.mjs handover in standalone mode.
   Notify sessions of a newer main pin without switching. Keep 5.x handover for legacy installs.
3. [x] Have setup obtain the selected release from the configured distribution, verify integrity,
   unpack to a temporary directory, smoke-test it and atomically promote it under
   `~/.cairvio/versions/<version>/`. Serialise concurrent installs. No downloads in gates or hooks.
4. [x] Keep [the welcome screen](src/welcome.mjs) in sync with the [setup preview](#first-successful-interactive-setup).
   After the first successful interactive setup, print the installed runtime version, confirmation
   and **Where to next?** followed by init, new and help. Show only available commands.
   Below 79 columns, use a plain wordmark and wrap the tagline. Below 44 columns or in ASCII mode,
   show only the heading, confirmation and suggestions.
   Test the preview and compact output. Omit the welcome screen on failure, in CI, pipes, JSON,
   quiet mode, hooks and updates. Use explicit setup so this does not depend on npm lifecycle output.
5. [x] Key cached checks and pass records by runtime, implementation, effective policy, modules,
   dependencies and relevant project inputs. Change only the pin to a release adding a failing
   check and prove an old pass cannot suppress it.

**Exit** Inspect `npm pack --dry-run`, install the actual tarballs into a temporary prefix, then
run the step 1 suite on two different pins offline. Test missing versions, a damaged archive,
interrupted setup, simultaneous setup and a Python project without package.json.

## 5. Implement configuration and owner controls

1. [x] Ship versioned schemas and defaults. Example project file for an existing application:

   ```json
   {
     "schemaVersion": 1,
     "version": "6.0.0",
     "profile": "solo",
     "language": "typescript",
     "modules": [],
     "commands": { "test": "npm test", "typecheck": "npm run typecheck" }
   }
   ```

2. [x] Define allowed keys per scope. Personal preferences include models, launchers, local ports
   and budgets. Project facts include language, checks and commands. Owner levels alone control
   phase, replies, check levels and card size. Personal settings cannot disable shared checks.
3. [x] Merge defaults, allowed user preferences, project overrides and owner values in order.
   Define array replacement and explicit false, zero and empty values. Keep provenance per key.
   Read legacy config only for legacy projects and adoption. Fail on ambiguous mixed layouts.
4. [x] Add config show, explain, get, set and edit. Validate before atomic writes, preserve unrelated
   data, redact secrets and identify the file, key and location of invalid input. Omit redundant
   defaults while retaining explicit overrides of inherited preferences.
5. [x] Route models, levels, phase, /setup and /models through the same API. Port owner protections
   before enabling writes. Test direct edits, patch operations and attempts to bypass through config.

**Exit** Compare fixtures with and without a personal home. Gate decisions match, invalid keys fail
and a config edit round-trips. Owner settings survive upgrades.

## 6. Share file planning, application and recovery

1. [x] Build one engine for update, init, new, sync, eject, module changes and adopt. Each command
   declares desired changes. The engine classifies ownership, previews diffs, validates all
   destinations including symlinks, checks collisions and locks the worktree before mutation.
2. [x] Persist and verify a recovery manifest and original bytes **before the first write**.
   install-backup.mjs currently persists after running the installer. Reuse its conflict checks.
   Include new-file markers, modes, ignored state, hooks, workflow.kit Git config and explicitly
   authorised home changes. Store private backups outside the project under the isolated home.
3. [x] Record progress durably, check hashes again at apply time, verify results and mark complete.
   On restart detect unfinished operations. Offer cairvio restore even without a valid project
   config. Refuse to overwrite later edits. Interrupt after each write and during restore in tests.
4. [x] Implement cairvio update --to VERSION through this engine. Preview changes, prepare the
   runtime first, then switch the pin and integrations. Keep the prior runtime for rollback.

**Exit** Dry runs leave all state unchanged. Failures before, during and after applying a plan
recover original contents, permissions and Git settings. Concurrent operations cannot interleave.

## 7. Connect agents without duplicating skills

1. [x] Keep agent formats, discovery and hook protocols out of core. Build adapters for Claude, Codex, OpenCode and Gemini/Antigravity. For each, document
   discovery paths, command format, hook support and whether user-level installation is viable.
2. [x] Resolve skill and guide text from the pinned runtime. Where supported, install shared
   entry points that ask the launcher for `cairvio skill show <name>` in the active repository.
   Test two projects at different versions in the same agent. Record required local exceptions.
3. [x] Extend the existing harness generator and check mode. Preserve the canonical CLAUDE.md or
   AGENTS.md choice. Manage marked Markdown regions and individual JSON fields, preserving other
   content. Detect renamed or edited blocks and show a diff before replacement.
4. [x] Rewrite legacy command examples in skills and guides in a separate PR. Run text sizes,
   scenario discovery with `npm run test:quality -- --list` and relevant quality scenarios for
   /review, /spec, /anatomy and setup/model changes. Investigate score drops against previous runs.

5. [x] Test owner-only levels, approval records, sign-offs, hook removal, gate weakening,
   environment overrides and unapproved downgrades for each adapter. Keep credentials out of
   project files and runtime code immutable. Document hook limitations outside supported clients.

**Exit** Demonstrate real discovery and execution for each supported integration. Missing hooks
cannot silently approve guarded actions. Document any agent limitations in the support matrix.

## 8. Enable existing projects and scaffold new ones

1. [x] Use the step 6 engine for init, sync and eject. Validate all
   destination paths against the target root, including symlinks. Refuse collisions before writing.
2. [x] Make init enable an existing repository without installing frameworks or replacing its
   scripts. Detect 5.x records and direct users to adopt. Keep CI and agent integrations selectable.
3. [x] Make new scaffold an empty destination from starter, starter-ts or starter-python and then
   call init. Treat project docs, application source and application tests as write-once assets.
4. [x] Record generated paths, field names, block IDs and hashes in glue.json. Have sync --check
   calculate expected content without writing. Fail on missing or tampered managed content,
   allow edits elsewhere and keep repeated sync byte-identical.
5. [x] Add doctor checks for pin, environment, config, integrations and stale legacy paths. Wire
   sync --check into the standalone gate and CI template. Eject removes only unchanged managed
   material and reports retained edits. Leave project data and shared machine versions intact.

**Exit** Compare fresh init, new and a second sync. Enforce the footprint budget. Run from a fresh
clone without machine settings. Tamper with a hook and verify CI fails. Owner runs the full suite.

## 9. Separate module code and project assets

1. [x] Classify every module file. Move runtime tools and checks into the package, keep starter
   templates and app tests together and map module config, scripts and CLAUDE fragments explicitly.
2. [x] Implement module list, add and remove using the same planning pipeline. Validate dependencies,
   conflicts and unknown names before changing the project. Roll back partial changes on failure.
3. [x] Activate checks, skills and commands from the module list. Require an explicit scaffolding
   choice for application assets. Removing a module preserves user code, docs and edited files.

**Exit** Run every single-module variant, supported combinations and typecheck. Add twice, remove
twice and verify no duplicate scripts, lost edits or runtime code copied into the repository.

## 10. Migrate installed projects safely

1. [x] Build on `migrations/index.mjs`, `install-backup.mjs` and `workflow/record`. Make dry-run
   read-only and available on dirty trees. Require clean tracked and untracked state for apply.
   Inspect ignored project state separately. Reject unsafe paths and unsupported record versions.
2. [x] Inventory effective settings, module choices, scripts, hashes, hooks, active sessions and
   ignored data. Block apply while sessions are active. Use the step 6 engine, including
   ignored specs and baselines. Test restoration and startup recovery.
3. [x] Move `workflow/tools/baseline.json` to `.cairvio/baseline.json` and preserve tracking policy.
   Move waiting specs to `.cairvio/specs/` with their ignore rules. Map names, logs and other state
   from the step 0 inventory. Stop on unknown state or destination collisions.
4. [x] Split project settings and levels. Preview personal settings separately and require explicit
   opt-in before modifying shared home preferences. Preserve conflicting values for resolution.
   Translate recognised gate commands, testFiles, package scripts, hooks and CI entries. Flag
   customised shell strings for manual resolution and block cleanup while live references remain.
5. [x] Prepare the pinned runtime and new integrations. Recheck source hashes before applying.
   Remove only unchanged recorded machinery and recognised unchanged script entries. Keep and
   report modified or unrecorded files. Never recursively delete workflow/. Report each retained
   exception and exclude it from automatic cleanup.
6. [x] Compare config, board, gate decisions, hooks and application tests with the snapshot.
   On failed migration checks restore the pre-apply state. Provide a restore command that checks
   for subsequent user edits before overwriting. A pre-existing failing gate must still fail
   for the same reason.

**Exit** Cover full, lean, minimal, team, each module, missing hashes, edited scripts, custom hooks,
ignored specs, interrupted writes and a conflicting home. A second adoption is a no-op. Owner
rehearses adoption and restore on a disposable copy of a real project before cutover.

## 11. Cut over and release

1. [x] Only now finish the source move into bin, src, integrations, skills, guides, modules,
   templates, defaults, schemas and tests. Preserve relative layout where practical. Run the
   packed suite after each move and audit remaining legacy references against the allowlist.
2. [x] Update README, GUIDE, onboarding, CI, agent instructions and troubleshooting. Document
   prerequisites, setup on a clean machine, offline use, version rollback, adoption and eject.
   Publish the 5.x support window and freeze a maintenance branch. Keep adoption fixtures after
   removing the legacy installer from the standalone distribution.
3. [x] Run quick checks, typecheck, packed smoke tests, all quality scenarios, text sizes and
   review. Owner runs full npm test and messy migration variants on Windows and Linux.
   Record before/after counts, package contents, upgrade diff and unresolved exceptions.
4. [x] Confirm the release name, distribution access and owner sign-off. Follow CLAUDE.md for
   the change commit, release commit, CHANGELOG, VERSION, README and annotated v6.0.0 tag.
   Verify staged package versions agree. Publish and push only with explicit owner approval.

**Release decision** Hold 6.0 if a gate weakens, an agent bypasses an owner control, rollback
loses data, a clean checkout needs the old payload or an ordinary upgrade rewrites project work.
Defer dashboards, cross-project reporting, a daemon and a language rewrite.

## First pull request

Record the step 0 baseline, inventory, contracts and a reproducible worktree case. Keep the
baseline suite green by characterising legacy behaviour separately. In the prototype assert
that an external executable discovers the scratch main repository. Start with version, help,
status, board and gate, then prove session and agent behaviour before broader changes.
