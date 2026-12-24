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
## When it last said how it stands: each second, so Cairvio sees that this doesn't hang.
var _told := 0
## What Godot saved itself, and when. Another change of an open level came from outside, and the next save wipes that out.
var _saves := {}
## Where the window was in the last frame, and when it last moved. The bar is away while it moves.
var _place := Rect2i()
var _moved := 0
var _moving := false

func _enter_tree() -> void:
	# this stays out of the project's own settings, also when Godot saves them. Cairvio puts back the file as it was
	var on: PackedStringArray = ProjectSettings.get_setting("editor_plugins/enabled", PackedStringArray())
	if on.has(HERE):
		on.remove_at(on.find(HERE))
		ProjectSettings.set_setting("editor_plugins/enabled", on if on else null)
	if _at.is_empty() or not DirAccess.dir_exists_absolute(_at):
		return
	_hands = preload("hands.gd").new()
	# not in every Godot 4
	if has_signal("scene_saved"): connect("scene_saved", _saved)
	resource_saved.connect(func(r: Resource) -> void: _saved(r.resource_path))
	var beat := Timer.new()
	beat.wait_time = 0.05
	beat.autostart = true
	beat.timeout.connect(_beat)
	add_child(beat)

func _saved(path: String) -> void:
	_saves.erase(path)
	_saves[path] = FileAccess.get_modified_time(path)
	while _saves.size() > 50: _saves.erase(_saves.keys()[0])

## Looked at in each frame, because a bar that comes a moment later looks loose.
func _process(_delta: float) -> void:
	if _hands == null:
		return
	var w := EditorInterface.get_base_control().get_window()
	var place := Rect2i(w.position, w.size)
	if place != _place:
		var first := _place == Rect2i()
		_place = place
		if first: return
		_moved = Time.get_ticks_msec()
		if not _moving:
			_moving = true
			_beat()
	elif _moving and Time.get_ticks_msec() - _moved > 150:
		_moving = false
		_beat()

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
		"pid": OS.get_process_id(), "x": w.position.x, "y": w.position.y, "width": w.size.x, "height": w.size.y, "min": w.mode == Window.MODE_MINIMIZED, "moving": _moving,
		"front": Array(DisplayServer.get_window_list()).any(func(id: int) -> bool: return DisplayServer.window_is_focused(id)),
		"level": top.scene_file_path if top else "", "selected": _hands.selected(top),
		# Godot knows this since 4.7
		"unsaved": not EditorInterface.call("get_unsaved_scenes").is_empty() if EditorInterface.has_method("get_unsaved_scenes") else null,
		"saved": _saves,
	}
	# Godot puts its own last view back while it starts, so this comes a moment later
	_beats += 1
	if _beats == 30 and top:
		EditorInterface.set_main_screen_editor("3D" if top is Node3D else "2D")
	var said := JSON.stringify(now)
	if (said != _said or Time.get_ticks_msec() - _told > 1000) and _write("now.json", now):
		_said = said
		_told = Time.get_ticks_msec()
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
