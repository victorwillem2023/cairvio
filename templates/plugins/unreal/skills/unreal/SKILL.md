---
name: unreal
description: Works in the Unreal editor. Use it when the project has a .uproject file, or the person wants a game made in Unreal.
---

# Unreal

## The first time
The server is part of Unreal Engine and only there while the editor is open. When you have no tools of it:
1. Unreal is free to make games with, takes tens of gigabytes and asks a share of what a game earns above a limit: https://www.unrealengine.com/license. Installing it is the person's choice.
2. In Unreal: Edit, Plugins: switch on "Unreal MCP" and "All Toolsets", and start the editor again.
3. Edit, Editor Preferences, Agentic Workflows, Model Context Protocol: "Auto Start Server" on, port 8000, path `/mcp`. Keep the address on 127.0.0.1: the server asks nobody who they are.
4. Start a new session, because tools are only looked up at the start.

This was never tried by Cairvio's makers, and Epic calls it an experiment. When a step is different, say so instead of guessing.

## Working
`list_toolsets`, then `describe_tools` for what you need, then `call_tool`. Ask the person to save the project first, take small steps, and look at the result in the editor after each.
