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

## Holds exactly these keys. One that was held and still is stays down.
func _hold(names: Array) -> bool:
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
				_stop("There is no key or action \"%s\"." % n)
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
