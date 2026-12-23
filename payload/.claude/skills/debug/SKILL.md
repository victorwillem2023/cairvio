---
name: debug
description: Find why something goes wrong from what the owner saw ("/debug <what happened>", a reference): the cause in the code and a failing test, then the fix.
tier: plan
---

# /debug <what went wrong, in the owner's words>

The aim is the cause, shown, before any fix: a fix for a guess only moves the problem somewhere else. When the owner only
asked why, stop after step 4.

## 1. What was seen

Recover the action, expected result and failure from the report, recent feedback and logs. Ask once only for details still needed to reproduce it:
- the screen and the values they used;
- **the reference** the error showed ("reference 4f2a..."), or the time it happened. A failed call on the page also printed it
  in the browser console: `POST /api/goal 400: ... (reference ...)`.

## 2. Its lines in the log

- **With a reference**: `node workflow/scripts/logs.mjs <topic> --ref <reference>` for a session's server (with no topic,
  `node workflow/scripts/logs.mjs` lists them), or search the main server's output for it.
- **Without one**: `--level warn` around that time.

Read the request's lines in order: the request line (`POST /api/goal 400 12 ms`), what it was doing (`doing=`), the ids, and
the error with its `caused by` chain. The last cause is usually the real one.

No log line at all is a finding in itself: that path logs nothing, and step 5 adds it.

## 3. The place in the code

`npm run map -- --find <word from the error or the doing>`, then the file and line the error's `at` names. Read that function
and what calls it, not the whole file. When `project.repos` links sibling packages, you may inspect a sibling's `docs/MAP.md` and source read-only to trace root causes across the package boundary.

Say the cause in one sentence a person understands, with the evidence: the log line and the code line. Not sure yet: say what
would tell the possible causes apart, and check that first.

## 4. Show it with a check

Once the affected paths are known, run `npm run verify -- --plan --files <paths>`. Reuse or extend an existing failing case in the feature's test file when possible; otherwise add a failing test named for what the app should do ("refuses a race date in the past with that reason") with the values from step 1, run so it fails for the reason found. When a test cannot reach it (a timing, or an outside service), say why, and how it was shown instead.

**A page that gets slow or heavy** (with the ui module), before any script of your own:
- it grows the longer it is used: `node workflow/scripts/memory.mjs <url> --step "<one round, in the page>" --detached` repeats
  the round and says what the page still holds;
- it loads slowly: `node workflow/scripts/weigh.mjs` says which folders, packages and files make the build heavy;
- anything else in a real browser (a flow to walk, pictures of each step): import `openBrowser` from
  `workflow/scripts/browser.mjs` in a short script, never start a browser by hand.

## 5. Then fix it through the usual route

- **A small fix**: the bug route of `/work`: a session folder, the test from step 4 first, `npm run gate`, handed over as
  `.claude/skills/build/try-it.md` says.
- **Anything bigger**: a `bug` card with the cause and the test (`/idea`), so it is planned. The owner asked for this one, so
  it goes on the list at once (no `--unsorted`).

Either way, close the gap that made it hard to find: an error without its `doing` or `cause`, a path that logged nothing, a
catch that swallowed the error (CLAUDE.md, *Requests, errors and logs*).

## 6. Report

For a small fix, give one hand-over. Put the cause, evidence and regression test in *What changed* and the
reproduction in *Try this*. For a larger fix, give the diagnosis and resulting card once, for example

> **Saving a goal fails when the race is today.**
> It fails because the date check counts today as already past; the server log shows it refusing the goal with "date in
> the past". I wrote a test that saves a goal for today, and it failed before the fix. I recorded the fix on #88.

 When the same kind of problem could hide elsewhere, say where,
and offer `/lesson` when it is a rule worth keeping.
