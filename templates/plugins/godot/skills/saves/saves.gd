extends SceneTree
# the game's own rules for its code don't count here
@warning_ignore_start("untyped_declaration", "inferred_declaration", "unsafe_property_access", "unsafe_method_access", "unsafe_cast", "unsafe_call_argument", "return_value_discarded")
## Has a Godot game save, or open a save, for saves.mjs beside this file, which starts it. It is never part of the game.

var job: Dictionary
var helper: Object

func _initialize() -> void:
	job = JSON.parse_string(OS.get_environment("CAIRVIO_PLAY"))
	_go.call()

func _say(kind: String, what: Variant) -> void:
	print("@play ", JSON.stringify({ "kind": kind, "what": what }, "", false, true))

func _stop(why: String) -> void:
	_say("wrong", why)
	quit(1)

func _wait(frames: int) -> void:
	for i in frames:
		await process_frame

func _go() -> void:
	_say("place", OS.get_user_data_dir())
	if job["do"] == "where":
		return quit()
	seed(int(job["seed"]))
	await process_frame
	var code: Script = load(job["helper"])
	if code and code.can_instantiate():
		helper = code.new()
	if helper == null:
		return _stop("%s doesn't load." % job["helper"])
	var main: String = job["scene"] if job["scene"] else str(ProjectSettings.get_setting("application/run/main_scene", ""))
	if not main or change_scene_to_file(main) != OK:
		return _stop("The main scene of the game can't be opened.")
	await _wait(5)
	if current_scene == null:
		return _stop("%s didn't start." % main)
	if job["do"] == "save":
		await helper.call("save", current_scene, job["moment"])
	else:
		await helper.call("open", current_scene)
	# the game can go on to another scene, or write its file a little later
	await _wait(30)
	if current_scene == null:
		return _stop("The game has no scene any more after this.")
	var saved: Variant = await helper.call("saved", current_scene)
	if not saved is Dictionary or saved.is_empty():
		return _stop("func saved(game) gives nothing. It says what a player has to find back, like { \"coins\": 12 }.")
	_say("saved", _plain(saved))
	quit()

## Without INF and NAN: a file can't hold those, and each Godot writes them in its own way.
func _plain(v: Variant) -> Variant:
	if v is float and not is_finite(v):
		return null
	if v is Array:
		return v.map(_plain)
	if v is Dictionary:
		var out := {}
		for key in v:
			out[key] = _plain(v[key])
		return out
	return v
