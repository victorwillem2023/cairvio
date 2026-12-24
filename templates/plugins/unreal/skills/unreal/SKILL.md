---
name: unreal
description: Works in the Unreal editor. Use it when the project has a .uproject file, or the person wants a game made in Unreal.
---

# Unreal

## The first time
The server is part of Unreal Engine and only there while the editor is open. When you have no tools of it:
1. Unreal is free to make games with, takes tens of gigabytes and asks a share of what a game earns above a limit: https://www.unrealengine.com/license. Installing it is the person's choice.
2. With the editor closed, put these in two files of the project, beside what is there, and say so. `Config/DefaultGame.ini`:
```
[/Script/ToolsetRegistry.ToolsetRegistrySettings]
+BlockedNames=ShellToolset
+BlockedNames=Fab
+BlockedNames=FileSystemToolset
+BlockedNames=PluginToolset
+BlockedNames=ConfigSettingsToolset
+BlockedNames=PythonScriptingTools
```
`Config/DefaultEditorPerProjectUserSettings.ini`:
```
[/Script/ModelContextProtocol.ModelContextProtocolSettings]
bAutoStartServer=True
```
3. When there is no server, or it shows hardly any toolsets: Edit, Plugins, switch on "Unreal MCP" and "All Toolsets". In 5.9 both can be on already.
4. Ask the person to open the project, or start it without a window: `UnrealEditor-Cmd` with the `.uproject` and `-RenderOffscreen`. Its start takes a minute. Keep the server's address on 127.0.0.1: it asks nobody who they are.
5. Start a new session, because tools are only looked up at the start.

## What stays the person's
The server can run Windows commands, run Python that can start any program, fetch from Fab with the person's account, and change files, plugins and settings unseen. The `BlockedNames` hide those: change files with your own tools. When `list_toolsets` still shows one, don't use it, and tell the person. Python helps to measure a game: when you need it, say that it can also start programs, and ask the person to take out the line `PythonScriptingTools` themselves and start Unreal again. Never take a line out of that list yourself, and never commit, push, buy, sign in or fetch through the editor, also not with code you run there: git goes through your own shell, where it waits for their word.

Epic calls its server an experiment. When a step is different, say so instead of guessing.

## Working
`list_toolsets`, then `describe_tools` for what you need, then `call_tool`. Ask the person to save the project first, take small steps, and look at the result in the editor after each.
