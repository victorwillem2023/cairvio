---
name: shape
description: Ask whether an idea is worth building before any plan ("/shape 14", "/shape <idea>"): the problem, the first users, the smallest version, the sign.
tier: build
---

# /shape <card number>  or  /shape <an idea in a sentence>

Ten minutes of questions that can save weeks of building the wrong thing. Write no code and no spec. Ask in the owner's
words, one batch of questions at a time (AskUserQuestion, with your best guess as the first option), and skip what the card or
`docs/PRODUCT.md` already answers.

## 0. Fit the questions to the project

`project.audience` in `workflow/config/project.json` says who it is for.
- **`me`** (personal, learning, a hobby): ask only for the smallest useful version and the sign that it works for the owner.
  Never argue that it already exists or will not sell: wanting it is the reason.
- **`team` or `customers`**: ask all the questions.

Either way, "something like it exists" is a fact to say once, with what it means (copy what works, or differ on purpose):
never a verdict, and never repeated.

## 1. Read

The card (`npm run board -- --show <n>`) and `docs/PRODUCT.md`, the product's own answers to these questions.

## 2. Ask what is not yet answered

- **The problem**: what goes wrong for whom, today, in one sentence; how often; what it costs them (time, money, risk).
- **Today instead**: what those people do now (a spreadsheet, another app, nothing). If they do nothing, is it a real problem?
- **The first ten users**: who, by name or by the place where they gather; how you will reach them; would they use it this month?
- **The smallest useful version**: the one thing it must do for those ten to use it, and what is left for later.
- **How far it reaches first**: the area, data or people the first version covers, where the first ten are (Europe, not
  the world), with what the next step out would take (data, hosting, time). The bigger aim stays, written as a later goal.
- **How we will know it worked**: one sign you can see within weeks (people come back weekly, ten plans made, a sentence
  someone says), and when you will look.
- **When to stop**: what would make you drop it or change course (nobody uses it after a month, the data cannot be had).

For a feature inside a working product, ask the same questions in small: whose problem, what they do now, the smallest
version, the sign it worked, and the stop rule.

## 3. Say what you think

Plainly, in three lines: is it worth building now, later or not, and why. A reach bigger than the first ten need is said, with
the smaller one you suggest. Name the riskiest assumption, and whether a spike
(`/spike`) should test it first. The owner decides.

**Could AI make it better?** One line, and only when both hold:
- a use in `workflow/guides/AI-AGENTS.md` (*Where AI could make the app better*) fits the smallest version or a later one;
- the project's rules let the data it needs go to a model. The rules come first: say so when they rule it out.

Say what the person would get, in plain words, and that it is a choice for later or for `/spec`, never the reason to build.
Nothing fits: say nothing.

## 4. Write it down, on the owner's yes

- **A card**:
  - A comment that starts with **Pitch**, holding the answers (`/spec` looks for it before a large card). Add it with
    `npm run board -- --comment <n> --body-file <file>`.
  - The labels: one `value: ...` (the owner's, from the answers), and one `effort: ...` that you estimate from the smallest
    version and the code it touches (`npm run map -- --find <word>`). `npm run board -- --rate <n> value <word>` and
    `--rate <n> effort <word>` replace any old one.
  - `first version`, when it belongs in the smallest useful version: `npm run board -- --tag <n> "first version"`.
- **A new product** (from `/setup`): the answers become `docs/PRODUCT.md`, and the smallest version becomes the first cards.
  Each gets its `Depends on: #n` line where it needs another first: the rules before the screen that shows them, the store and
  sign-in before anything is saved. Then show the owner `npm run board -- --graph`: the order of work is that tree. Before the first card, `/arch design` chooses the shape it plugs into.
- **Shaping a card**: say what it needs first, and write it down (`npm run board -- --depends <n> <m>`).

## 5. Report

Confirm the labels set and mention any change to the agreed verdict. Give one next step, `/spike <n>` for the riskiest assumption, or `/work <n>`.

**This project's own**: when `.claude/project/shape.md` exists, read it before you start: it holds this project's own steps and rules for /shape, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner. The kit's updates never write that file (`.claude/project/README.md`).
