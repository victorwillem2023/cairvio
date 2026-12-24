---
name: models
description: Set up or change which model does what, hosts, local coding budgets, retry and decomposition by answering questions; edits ~/.cairvio/config.json for you and can be run again any time.
tier: build
disable-model-invocation: true
---

# /models

Sets up or changes your personal model configuration in `~/.cairvio/config.json` (via `cairvio config set` or direct edit) by asking questions, without requiring manual JSON edits. Run it again later to see the current setup in plain words and change one part; keep every setting the owner did not ask to change. Do not create legacy `workflow/config/models.json` files (`cairvio doctor` flags `workflow/config` as stale legacy).

## 1. Look first

Run `cairvio config show --scope user`, check `cairvio.json` for active agents, and read `cairvio skill guide MODELS` (host registration, Antigravity/Gemini 4 lineup, complete local example and the context-size table). Run `cairvio models profiles --json` (every route) and `cairvio models review --json`; if no models are configured yet or validation fails, say what `cairvio models` reports before asking anything. Check which host CLIs answer `--version` (for example `opencode`, `pi`, `codex`) without contacting a provider. Never read, print or write credentials, API keys or private provider files' secrets.

Show the current setup in plain words: which model and host plans, designs, builds/repairs, reviews and does small jobs, local caps, whether retry and decomposition are on.

## 2. Ask what to change

Use AskUserQuestion with the current value as the recommended option where sensible; group related decisions, two rounds at most. Ask only what the config and code do not already answer:

- **Subscriptions first:** which they have (Claude, ChatGPT/Codex, Google AI), how large, and whether a model runs on this computer. Then advise one list that fits them and this project (its phase and size), with one sentence why: best work, balanced, makes the plan last, or builds on this computer. There is one list for all projects; do not add `profiles`, and keep existing ones unless they agree to fold them into it.
- **Models and hosts:** which host runs automatic local builds (`opencode` or `pi`), each role's host binding (`opencode` or `pi` as `provider/model`; Codex roles use `"agent": "codex"`, optionally `"codex": true`, with `model` set to a Codex model id and an explicit `effort`; Claude uses `"agent": "claude"`; Antigravity uses `"agent": "antigravity"` with Gemini 4 canonical ids such as `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-helium`, `gemini-4-hydrogen`, or `gemini-4-orchestrator`), canonical `model` id, whether it is local, context limit and timeout. Use ids the owner names or that the host lists (for example `opencode models`); never invent a provider/model binding or a host variant. Remote roles use `effort: "providerDefault"` (or explicit effort for Codex/Antigravity); local roles need an explicit effort at or below `localCoding.maxEffort`.
- **Task routing:** which role handles routine work (`work`, `next`, `check`, `idea`, `docs`, `lesson`), code and repairs (`build`, `debug`, `complexBuild`, `repair`), creative work such as screens, pictures, music and stories (`ui`; propose the strongest model), and review (`review`, `independentReview`). Change `review` and `independentReview` together. The chosen reviewer counts, also when it builds: a fresh agent then does it. Say that another model may notice more. Set `escalation` only if a read-only diagnosis role should be tried. For Antigravity chats, note that `GEMINI.md` rules take effect immediately and `invoke_subagent` inherits the chat model unless `Model` is passed explicitly.
- **Local budgets and retry:** propose starting values from the context-size table in `MODELS.md` (input estimate plus output cap must fit `contextTokens`, and host variants must cover the caps): for example `maxRetries` 2 (0-3), `maxMinutes` 8 (1-30), `targeted.maxCompilerCorrections` 1, `localCoding.maxOutputTokens` 8192, `difficultRetry.maxOutputTokens` 16384 with `maxUses` 1. When enabling retry, write all required keys `maxRetries` and `maxMinutes`; when writing `localCoding`, include required `maxEffort` and `maxOutputTokens`; `difficultRetry` requires `maxOutputTokens` larger than `maxOutputTokens`, `maxUses` and `on`; `targeted.maxCompilerCorrections` defaults to 0 if omitted, so set it explicitly. Ask whether decomposition should be enabled: defaults are `enabled` false, `filesPerTask` 1, `maxTasks` 16 (at most 64), `maxPromptChars` 12000. Leave `maxContinuations` 0.
- **Provider registration:** if a chosen model is not registered in the host's private config (OpenCode: `~/.config/opencode/opencode.json`; Pi: its own provider settings; Codex: its CLI login/access; Claude/Antigravity: their CLI/app access), explain what to add there and where; never put endpoints, keys or tokens in the repository. Subscription access must be verified as included or billed separately; keep `available: false` until the owner confirms, then set it true. For OpenCode local roles, define effort/output variants in the private config and map them in `variants` (for example `"high": { "base": "high-8k", "raised": "high-16k" }`); a missing variant stops dispatch.

## 3. Write and check

Update `~/.cairvio/config.json` via `cairvio config set` (or write valid JSON using only user-scope keys: `models`, `assignments`, `overrides`, optional `defaultProfile`, `profiles`, `retry`, `localCoding`, `hosts`, `reviewAgent`; roles: `model`, `effort`, `agent`, `opencode`, `pi`, `codex`, `available`, `fallbacks`, `local`, `timeoutSeconds`, `contextTokens`, `variants`). With profiles, `defaultProfile` must name one and every profile must validate; top-level `assignments`/`overrides` may serve as the shared base. Keep roles and unrelated user settings not mentioned by the owner.

Then run:

- `cairvio models profiles` to see every route, and `cairvio doctor` to check config and runtime health.
- `cairvio harness` if generated agent hooks/files need refreshing, and confirm with `cairvio harness --check`.
- If validation reports a field path, fix it before finishing. Do not contact a provider, spend money or start a build.

## 4. Tell the owner

In plain words: which model and host runs each kind of task, local or remote and the caps, whether retry and decomposition are on, and that a fresh chat (or `GEMINI.md` update in Antigravity) is needed for chat-level model guidance to take effect. If a provider or subscription is still unregistered or unverified, name exactly what remains and keep that role `available: false`. Mention they can run `/models` again any time to change these settings.
