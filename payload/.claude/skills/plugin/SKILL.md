---
name: plugin
description: Make or add the owner's own skills and tools as a plugin ("/plugin <what it should do>", "save this for next time", "can Cairvio also use ...").
tier: fast
---

# /plugin <what it should do, or a folder that is one>

A plugin is one folder with the owner's own skills and tools. It works only after the owner switched it on, and only as they saw it.

1. `cairvio plugin list`: when one there does this already, say so, or change that one in the folder it came from (`look <name>`). For Blender, Godot, Unity,
   Unreal, levels or music: `cairvio plugin free <name>`, then step 7.
2. A folder that is a plugin already: go to step 5.
3. `cairvio plugin new <name>` makes the folder. In the main folder of a project code is not written, so work in a session folder,
   or name a folder outside the project: `cairvio plugin new <name> <folder>`.
4. Fill it in, as small as it can be:
   - `plugin.json`: `description` says in one plain sentence what the owner gets. No other fields than the format has.
   - `skills/<name>/SKILL.md`: `name` is the folder's name; `description` says when to use it; then the steps. Scripts and notes go beside it.
   - `mcp.json`, only when a skill cannot do it: `{ "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json", "mcpServers": { "<tool>": { "type": "stdio", "command": "node", "args": ["server.mjs"] } } }`,
     or `"type": "streamable-http"` with an https `url`. A program keeps its files in `${PLUGIN_DATA}`: a change in its own folder switches it off.
   - Never a key or password in it: say which one it needs and let the owner set it.
5. `cairvio plugin check <folder>` until nothing is left under *Not right yet*. Try a skill's scripts once yourself.
6. `cairvio plugin add <folder>`. It is not on yet.
7. Tell the owner in plain words what it does and what it can reach (the lines under *What it can do*), and where to switch it on:
   in the app under Settings, Plugins, or `cairvio plugin on <name>` in their own terminal. Stop there: the yes is theirs.

Offer a plugin once, in one sentence, when you made something in a session that will be of use again. Never put in it what works
around the gate, a stop point or a sign-off.

**This project's own**: when `.claude/project/plugin.md` exists, read it before you start: it holds this project's own steps and rules for /plugin, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner. The kit's updates never write that file (`.claude/project/README.md`).
