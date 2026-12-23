---
name: launch
description: Decide and set up where the app runs before its first real deploy ("/launch", "put it online"): the decision record and the plan. Never applies it.
tier: build
disable-model-invocation: true
---

# /launch [card number]

The kit's guide for every decision is `docs/run/LAUNCH.md`, read by the section, in its order. The rest, each read when its
step needs it:
- the edge, DNS and certificates: `docs/run/INFRA.md`; the mesh: `docs/run/MESH.md`;
- CI/CD: `docs/run/CICD.md`; monitoring: `docs/run/MONITORING.md`;
- how a change goes out: `docs/run/IAC.md`; releases and user testing: `docs/run/RELEASES.md`.

Nothing here is tied to one provider: the owner's answers are.

## 0. Only when it is wanted

- For `project.audience: me` with no wish to put it online for others: say in one line that `/launch` is optional (a home
  server, or the computer it runs on, is fine), and stop unless the owner goes on.
- **Start the run stage** when `docs/run/` is not there yet: `node workflow/tools/stage.mjs --enter run` brings its guides and
  the project's run pages (deploy, environments, production, recovery). Say so in one line.

## 1. What we know

Read `docs/PRODUCT.md` (who uses it, how many, where), `docs/STACK.md`, `workflow/guides/SENSITIVE.md` and `sensitive.paths`,
`docs/run/ENVIRONMENTS.md`, `docs/PRODUCTION.md` (what the app already does for production: settings, logs, health, stopping),
`launch` in `workflow/config/project.json` when it is set, and the card when one was named. A cluster chosen: `docs/run/CLUSTER.md` too.

**The kit's library**: `npm run library -- --list` says which guides a project takes only when it needs them, and when each
helps. Several services that call each other: the mesh guide (`mesh`). `--show <name>` reads one from the kit to weigh it
here; `--add <name>` brings it into the project, only on the owner's yes.

Say back in five lines:
- the users and the load expected in the first year;
- where the data may live;
- what must never be lost;
- how long it may be down;
- the budget a month, when the owner said one;
- what it is built on that others may not use yet: `npm run licences` (a source not allowed or not checked; `workflow/guides/LICENCES.md`).

Ask for what is missing, in one message.

## 2. The decisions, one message each

In `docs/run/LAUNCH.md`'s order, 1 to 9. For each: the usual start from the doc, what it costs that day (look the prices
up, and give the date), what would make it change, and one recommendation with the reason.
- Ask only where the answer is not already clear from step 1, and never offer more than three choices.
- The platform and the tool are the owner's: never assume Hetzner, OpenTofu or GitHub because the examples use them.
- **The names** (`docs/CONVENTIONS.md`, *Names of things in the system*): confirm the app code, the environment codes and the
  place codes for the chosen platform now, and the labels every resource carries (`launch.labels`), before any resource exists.

## 3. The record

Write `docs/decisions/<date>-launch.md`: each decision, the choice, the reason, the price that day, and what would change it.
Set `launch` in `workflow/config/project.json`: `platform`, `iac`, `shape`, `database`, `loadBalancer`, `region`, `labels`, and
`credentials` (the names of the environment variables the tool needs, never their values). Stop for the owner's yes.

## 4. The code, in a session

`node workflow/scripts/session.mjs launch --card <n>`. In it:
- `infra/<env>/` stacks in the chosen tool, one per environment, with the names built in one place (`docs/CONVENTIONS.md`);
- state in a bucket, with locking;
- a firewall that refuses all but what `docs/run/NETWORK.md` allows;
- a startup script that passes the infra check (`docs/run/IAC.md`, *Startup scripts*);
- tests with mocked providers, where the tool has them;
- `deploy.environments` (staging, production) with the host's deploy and rollback commands;
- `recovery.drill` with the backup tool's restore command;
- the project docs filled in: `docs/run/ENVIRONMENTS.md`, `docs/run/NETWORK.md`, and `docs/run/RECOVERY.md` (the promises, the
  backups, the runbook rows for this platform).

`npm run infra-check` and the gate pass.

## 5. The first plan

Write each stack's `plan.expect` from the record **before** planning. Then plan:

    npm run infra-plan -- infra/<env>

The owner sets the read-only credentials in their own shell; never ask for the values. Explain the review in plain words:
what will exist, what it costs a month, anything unexpected. Fix and plan again until it passes.

## 6. Hand over

The owner applies, staging first: `npm run infra-apply -- infra/staging` at their own terminal (agents are denied it). Then:
- the first deploy (`/ship` already released the image; the deploy workflow, or the deploy script with `--env staging`);
- the smoke check, the first `npm run drill`, and the uptime check and alert from `docs/run/MONITORING.md`.

Production goes the same way, after the owner has tried staging. Ship the session with `/ship launch` when the owner says done.

## 7. The production phase

A deploy to production is refused until `workflow/levels.json` says `"phase": "production"`. Say once, in plain words, what
that means: from this deploy on, people rely on it, so the gate gets stricter and `/ship` runs the whole suite.
- Show what is still missing (`npm run phase -- --ready production`), as cards to make.
- The switch is theirs: they set the phase, then `node workflow/tools/gate.mjs --update-baseline` takes what the stricter
  checks find today as the starting point (only new findings fail). Never edit the file yourself.

## Never

- Never apply, never run a deploy to production, never write a credential into a file.
- A destroy or replace of anything holding data stops the plan: it is the owner's decision, with a backup first.
