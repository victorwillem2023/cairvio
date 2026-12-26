extends SceneTree
# the game's own rules for its code don't count here
@warning_ignore_start("untyped_declaration", "inferred_declaration", "unsafe_property_access", "unsafe_method_access", "unsafe_cast", "unsafe_call_argument", "return_value_discarded")
## Plays a Godot game by itself, for play.mjs beside this file, which starts it. It is never part of the game.
## Time goes by frame, not by the clock: one frame is 1/60 second of the game, however long this computer needs for it.

const TICK := 1.0 / 60.0
## A computer that draws slower than this draws only the frames of which a picture is kept.
const SLOW := 60

var job: Dictionary
## The game's own helper: state, go, turn and by. Null when it has none.
var helper: Object
var held := {}
## The controller as it stands now: which buttons are down, and how far each stick or trigger is. The keys are [device, button] and [device, axis].
var pad_buttons := {}
var pad_axes := {}
## What the player wanted to do and no button or stick does, told once.
var lacking := {}
## The window lost the person's attention. Then Godot can let go of every key by itself; for a menu inside the game it doesn't.
var let_go := false
var guard_mouse := false
var told_mouse := false
## How long the game itself took for each frame, in thousandths of a millisecond, when job.speed asks.
var times: Array[int] = []

func _initialize() -> void:
	job = JSON.parse_string(OS.get_environment("CAIRVIO_PLAY"))
	_go.call()

func _say(kind: String, what: Variant) -> void:
	# in the order the game gave them
	print("@play ", JSON.stringify({ "kind": kind, "what": what }, "", false))

func _stop(why: String) -> void:
	_say("wrong", why)
	quit(1)

func _go() -> void:
	seed(int(job["seed"]))
	guard_mouse = job["guardMouse"]
	# a game that draws only when something changes would leave this waiting
	OS.low_processor_usage_mode = false
	RenderingServer.render_loop_enabled = false
	if job["pictures"] and guard_mouse:
		DisplayServer.window_set_flag(DisplayServer.WINDOW_FLAG_NO_FOCUS, true)
	root.focus_exited.connect(func() -> void: let_go = true)
	# what starts with the game by itself is ready after this
	await process_frame
	if job["helper"]:
		var code: Script = load(job["helper"])
		if code and code.can_instantiate():
			helper = code.new()
		if helper == null:
			return _stop("%s doesn't load." % job["helper"])
	var main: String = job["scene"] if job["scene"] else str(ProjectSettings.get_setting("application/run/main_scene", ""))
	if not main:
		return _stop("The game has no main scene. Set application/run/main_scene, or give --scene.")
	if change_scene_to_file(main) != OK:
		return _stop("%s can't be opened." % main)
	for i in 3:
		await process_frame
	if current_scene == null:
		return _stop("%s didn't start." % main)
	for t: Array in job["turns"]:
		if not _turn(t[0], t[1]):
			return
	if job.get("who"):
		_say("who", { "players": helper.call("players", current_scene) if _has("players") else {}, "map": helper.call("map", current_scene) if _has("map") else [] })
		quit()
	elif job["pictures"] or job.get("speed"):
		await _look()
	else:
		await _run()

func _has(name: String) -> bool:
	return helper != null and helper.has_method(name)

func _state() -> Dictionary:
	if not _has("state") or current_scene == null:
		return {}
	var s: Variant = helper.call("state", current_scene)
	return s if s is Dictionary else {}

func _turn(key: String, value: float) -> bool:
	if not _has("turn"):
		_stop("To turn a number, the helper needs func turn(game, key, value).")
		return false
	helper.call("turn", current_scene, key, value)
	return true

## One frame of the game.
func _tick() -> void:
	if guard_mouse and Input.mouse_mode != Input.MOUSE_MODE_VISIBLE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		if not told_mouse:
			told_mouse = true
			_say("note", "The game wants the mouse for itself. It doesn't get it here, because it is the person's.")
	var from := Time.get_ticks_usec()
	await process_frame
	if job.get("speed") == "time":
		times.append(Time.get_ticks_usec() - from)

func _event(name: String, down: bool) -> bool:
	if InputMap.has_action(name):
		var a := InputEventAction.new()
		a.action = name
		a.pressed = down
		Input.parse_input_event(a)
		return true
	var code := OS.find_keycode_from_string(name)
	if code == KEY_NONE:
		return false
	var k := InputEventKey.new()
	k.keycode = code
	k.physical_keycode = code
	k.pressed = down
	Input.parse_input_event(k)
	return true

const PAD := { "a": JOY_BUTTON_A, "b": JOY_BUTTON_B, "x": JOY_BUTTON_X, "y": JOY_BUTTON_Y, "lb": JOY_BUTTON_LEFT_SHOULDER, "rb": JOY_BUTTON_RIGHT_SHOULDER, "l3": JOY_BUTTON_LEFT_STICK, "r3": JOY_BUTTON_RIGHT_STICK,
	"up": JOY_BUTTON_DPAD_UP, "down": JOY_BUTTON_DPAD_DOWN, "left": JOY_BUTTON_DPAD_LEFT, "right": JOY_BUTTON_DPAD_RIGHT, "start": JOY_BUTTON_START, "back": JOY_BUTTON_BACK }
const STICKS := { "stick-left": [JOY_AXIS_LEFT_X, -1.0], "stick-right": [JOY_AXIS_LEFT_X, 1.0], "stick-up": [JOY_AXIS_LEFT_Y, -1.0], "stick-down": [JOY_AXIS_LEFT_Y, 1.0],
	"look-left": [JOY_AXIS_RIGHT_X, -1.0], "look-right": [JOY_AXIS_RIGHT_X, 1.0], "look-up": [JOY_AXIS_RIGHT_Y, -1.0], "look-down": [JOY_AXIS_RIGHT_Y, 1.0], "lt": [JOY_AXIS_TRIGGER_LEFT, 1.0], "rt": [JOY_AXIS_TRIGGER_RIGHT, 1.0] }

## What the game listens to on a controller for this action, or null.
func _on_pad(action: String) -> InputEvent:
	for e: InputEvent in InputMap.action_get_events(action):
		if e is InputEventJoypadButton or e is InputEventJoypadMotion:
			return e
	return null

## The actions a key does: those of the game itself, or else the ones Godot has for its buttons on a screen.
func _done_by(key: Key) -> Array:
	var own := []
	var screen := []
	for action: StringName in InputMap.get_actions():
		for e: InputEvent in InputMap.action_get_events(action):
			if e is InputEventKey and (e.physical_keycode == key or e.keycode == key):
				if str(action).begins_with("ui_"):
					screen.append(str(action))
				else:
					own.append(str(action))
				break
	return own if own else screen

func _lacks(name: String) -> void:
	if not lacking.has(name):
		lacking[name] = true
		_say("lacks", name)

func _add(e: InputEvent, buttons: Dictionary, axes: Dictionary) -> void:
	var device := maxi(e.device, 0)
	if e is InputEventJoypadButton:
		buttons[[device, e.button_index]] = true
	else:
		axes[[device, e.axis]] = clampf(axes.get([device, e.axis], 0.0) + signf(e.axis_value), -1.0, 1.0)

## Takes what goes over the controller out of the names, and puts the controller so. What is left are keys and actions.
func _pad(names: Array) -> Array:
	var rest := []
	var buttons := {}
	var axes := {}
	for n: String in names:
		var known := InputMap.has_action(n)
		if not known and n.begins_with("pad-"):
			var part := n.trim_prefix("pad-").split("=")
			if PAD.has(part[0]):
				buttons[[0, PAD[part[0]]]] = true
			elif STICKS.has(part[0]):
				var to: Array = STICKS[part[0]]
				axes[[0, to[0]]] = clampf(axes.get([0, to[0]], 0.0) + to[1] * (float(part[1]) if part.size() > 1 else 1.0), -1.0, 1.0)
			else:
				rest.append(n)
			continue
		if not job.get("pad"):
			rest.append(n)
			continue
		var key := OS.find_keycode_from_string(n)
		if not known and key == KEY_NONE:
			rest.append(n)
			continue
		var found := false
		for action: String in [n] if known else _done_by(key):
			var e := _on_pad(action)
			if e:
				found = true
				_add(e, buttons, axes)
		if not found:
			_lacks(n)
	for at: Array in pad_buttons.keys() + buttons.keys():
		if pad_buttons.has(at) != buttons.has(at):
			var b := InputEventJoypadButton.new()
			b.device = at[0]
			b.button_index = at[1]
			b.pressed = buttons.has(at)
			b.pressure = 1.0 if b.pressed else 0.0
			Input.parse_input_event(b)
	# one that is let go of goes back to the middle
	for at: Array in pad_axes:
		if not axes.has(at):
			axes[at] = 0.0
	for at: Array in axes:
		if pad_axes.get(at, 0.0) != axes[at]:
			var m := InputEventJoypadMotion.new()
			m.device = at[0]
			m.axis = at[1]
			m.axis_value = axes[at]
			Input.parse_input_event(m)
	pad_buttons = buttons
	pad_axes = axes
	return rest

## Holds exactly these keys, and these buttons and sticks of a controller. One that was held and still is stays down.
func _hold(all: Array) -> bool:
	if let_go:
		for at: Array in pad_buttons.keys():
			if not Input.is_joy_button_pressed(at[0], at[1]):
				pad_buttons.erase(at)
		for at: Array in pad_axes.keys():
			pad_axes[at] = Input.get_joy_axis(at[0], at[1])
	var names := _pad(all)
	if let_go:
		let_go = false
		for n: String in held.keys():
			if not (Input.is_action_pressed(n) if InputMap.has_action(n) else Input.is_physical_key_pressed(OS.find_keycode_from_string(n))):
				held.erase(n)
	for n: String in held.keys():
		if n not in names:
			_event(n, false)
			held.erase(n)
	for n: String in names:
		if not held.has(n):
			if not _event(n, true):
				_stop("There is no key, action or part of a controller \"%s\"." % n)
				return false
			held[n] = true
	return true

func _click(at: Vector2) -> void:
	for down: bool in [true, false]:
		var e := InputEventMouseButton.new()
		e.button_index = MOUSE_BUTTON_LEFT
		e.button_mask = MOUSE_BUTTON_MASK_LEFT if down else 0
		e.pressed = down
		e.position = at * Vector2(root.size)
		e.global_position = e.position
		Input.parse_input_event(e)
		await _tick()
		await _tick()

func _by(how: String) -> bool:
	var keys: Variant = helper.call("by", current_scene, how) if current_scene else []
	return _hold(keys if keys is Array else [])

## What it costs to draw this moment, and what it would cost without each part of the game.
func _cost() -> Dictionary:
	await RenderingServer.frame_post_draw
	await process_frame
	await RenderingServer.frame_post_draw
	var calls := 0
	var triangles := 0
	for kind: int in 3:
		calls += root.get_render_info(kind, Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
		triangles += root.get_render_info(kind, Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
	return { "calls": calls, "triangles": triangles }

func _drawn(after: String) -> void:
	RenderingServer.render_loop_enabled = true
	# the game stands still, so only the hidden part makes a difference
	var stood := paused
	paused = true
	var whole := await _cost()
	var top: Node = current_scene
	while top and top.get_child_count() == 1:
		top = top.get_child(0)
	var parts := []
	for part in top.get_children() if top and not job.get("whole") else []:
		if parts.size() == 20:
			break
		if not (part is Node3D or part is CanvasItem or part is CanvasLayer) or not part.visible:
			continue
		part.visible = false
		var left := await _cost()
		part.visible = true
		# a part made in code has no name, but its script does
		var its := str(part.name)
		if its.begins_with("@") and part.get_script() and part.get_script().resource_path:
			its = part.get_script().resource_path.get_file()
		parts.append({ "name": its, "calls": whole["calls"] - left["calls"], "triangles": whole["triangles"] - left["triangles"] })
	paused = stood
	RenderingServer.render_loop_enabled = false
	_say("drawn", { "after": after, "calls": whole["calls"], "triangles": whole["triangles"], "parts": parts })

func _picture(after: String) -> void:
	if job.get("speed") == "time":
		_say("times", { "after": after, "times": times })
		times = []
		return
	if job.get("speed") == "draw":
		await _drawn(after)
		return
	RenderingServer.render_loop_enabled = true
	var from := Time.get_ticks_msec()
	await RenderingServer.frame_post_draw
	var took := Time.get_ticks_msec() - from
	var shot := root.get_texture().get_image()
	# moments that are compared later have to be drawn in the same way each time, so that is settled once
	if not job.get("again") or draws == null:
		draws = job["draw"] if job.get("draw") != null else took < SLOW
	RenderingServer.render_loop_enabled = draws
	var file: String = job["out"].path_join("%02d.png" % _shots)
	_shots += 1
	if shot == null or shot.save_png(file) != OK:
		return _say("wrong", "No picture could be kept in %s." % file)
	var little: Image = shot.duplicate()
	little.resize(16, 9, Image.INTERPOLATE_BILINEAR)
	little.convert(Image.FORMAT_RGB8)
	var data := little.get_data()
	var same := true
	for i in range(3, data.size()):
		if absi(data[i] - data[i % 3]) > 3:
			same = false
			break
	_say("picture", { "after": after, "file": file, "state": _state(), "empty": same, "draw": draws })
var _shots := 1
## Whether the frames in between are drawn too.
var draws: Variant

func _look() -> void:
	await _picture("the start")
	for step: Dictionary in job["steps"]:
		match step["do"]:
			"go":
				if not _has("go"):
					return _stop("To jump to a spot, the helper needs func go(game, spot).")
				_hold([])
				helper.call("go", current_scene, step["what"])
				# things that follow the player, like a camera, need a moment
				for i in 30:
					await _tick()
			"turn":
				if not _turn(step["key"], step["value"]):
					return
				continue
			"click":
				_hold([])
				await _click(Vector2(step["x"], step["y"]))
				for i in 10:
					await _tick()
			_:
				if step["do"] == "by" and not _has("by"):
					return _stop("To play by itself, the helper needs func by(game, how).")
				for i in roundi(step["seconds"] / TICK):
					if not (_by(step["what"]) if step["do"] == "by" else _hold(step["keys"])):
						return
					await _tick()
		await _picture(step["say"])
	quit()

## One whole game without a picture.
func _run() -> void:
	if job["from"]:
		if not _has("go"):
			return _stop("To start at a spot, the helper needs func go(game, spot).")
		helper.call("go", current_scene, job["from"])
	var most := roundi(job["most"] / TICK)
	var state := {}
	var ticks := 0
	while ticks < most:
		state = _state()
		if state.get("end"):
			break
		if not _by(job["by"]):
			return
		await _tick()
		ticks += 1
	state = _state()
	_say("run", { "seconds": snappedf(ticks * TICK, 0.1), "end": str(state["end"]) if state.get("end") else "", "state": state })
	quit()
