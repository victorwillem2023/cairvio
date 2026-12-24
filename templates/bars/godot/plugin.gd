@tool
extends EditorPlugin
## The line between Cairvio's bar and this editor: files in a folder that Cairvio made for it. No port, so nothing else can call in.
## Started without Cairvio it does nothing.
const HERE := "res://addons/cairvio_bar/plugin.cfg"
var _at := OS.get_environment("CAIRVIO_BAR")
var _said := ""
## Answers that aren't written yet.
var _waits := {}
var _hands: RefCounted
var _beats := 0

func _enter_tree() -> void:
	# this stays out of the project's own settings, also when Godot saves them. Cairvio puts back the file as it was
	var on: PackedStringArray = ProjectSettings.get_setting("editor_plugins/enabled", PackedStringArray())
	if on.has(HERE):
		on.remove_at(on.find(HERE))
		ProjectSettings.set_setting("editor_plugins/enabled", on if on else null)
	if _at.is_empty() or not DirAccess.dir_exists_absolute(_at):
		return
	_hands = preload("hands.gd").new()
	var beat := Timer.new()
	beat.wait_time = 0.05
	beat.autostart = true
	beat.timeout.connect(_beat)
	add_child(beat)

## Says whether it is there now: on Windows another program can hold a file for a moment.
func _write(name: String, what: Variant) -> bool:
	var to := _at.path_join(name)
	var f := FileAccess.open(to + ".part", FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(JSON.stringify(what))
	f.close()
	return DirAccess.rename_absolute(to + ".part", to) == OK

func _beat() -> void:
	var w := EditorInterface.get_base_control().get_window()
	var top := EditorInterface.get_edited_scene_root()
	var now := {
		"pid": OS.get_process_id(), "x": w.position.x, "y": w.position.y, "width": w.size.x, "height": w.size.y, "min": w.mode == Window.MODE_MINIMIZED,
		"front": Array(DisplayServer.get_window_list()).any(func(id: int) -> bool: return DisplayServer.window_is_focused(id)),
		"level": top.scene_file_path if top else "", "selected": _hands.selected(top),
		# Godot knows this since 4.7
		"unsaved": not EditorInterface.call("get_unsaved_scenes").is_empty() if EditorInterface.has_method("get_unsaved_scenes") else null,
	}
	# Godot puts its own last view back while it starts, so this comes a moment later
	_beats += 1
	if _beats == 30 and top:
		EditorInterface.set_main_screen_editor("3D" if top is Node3D else "2D")
	var said := JSON.stringify(now)
	if said != _said:
		if _write("now.json", now): _said = said
	for file in DirAccess.get_files_at(_at):
		if not file.begins_with("ask-") or not file.ends_with(".json"):
			continue
		var asked: Variant = JSON.parse_string(FileAccess.get_file_as_string(_at.path_join(file)))
		# one that can't be taken away yet comes back in the next round, and nothing is done twice
		if DirAccess.remove_absolute(_at.path_join(file)) != OK:
			continue
		if asked is Dictionary:
			_waits[file.replace("ask-", "answer-")] = _hands.do(asked, _at)
	for name: String in _waits.keys():
		if _write(name, _waits[name]): _waits.erase(name)
