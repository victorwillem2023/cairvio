# Choosing models

Run `/models` to set up or change everything on this page by answering questions: it updates `~/.cairvio/config.json` (via `cairvio config set`), validates it with `cairvio models` and `cairvio doctor`, and can be run again at any time. Personal model routing lives in `~/.cairvio/config.json` (not in legacy `workflow/config/models.json`, which `cairvio doctor` flags as stale).

For workflow commands use `cairvio models <skill>` when models are configured. Append `kind=creative` to `build` for screens, pictures, music and stories (it takes the `ui` role, else the build role), `complexBuild` for complex builds, `designBoard` or `browserIteration` for /ui, and `independentReview builder=<actual model or role>` for independent reviews. Prefer these over skill model hints. If unavailable, name the handoff. Never claim a switch or independent review that did not happen.

Edit `~/.cairvio/config.json` directly or with `cairvio config set`. Run `cairvio models` to validate and list preferences. Use `cairvio models build` for one skill, `cairvio models profiles` to preview all profiles, and add `--profile <name>` or `--json` for one run or machine-readable output. No preview sends code to a provider or buys access.

## Profiles and routing

Profiles are data; names such as `premium`, `hybrid`, `budget` below are examples, not built-in defaults. A project without `profiles` keeps the legacy single-role behaviour. When `profiles` exists, `defaultProfile` is used unless a command passes `--profile`. Only `assignments`, `overrides`, `retry` and `localCoding` may differ per profile; common `models` stay at the top level. Profile objects merge recursively over the base (arrays and scalars replace, explicit `false` and `0` stay).

Profile overlay example (replace IDs, bindings and availability with values verified on your host):

```json
{
  "models": {
    "subscription": { "model": "replace-with-verified-subscription-model", "effort": "providerDefault", "available": false, "local": false, "timeoutSeconds": 420 },
    "flash": { "model": "deepseek-flash", "opencode": "deepseek/deepseek-flash", "effort": "providerDefault", "local": false, "timeoutSeconds": 420 },
    "coder": { "model": "qwen4", "opencode": "localqwen/qwen4", "effort": "high", "local": true, "timeoutSeconds": 180, "contextTokens": 32768, "variants": { "high": { "base": "high-8k", "raised": "high-16k" } } }
  },
  "assignments": {},
  "overrides": {},
  "defaultProfile": "budget",
  "profiles": {
    "premium": { "assignments": { "work": "subscription", "spec": "subscription", "arch": "subscription", "build": "subscription", "debug": "subscription", "review": "flash" }, "overrides": { "complexBuild": "subscription", "repair": "subscription", "escalation": "subscription", "independentReview": "flash" } },
    "hybrid": { "assignments": { "work": "subscription", "spec": "subscription", "arch": "subscription", "build": "coder", "debug": "coder", "review": "subscription" }, "overrides": { "complexBuild": "coder", "repair": "coder", "escalation": "subscription", "independentReview": "subscription" } },
    "budget": { "assignments": { "work": "flash", "spec": "flash", "arch": "flash", "build": "coder", "debug": "coder", "review": "flash" }, "overrides": { "complexBuild": "coder", "repair": "coder", "escalation": "flash", "independentReview": "flash" } }
  },
  "retry": {
    "enabled": true, "maxRetries": 2, "maxMinutes": 8,
    "stopOnRepeatedFailure": true, "stopOnRegression": true, "maxContinuations": 0,
    "targeted": { "enabled": true, "allowGeneratedTestRepair": true, "maxFiles": 1, "maxFeedbackChars": 4000, "maxCompilerCorrections": 1 }
  },
  "localCoding": {
    "maxEffort": "high", "maxOutputTokens": 8192,
    "difficultRetry": { "maxOutputTokens": 16384, "maxUses": 1, "on": ["outputTruncated", "reasoningLimitWithFailure", "progressWithFailures"] }
  }
}
```

### Complete local model example

A full `~/.cairvio/config.json` model section with an OpenCode local builder, a Pi local builder (same canonical model identity), a cloud/DeepSeek role for routine work and review, a disabled subscription role, two profiles and the local retry/decomposition budgets. Adjust every ID, provider binding, variant and limit to what you verified on your host:

```json
{
  "models": {
    "local": {
      "model": "qwen4", "agent": "opencode", "opencode": "localqwen/qwen4",
      "effort": "high", "local": true, "timeoutSeconds": 180, "contextTokens": 32768,
      "variants": { "high": { "base": "high-8k", "raised": "high-16k" } }
    },
    "localpi": {
      "model": "qwen4", "agent": "pi", "pi": "localqwen/qwen4",
      "effort": "high", "local": true, "timeoutSeconds": 180, "contextTokens": 32768
    },
    "flash": {
      "model": "deepseek-flash", "opencode": "deepseek/deepseek-flash",
      "effort": "providerDefault", "local": false, "timeoutSeconds": 420
    },
    "subscription": {
      "model": "replace-with-verified-subscription-model", "opencode": "replace-provider/replace-model",
      "effort": "providerDefault", "available": false, "local": false, "timeoutSeconds": 420
    }
  },
  "assignments": { "work": "flash", "spec": "flash", "arch": "flash", "build": "local", "debug": "local", "review": "flash" },
  "overrides": { "complexBuild": "local", "repair": "local", "escalation": "flash", "independentReview": "flash" },
  "defaultProfile": "local",
  "profiles": {
    "local": {
      "assignments": { "work": "flash", "spec": "flash", "arch": "flash", "build": "local", "debug": "local", "review": "flash" },
      "overrides": { "complexBuild": "local", "repair": "local", "escalation": "flash", "independentReview": "flash" },
      "retry": { "enabled": true, "maxRetries": 2, "maxMinutes": 8 },
      "localCoding": {
        "maxEffort": "high", "maxOutputTokens": 8192,
        "difficultRetry": { "maxOutputTokens": 16384, "maxUses": 1, "on": ["outputTruncated", "reasoningLimitWithFailure", "progressWithFailures"] },
        "decomposition": { "enabled": true, "filesPerTask": 1, "maxTasks": 4, "maxPromptChars": 10000 }
      }
    },
    "subscription": {
      "assignments": { "work": "subscription", "spec": "subscription", "arch": "subscription", "build": "subscription", "debug": "subscription", "review": "flash" },
      "overrides": { "complexBuild": "subscription", "repair": "subscription", "escalation": "subscription", "independentReview": "flash" }
    }
  },
  "retry": {
    "enabled": true, "maxRetries": 2, "maxMinutes": 8,
    "stopOnRepeatedFailure": true, "stopOnRegression": true, "maxContinuations": 0,
    "targeted": { "enabled": true, "allowGeneratedTestRepair": true, "maxFiles": 1, "maxFeedbackChars": 4000, "maxCompilerCorrections": 1 }
  },
  "localCoding": {
    "maxEffort": "high", "maxOutputTokens": 8192,
    "difficultRetry": { "maxOutputTokens": 16384, "maxUses": 1, "on": ["outputTruncated", "reasoningLimitWithFailure", "progressWithFailures"] },
    "decomposition": { "enabled": true, "filesPerTask": 1, "maxTasks": 4, "maxPromptChars": 10000 }
  }
}
```

Role settings: `model` (canonical stable identity used for independence), `effort` (`minimal`..`max` or `providerDefault`), optional `agent`, `opencode` (`provider/model`), `pi` (`provider/model`), `codex`, `available`, `fallbacks`, `local`, positive `timeoutSeconds`, `contextTokens`, and `variants` (requested effort -> host-native variant ID, or `{ "base": "...", "raised": "..." }` so the normal and difficult-retry output budgets each have an explicit host variant; a plain string covers only the base request). Stage overrides are `complexBuild`, `repair`, `escalation`, `designBoard`, `browserIteration` and `independentReview`; missing `repair` inherits `build`, missing `escalation` means handoff. A disabled role (`available: false`) never blocks another profile; an unknown profile, missing role or bad field path stops that route.

### Recommended settings by context size

Preflight accepts a request only when the estimated input (roughly prompt characters / 4 + 256 tokens) plus the role's output cap fits inside the role's `contextTokens`. The host variant's own output limit must cover the cap; a provider clamp stops the loop instead of silently running smaller. These starting points trade prompt size against room for a reply; adjust to the real model and server:

| `contextTokens` | `maxOutputTokens` | `difficultRetry.maxOutputTokens` | `maxEffort` | `timeoutSeconds` | `decomposition` (`filesPerTask` / `maxTasks` / `maxPromptChars`) |
|---|---|---|---|---|---|
| 8192 | 2048 | 4096 | `medium` | 120 | 1 / 2 / 4000 |
| 16384 | 4096 | 8192 | `high` | 180 | 1 / 3 / 8000 |
| 32768 | 8192 | 16384 | `high` | 180-240 | 1 / 4 / 12000-16000 |
| 65536+ | 8192-16384 | 16384-32768 | `high` | 240-420 | 1-2 / 4 / 16000-24000 |

`difficultRetry.maxOutputTokens` must be larger than `maxOutputTokens`, and every local role's effort and variant keys must stay at or below `localCoding.maxEffort`. When `localCoding` is present, `maxEffort` and `maxOutputTokens` are required; `difficultRetry` requires `maxOutputTokens`, `maxUses` and `on`. With `retry.enabled: true`, `maxRetries` and `maxMinutes` are required, and `targeted.maxCompilerCorrections` defaults to 0 unless set. Decomposition tasks are bounded by `maxTasks` (at most 64) and share the `maxMinutes` deadline; they do not consume `maxRetries` repair slots, so allow enough minutes for one task per file group.

## Local coding and retries

`localCoding.maxEffort` caps requested and effective local effort (including variants); `providerDefault` is refused for local roles when a ceiling is set, and failures or the complex-build heuristic never raise effort. Local coding uses `maxOutputTokens` on ordinary requests; a qualifying `localCoding.difficultRetry` repair may use the larger cap up to `maxUses` times while repair slots remain (all configured triggers share that one counter). `maxContinuations` is validated but has no effect yet (truncation stops or uses one `difficultRetry`). Remote/subscription roles keep their own effort and limits.

`npm run build:loop -- <card> [--profile <name>] [--dry-run] [--json] [--resume] [--confirm-remote]` runs one approved implementation turn in a session worktree, owns validation and repair (never a nested `/build`) and stops for owner verification before commit, push or ship:

1. Requires the approved session plan, a clean baseline and a green baseline; path-triggered checks such as lint run even on an empty diff (a red baseline stops before any model call).
2. Validates in order: patch scope/syntax, typecheck (dependent tests are skipped on failure), tests and due checks, then the full gate.
3. Targeted repair keeps the smallest implicated scope: only the affected production file or one named generated test (with production hashes frozen), rejects outside-scope files, weakened assertions, skips and edits outside the test span, and reverts a rejected compiler patch before one narrower compiler correction within its sublimit. It never weakens acceptance criteria.
4. A passing candidate goes to a fresh independent reviewer that has not seen the work: the reviewer the owner chose, also when that model wrote it (it then says so). Review blockers consume a remaining repair slot. Without an eligible reviewer the loop stops closed.
5. Stops on success, deadline, retry budget, repeated failures, regressions, truncation without a permitted raised retry, timeout/quota/unavailable provider, malformed response or ambiguous evidence. Local-to-cloud fallback is refused. State, counters, writer history and sanitized events live in private Git storage; `--resume` continues with the remaining budget, and a profile switch (`--resume --profile <name>`) cannot add slots or time and requires `--confirm-remote` when it introduces a new remote disclosure.

With retry missing or disabled, `/build` keeps its normal path. When enabled, `/build` invokes `npm run build:loop -- <card>` once, or prints that command as the handoff if the host cannot run it. `--dry-run` reports routing, scope, budgets and missing capabilities without launching a provider or touching tracked files. A red baseline may be measured only in a disposable benchmark with `--allow-red-baseline`; it is reported as baseline-blocked and never passes the production gate.

### Resume and checkpoints

State lives under the worktree's private Git storage (`git rev-parse --git-path workflow-build-loop`, never tracked): `state.json` (profile, counters, limits, writer history, approved-plan hash, tasks), snapshots of candidates, and `events.jsonl` (sanitized events only, never prompt text, reasoning or credentials). On `--resume` the runner verifies HEAD and the recorded candidate snapshot against the worktree; an owner edit or branch move stops with `workspace-changed` or `base-changed` and preserves both. A dispatch left pending by an exit is counted, not replayed; `--resume` continues after it. A passed state returns `passed` only while HEAD and the candidate still match; changed workspace or base reports a stop. Profile switching on `--resume` keeps spent counters and writer history, may only tighten limits and deadline, and requires `--confirm-remote` for any newly introduced remote role. `--dry-run` shows routing, scope, budgets and planned tasks (with decomposition) and exits before any provider call or write.

### Automatic decomposition

`localCoding.decomposition` runs a local build in fresh single-file or small-file tasks instead of one large writer turn. It is active only when `enabled: true`, the initial writer route is local (`"local": true`), and the card has no existing loop state yet; a remote initial writer keeps the normal one-turn path.

- **File list:** tasks come from the top-level bullet paths under `## Files that change` in the approved spec/plan (backticked paths, or plain first tokens that look like a path such as `src/b.ts` or `Dockerfile`), or the plan's `Touches:` line when there is no such section, in plan order, each file once. Globs, folders with a trailing slash, absolute paths, backslashes, `:` and `.`/`..` segments are rejected before dispatch with `invalid-task-scope`, and a plan with no explicit files stops the same way.
- **Defaults and limits:** when the `decomposition` object is present, missing keys default to `enabled: false`, `filesPerTask: 1`, `maxTasks: 16`, `maxPromptChars: 12000`. `filesPerTask`, `maxTasks` and `maxPromptChars` must be positive integers; `maxTasks` cannot exceed 64. Unknown keys are invalid.
- **Task prompts:** each task gets a fresh writer prompt with its own files (`filesPerTask` per task) and the shared requirements. Other tasks' file bullets and their nested notes are removed; the plan's shared requirements, acceptance criteria and tests stay. If any task prompt exceeds `maxPromptChars`, the loop stops with `task-too-large` before dispatch (and `--dry-run` rejects it the same way).
- **Budget and deadline:** every task is a dispatch recorded in counters, writer history and events; task dispatches do not consume `maxRetries` repair slots. `maxTasks` (at most 64) caps how many tasks can be created, and all tasks plus later repairs share the `maxMinutes` deadline. Repairs after the tasks still use the normal retry budget.
- **Validation and review:** after the last task, validation runs once over all changed files, then the normal targeted repair and one fresh independent review of the passing candidate. A failed or truncated task stops the loop; `--resume` keeps completed tasks, retries only the current task as a counted repair, and does not redo earlier files.
- **Hosts:** OpenCode runs decomposed tasks with its normal build command. Pi decomposed tasks disable shell and limit edits to the task's files (read-only elsewhere). Both get sanitized events and the same timeout and output-cap rules as ordinary dispatches.
- **Preview:** `npm run build:loop -- <card> --dry-run --json` lists the planned `tasks` without dispatching.

## Build size and availability

`cairvio models build` recommends `complexBuild` at review size (tracked diff), for sensitive paths (including untracked files), or after two failed fixes (`attempts=2`). Before coding pass `effort=large`; labels needing a spec also qualify. Explicit `complexBuild` wins. Add `"fallbacks": ["secondary"]` for ordered alternatives; local writers never silently fall back to remote roles. Set `"available": false` on unusable roles. For one command append `available=id1,id2` or `--opencode` to limit choices to `opencode models` output; a listing cannot verify quota or a successful request. With no eligible role the command stops. Pass the actual writer identity to review.

## Claude 5.6 and Fable 5.2

For Claude roles, set `"agent": "claude"` (also inferred from `claude-*` IDs) and use canonical IDs:

- `claude-opus-5-6` — default for complex coding, UI/screenshots, bug fixes (`medium` effort; `low` for fast back-and-forth; `high` for hard architecture/specs). Retest effort levels rather than carrying Opus 5.5 settings over.
- `claude-sonnet-5-6` — faster, lower-cost option for well-scoped coding and quick back-and-forth (`low` or `medium` effort).
- `claude-fable-5-2` — leading teams of agents or long unattended orchestration runs.
- `claude-haiku-5-5` — high-volume, lightweight chores (`/next`, `/idea`, `/docs`, `/check`).

Pair Claude builders with a Gemini/Codex `independentReview` role (and vice versa) for cross-family review.

## Antigravity and Gemini 4

For Antigravity roles, set `"agent": "antigravity"` (also inferred from `gemini-*` and `orchestrator` IDs) and use canonical Gemini 4 IDs:

- `gemini-4-carbon` — top-tier reasoning for architecture, complex builds, or deep reviews
- `gemini-4-neon` — balanced daily driver for `/work`, `/build`, and `/spec`
- `gemini-4-helium` — faster/lighter tier for routine checks, `/next`, and `/docs`
- `gemini-4-hydrogen` — lightest tier for high-volume or trivial tasks
- `gemini-4-orchestrator` — multi-step orchestration and planning

Example `~/.cairvio/config.json` snippet:

```json
{
  "models": {
    "neon": { "model": "gemini-4-neon", "agent": "antigravity", "effort": "medium" },
    "carbon": { "model": "gemini-4-carbon", "agent": "antigravity", "effort": "high" },
    "helium": { "model": "gemini-4-helium", "agent": "antigravity", "effort": "low" }
  },
  "assignments": { "next": "helium", "work": "neon", "build": "neon", "arch": "carbon", "review": "carbon" },
  "overrides": { "complexBuild": "carbon", "independentReview": "carbon" }
}
```

In Antigravity chats, `GEMINI.md` instructions take effect immediately for the active chat, while `invoke_subagent` inherits the current chat model unless `Model` is passed explicitly. The `independentReview` role counts as chosen; one with another canonical `model` than the writer may notice more.

## Native settings and host registration

Claude, Gemini and active Codex chats use the recommendation as a handoff. Keep provider registrations, endpoints and credentials in the host's private registry (environment/file references, never in the repository). Verify included subscription access versus separate API billing before enabling a model; a login alone does not prove access. In the examples above the subscription role stays `available: false` until verified, and the placeholder is never dispatched. The `/models` skill asks for these values and can guide the registration, but never writes credentials into the project.

Set `agent` per role. For Pi use `"agent": "pi", "pi": "provider/model"`. Pi starts fresh, receives the prompt on stdin and applies `effort` through `--thinking`. The budget extension sets `max_tokens`, `max_completion_tokens` or `max_output_tokens` per request. Verify provider support. Read-only Pi disables tools. Decomposed Pi disables shell access.

For OpenCode use `"agent": "opencode", "opencode": "provider/model"`. Define effort and output limits as private `opencode.jsonc` variants and map them in `variants`. Missing required mappings stop dispatch. The adapter uses a private prompt file. Both hosts record sanitized events and enforce timeouts. Set `agent` explicitly with dual bindings and keep the same `model` identity across hosts to prevent self-review.

By default interactive OpenCode commands inherit the chat model; run `cairvio harness` to sync generated agent files and confirm with `cairvio harness --check`. The build loop always passes the resolved model explicitly. Add `"opencode"` to a role only with an actually available provider; `"codex": true` pins matching Codex agents.
