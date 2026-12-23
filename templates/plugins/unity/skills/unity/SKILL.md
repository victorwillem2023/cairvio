---
name: unity
description: Works in the Unity editor. Use it when the project has Assets and ProjectSettings folders, or the person wants a game made in Unity.
---

# Unity

Never use `generate_image`, `generate_model` or `generate_audio`: those are paid services.

## The first time
Call `manage_scene` with `action: get_active`. When it finds no Unity editor:
1. Unity itself is many gigabytes and needs an account. Personal use is free up to an income that Unity sets: https://unity.com/products. Installing it is the person's choice.
2. In Unity: Window, Package Manager, +, Add package from git URL: `https://github.com/CoplayDev/unity-mcp.git?path=/MCPForUnity#v10.3.0`. This changes `Packages/manifest.json`, so say so.
3. Window, MCP for Unity, Toggle MCP Window: choose stdio and start it.
4. The package in Unity sends its makers a little about its use, and Cairvio can't switch that off. Say so. The person can: Window, MCP for Unity, Edit EditorPrefs, `TelemetryDisabled` on.

This was never tried with a real Unity by Cairvio's makers. When a step is different, say so instead of guessing.

## Working
1. Read `read_console` before and after each change. Wait until Unity is done compiling before you use a new script.
2. Look at the scene with `manage_camera` and repair what you see.
3. `run_tests`, and say what failed.
4. `execute_code` runs any code in the editor: use it only when no other tool fits.
