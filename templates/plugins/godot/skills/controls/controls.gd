extends SceneTree
# the game's own rules for its code don't count here
@warning_ignore_start("untyped_declaration", "inferred_declaration", "unsafe_property_access", "unsafe_method_access", "unsafe_cast", "unsafe_call_argument", "return_value_discarded")
## Says what each action of a Godot game listens to, and walks through its screens as a controller does, for controls.mjs beside this file,
## which starts it. It is never part of the game.

var job: Dictionary
var helper: Object
const SIDES := [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]

func _initialize() -> void:
	job = JSON.parse_string(OS.get_environment("CAIRVIO_PLAY"))
	_go.call()

func _say(kind: String, what: Variant) -> void:
	print("@play ", JSON.stringify({ "kind": kind, "what": what }, "", false))

func _wait(frames: int) -> void:
	for i in frames:
		await process_frame

func _go() -> void:
	root.size = Vector2i(int(ProjectSettings.get_setting("display/window/size/viewport_width")), int(ProjectSettings.get_setting("display/window/size/viewport_height")))
	await process_frame
	if job["helper"]:
		var code: Script = load(job["helper"])
		if code and code.can_instantiate():
			helper = code.new()
	var main := str(ProjectSettings.get_setting("application/run/main_scene", ""))
	for screen: Dictionary in job["screens"]:
		var file: String = screen["scene"] if screen["scene"] else main
		if change_scene_to_file(file) != OK:
			_say("wrong", "%s can't be opened." % file)
			return quit(1)
		await _wait(10)
		if screen["at"]:
			await helper.call("go", current_scene, screen["at"])
			await _wait(20)
		if screen == job["screens"][0]:
			# a game can also make its actions in code, so they are read once it runs
			_say("actions", _actions())
		_say("screen", _screen(screen["name"]))
	quit()

func _actions() -> Dictionary:
	var out := {}
	for action: StringName in InputMap.get_actions():
		if str(action).begins_with("ui_") or str(action).begins_with("spatial_editor"):
			continue
		var of := { "key": [], "mouse": [], "pad": [] }
		for e: InputEvent in InputMap.action_get_events(action):
			if e is InputEventKey:
				of["key"].append(e.as_text().trim_suffix(" (Physical)").trim_suffix(" - Physical"))
			elif e is InputEventMouse:
				of["mouse"].append(e.as_text())
			elif e is InputEventJoypadButton:
				of["pad"].append("button %d" % e.button_index)
			elif e is InputEventJoypadMotion:
				of["pad"].append("stick or trigger %d%s" % [e.axis, "+" if e.axis_value > 0.0 else "-"])
		out[str(action)] = of
	return out

func _screen(named: String) -> Dictionary:
	var can: Array[Control] = []
	var never := []
	_find(root, can, never)
	var first := root.gui_get_focus_owner()
	var been := {}
	var next: Array[Control] = []
	if first or can:
		next.append(first if first else can[0])
	while next:
		var c: Control = next.pop_back()
		been[c] = true
		for side: int in SIDES:
			var to := c.find_valid_focus_neighbor(side)
			if to and not been.has(to) and to not in next:
				next.append(to)
	return { "screen": named, "many": can.size(), "first": _named(first) if first else "", "lost": can.filter(func(c: Control) -> bool: return not been.has(c)).map(_named), "never": never }

func _find(node: Node, can: Array[Control], never: Array) -> void:
	for child in node.get_children():
		if child is CanvasItem and not child.visible or child is CanvasLayer and not child.visible:
			continue
		if child is Control and not child.is_in_group("touch") and (child is BaseButton or child is LineEdit or child is TextEdit or child is Slider or child is SpinBox or child is ItemList or child is Tree or child is TabBar):
			if child.focus_mode == Control.FOCUS_ALL:
				if not (child is BaseButton and child.disabled):
					can.append(child)
			elif child is BaseButton and not child.disabled:
				never.append(_named(child))
		_find(child, can, never)

func _named(c: Control) -> String:
	var text: String = c.text if "text" in c and c.text is String else ""
	var at := str(current_scene.get_path_to(c)) if current_scene.is_ancestor_of(c) else str(c.get_path())
	return "%s \"%s\"" % [at, text.left(40)] if text else at
