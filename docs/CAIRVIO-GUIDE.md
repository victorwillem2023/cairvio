# Cairvio Standalone Guide

Cairvio is the standalone CLI distribution of AI Workflow Kit. Instead of copying hundreds of kit scripts, tools, skills, and tests into every repository, you install Cairvio once per machine and pin an exact version in each project's `cairvio.json`.

---

## 1. Prerequisites

- **Node.js 26+** (`node -v`)
- **Git** (`git --version`)
- **GitHub CLI (`gh`)** — optional, only needed for remote GitHub Projects board search (`cairvio board --search`)
- **Your coding agent** — Claude Code, Codex, OpenCode, or Antigravity (Gemini)

---

## 2. Clean-Machine & Offline Setup

Prepare the local version cache (`~/.cairvio/versions/<X.Y.Z>`, or `$CAIRVIO_HOME`):

```sh
# Standard setup (prepares the bundled/pinned version)
cairvio setup

# Offline setup from a packed release tarball (.tgz + .tgz.sha256)
cairvio setup --from /path/to/cairvio-6.0.0.tgz
```

- Every project pins an **exact** release (`"version": "6.0.0"` in `cairvio.json`).
- Cairvio never silently substitutes `latest` or upgrades a project behind your back.
- Multiple repositories on the same machine can pin different Cairvio versions simultaneously; `cairvio` dispatches automatically to the pinned version in `~/.cairvio/versions/`.

---

## 3. Enabling Existing Projects & Starting New Ones

### Existing repository (`cairvio init`)
Supports **TypeScript, Python, Go, and Rust** repositories without replacing your existing scripts or installing frameworks:

```sh
cd my-existing-repo
cairvio init --profile solo --agents claude --ci --dry-run   # preview first
cairvio init --profile solo --agents claude --ci
cairvio doctor
```

Core footprint is minimal: `cairvio.json`, a marked `# cairvio:begin`..`# cairvio:end` block in `.gitignore`, and `.cairvio/glue.json` (plus any opt-in agent hooks or CI workflow you requested).

### New repository (`cairvio new`)
Scaffolds an empty folder from the TypeScript or Python starter template and runs `init`:

```sh
cairvio new my-app --lang typescript --agents claude --ci
# or
cairvio new my-py-app --lang python --agents claude
```

---

## 4. Modules (Code in Package, Starter Assets Opt-In)

Modules (`ui`, `security`, `testing`, `dev`, `map`, `deploy`, `production`, `ai`, `cluster`) keep all runtime tools, checks, skills, and guides inside the Cairvio package:

```sh
cairvio module list
cairvio module add ui                  # enables checks, skills & scripts without copying kit code
cairvio module add ui --scaffold       # also copies write-once starter templates (never overwrites)
cairvio module remove ui               # disables module; preserves user code, docs & edited scripts
```

Dependencies (e.g. `cluster` requires `deploy`) and conflicts are checked before any file changes. Partial failures roll back automatically.

---

## 5. Layered Configuration

Configuration is split into three explicit scopes (`defaults -> user -> project -> owner`):

| Scope | File | Purpose |
|---|---|---|
| **User (personal)** | `~/.cairvio/config.json` | Models, profiles, hosts, providers, budgets, retry, launcher, ports, editor. Never overrides project/owner rules. |
| **Project (shared)** | `cairvio.json` | Exact `version`, `profile`, `language`, `modules`, `agents`, `commands`, `repo`, project overrides. |
| **Owner-only** | `.cairvio/levels.json` | `phase`, `replies`, check levels (`fail`/`advise`/`off`), process thresholds. Protected from agent edits. |

Inspect and edit with:

```sh
cairvio config show
cairvio config explain
cairvio config get <key>
cairvio config set <key> <value>
cairvio levels
cairvio phase
cairvio models
```

---

## 6. Agent Integrations, Rules Block & Thin Skills

When any agent is enabled in `cairvio.json`, `cairvio init` / `cairvio sync` / `cairvio adopt` automatically maintains:
1. **Stop-point hooks** for each configured agent (`.claude/settings.json`, `.codex/hooks.json`, `.opencode/plugins/stop-points.js`, `.agents/hooks.json`).
2. **A managed `<!-- cairvio:rules -->` block** inside your project's canonical rules file (`CLAUDE.md` or `AGENTS.md`), preserving all of your own hand-written project rules outside the block.
3. **User-level thin skill entry points** (installed once per machine so slash commands like `/next`, `/work`, `/spec`, `/review`, `/ship` work in every Cairvio repo with **zero** skill files copied into the repo):

```sh
cairvio skill install --user --agents claude,codex,opencode,antigravity   # install once per machine
cairvio harness --matrix      # show support matrix across Claude, Codex, OpenCode, Antigravity
cairvio sync                  # regenerate managed integration files, rules block & .cairvio/glue.json
cairvio sync --check          # verify managed hooks/blocks without writing (also run by gate & CI)
cairvio skill list            # list core + enabled module skills from the pinned runtime
cairvio skill show <name>     # print skill text from the pinned runtime
```

---

## 7. Migrating an Existing 5.x Project (`cairvio adopt`)

```sh
cd my-5x-repo
cairvio adopt --dry-run                # read-only preview (works even on a dirty tree)
cairvio adopt --apply                  # requires clean git tree and no active worktree sessions
cairvio adopt --apply --update-home    # opt-in to also copy non-conflicting personal keys to ~/.cairvio/config.json
```

What `cairvio adopt` guarantees:
- Moves `workflow/tools/baseline.json` -> `.cairvio/baseline.json` and `workflow/specs/` -> `.cairvio/specs/`.
- Deletes **only** hash-verified unchanged 5.x machinery — never runs `rm -rf workflow/`.
- Keeps and reports any user-modified kit files, custom scripts referencing `workflow/`, and custom agent hooks.
- Translates recognized `package.json` scripts (keeping your app `test` scripts working) and replaces 5.x `stop-points.mjs` hooks.
- Automatically rolls back if any write or post-migration check fails.
- Running `cairvio adopt` a second time is a no-op.

---

## 8. Version Upgrades, Rollback & Eject

- **Upgrade / pin switch:** `cairvio update --to X.Y.Z [--from PATH] [--dry-run]` prepares the target runtime first, then switches the `version` pin in `cairvio.json` while keeping the previous runtime cached for rollback. Run `cairvio sync` afterward if managed hooks or integrations changed.
- **Rollback any Cairvio mutation (`init`, `sync`, `update`, `module`, `adopt`, `eject`):**
  ```sh
  cairvio restore --status
  cairvio restore --dry-run
  cairvio restore
  ```
  `cairvio restore` works even if `cairvio.json` is damaged and refuses to overwrite files you edited after the operation.
- **Eject cleanly:** `cairvio eject [--dry-run]` removes only unchanged managed integration files and reports any edited files it kept. Project data (`.cairvio/baseline.json`, `.cairvio/specs/`) and machine caches remain untouched.

---

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| `Project requires Cairvio X.Y.Z` | Run `cairvio setup --version X.Y.Z --from <tarball-or-dir>` (or set `CAIRVIO_DIST` to a local release directory). |
| `sync --check failed` | A managed hook or `.gitignore` block drifted from `cairvio.json`. Run `cairvio sync` (or `cairvio sync --dry-run` to inspect). |
| `Mixed project layouts` | Both `cairvio.json` and 5.x `workflow/` markers exist. Remove stale legacy markers or restore from backup (`cairvio restore`). |
| `Adopt --apply requires a clean Git worktree` | Commit or stash tracked/untracked changes first (`--dry-run` works on dirty trees). |
| `Node 26 or newer is required` | Switch to Node 26+ (e.g. `fnm use 26` / `nvm use 26`). |

---

## 10. 5.x Support Window

- The 5.x copy-into-repo installer (`install.mjs`) remains frozen in maintenance mode for critical bug fixes during the transition window while projects migrate via `cairvio adopt`.
- Standalone Cairvio distributions packed with `npm run pack:cairvio` exclude `install.mjs`, `migrations/`, and internal tests; adoption fixtures remain in the repository to guard `cairvio adopt` against regressions.
