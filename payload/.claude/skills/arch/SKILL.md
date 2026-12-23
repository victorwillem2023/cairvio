---
name: arch
description: The app's architecture, chosen with the owner in rounds and held by the gate ("/arch design"), or the architecture panel of /advise for one decision that is hard to undo ("/arch one repo or several?"). Read-only. Run from the main folder.
tier: plan
disable-model-invocation: true
---

# /arch design  or  /arch <question>  or  /arch <card number>

**`/arch design`**: the shape the whole app plugs into (modules in tiers, plug-in points, objects or functions), chosen in
rounds with the owner and a board of architects: follow `.claude/skills/arch/design.md`. Everything below is the panel.

This is `/advise architecture <question>`: follow `.claude/skills/advise/SKILL.md` with the architecture panel
(`docs/company/ADVISORS.md`, `docs/run/SCALING.md`, *The architecture board*). Where the advise part is not installed (solo),
only `/arch design` is here: answer a question directly, and say the panel comes with `--with advise`.

- **Use it for what is hard to undo**: a new service or datastore, a platform or provider, a boundary, the repository shape.
- **A small or easily undone question** does not need it: say so, and answer it directly.
- **Calls between services (a service mesh), or agents of other makers**: the kit's library has a guide for each
  (`npm run library -- --show mesh`, `--show a2a`). Bring it into the brief, and into the project only on a yes.
