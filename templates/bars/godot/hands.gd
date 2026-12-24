@tool
extends RefCounted
## Reads the open level and changes it. A change is plain data: it can't hold code. Only what the agent in the chat handed over (`files`) can name files of
## this game, because that agent made them with the person's own yes. The quick one in the bar has read names and texts of the level, and never can.
const MOST := 300
## What may be made new: things that stand in a level.
const STANDS: Array[StringName] = [&"Node2D", &"Node3D", &"Control"]

## Where a part of a screen stands, from the last one to put back to the first.
const PLACED: Array[String] = ["offset_bottom", "offset_right", "offset_top", "offset_left", "anchor_bottom", "anchor_right", "anchor_top", "anchor_left", "grow_vertical", "grow_horizontal", "anchors_preset", "layout_mode"]
## Whether these changes may name files of the game.
var _files := false
## The last change of the bar: in which level, and how far its history was then.
var _last := []
## The levels that are open: which node it is, what its file held as Godot knows it, and whether something changed since. The history it listens to comes last.
var _open := {}
## Files that Godot writes along with a level when they were changed in it, like a style or a material: all there are, and what the ones in use held as Godot knows it.
var _others := PackedStringArray()
var _held := {}
## What they said yes to saving over, as those files were then.
var _yes := {}
## What Cairvio put in: its id, in which history, how far that was then, its name there, and whether it was taken back since.
var _put := []

func do(asked: Dictionary, at: String) -> Dictionary:
	match asked.get("what"):
		"look": return look(asked)
		"change": return change(asked)
		"picture": return picture(at)
		"save": return save(asked)
		"undo": return undo()
		"front": return front()
		"take": return take(asked)
		"place": return place(asked)
		"aside": return aside()
	return _fail("Cairvio asked something this doesn't know.")

## Another version of the game takes the place of this window, or the other way round.
func place(asked: Dictionary) -> Dictionary:
	var w := EditorInterface.get_base_control().get_window()
	if w.mode != Window.MODE_WINDOWED: w.mode = Window.MODE_WINDOWED
	w.position = Vector2i(int(asked.get("x", w.position.x)), int(asked.get("y", w.position.y)))
	if asked.get("full"): w.mode = Window.MODE_MAXIMIZED
	else: w.size = Vector2i(int(asked.get("width", w.size.x)), int(asked.get("height", w.size.y)))
	return { "done": 1 }

func aside() -> Dictionary:
	EditorInterface.get_base_control().get_window().mode = Window.MODE_MINIMIZED
	return { "done": 1 }

## Has Godot look for new files, and says whether it took them all in.
func take(asked: Dictionary) -> Dictionary:
	var files := EditorInterface.get_resource_filesystem()
	if asked.get("start"):
		files.scan()
		return { "done": 0 }
	return { "done": 0 if files.is_scanning() or (files.has_method("is_importing") and files.call("is_importing")) else 1 }

func _fail(why: String) -> Dictionary:
	return { "wrong": why }

func selected(top: Node) -> Array:
	return [] if top == null else EditorInterface.get_selection().get_selected_nodes().filter(func(n: Node) -> bool: return n == top or top.is_ancestor_of(n)).map(func(n: Node) -> String: return str(top.get_path_to(n)))

func _print(path: String) -> String:
	return FileAccess.get_md5(path) if FileAccess.file_exists(path) else ""

## Looks which levels are open, and how their files were then. One that is opened again is another node.
func seen() -> void:
	var here := EditorInterface.get_edited_scene_root()
	# not in every Godot 4
	for top: Node in (EditorInterface.call("get_open_scene_roots") if EditorInterface.has_method("get_open_scene_roots") else [here]):
		if top == null or top.scene_file_path.is_empty(): continue
		var path := top.scene_file_path
		if not _open.has(path) or _open[path][0] != top.get_instance_id(): _open[path] = [top.get_instance_id(), _print(path), false, null]
		if top != here or _open[path][3]: continue
		var all := EditorInterface.get_editor_undo_redo()
		var past := all.get_history_undo_redo(all.get_object_history_id(top))
		var its: Array = _open[path]
		its[3] = past
		# counting its steps isn't enough: another change after a Ctrl+Z gives the same number
		past.version_changed.connect(func() -> void: its[2] = true; _back(past))

## Sees a Ctrl+Z on what Cairvio put in, and a redo of that. Each step gives a sign of its own.
func _back(past: UndoRedo) -> void:
	for p: Array in _put:
		if p[1] != past.get_instance_id(): continue
		if past.get_version() < p[2]: p[4] = true
		elif p[4] and past.get_version() == p[2] and past.get_current_action_name() == p[3]: p[4] = false

func undone() -> Array:
	return _put.filter(func(p: Array) -> bool: return p[4]).map(func(p: Array) -> String: return p[0])

## Finds the files that go along with a level. Levels and scripts aren't among them, and what Godot imports it never writes.
func files() -> void:
	_others.clear()
	var left := [EditorInterface.get_resource_filesystem().get_filesystem()]
	while left:
		var d: EditorFileSystemDirectory = left.pop_back()
		if d == null: continue
		for i: int in d.get_subdir_count(): left.append(d.get_subdir(i))
		for i: int in d.get_file_count():
			var path := d.get_file_path(i)
			if path.get_extension() not in ["tscn", "scn", "gd", "cs", "gdextension"] and not FileAccess.file_exists(path + ".import"): _others.append(path)
	# one that was thrown away or got another name
	for path: String in _held.keys():
		if not _others.has(path): _held.erase(path)

## Looks which of them came in use. Godot gives no sign of that, so this is done now and then.
func used() -> void:
	for path: String in _others:
		if not ResourceLoader.has_cached(path): _held.erase(path)
		elif not _held.has(path): _held[path] = _print(path)

## The ones that a save writes too. Before Godot 4.7 that can't be told, so there it is every one in use.
func _edited() -> Array:
	used()
	return _held.keys().filter(func(p: String) -> bool: return not EditorInterface.has_method("is_object_edited") or _touched(load(p)))

## Also when only a part inside it was changed, like the colours of a picture that Godot draws.
func _touched(v: Variant, deep := 0) -> bool:
	if v is Array: return v.any(func(x: Variant) -> bool: return _touched(x, deep))
	if v is Dictionary: return _touched(v.values(), deep)
	if v is not Resource or deep > 12 or (deep and not v.is_built_in()): return false
	return EditorInterface.call("is_object_edited", v) or v.get_property_list().any(func(p: Dictionary) -> bool: return p.usage & PROPERTY_USAGE_STORAGE and p.type in [TYPE_OBJECT, TYPE_ARRAY, TYPE_DICTIONARY] and _touched(v.get(p.name), deep + 1))

## Whether two values would be the same in a file.
func _same(a: Variant, b: Variant, deep := 0) -> bool:
	if deep > 12 or typeof(a) != typeof(b): return false
	if a is Array: return a.size() == b.size() and range(a.size()).all(func(i: int) -> bool: return _same(a[i], b[i], deep + 1))
	if a is Dictionary: return a.size() == b.size() and a.keys().all(func(k: Variant) -> bool: return b.has(k) and _same(a[k], b[k], deep + 1))
	if a is not Object: return var_to_str(a) == var_to_str(b)
	if a == null or b == null: return a == b
	if a is not Resource or b is not Resource or a.get_class() != b.get_class(): return false
	# one with a file of its own is only named here
	if deep and (not a.is_built_in() or not b.is_built_in()): return a.resource_path == b.resource_path
	# a list can be longer in the file, like the colours in a theme
	var kept := func(r: Resource) -> int: return r.get_property_list().filter(func(p: Dictionary) -> bool: return p.usage & PROPERTY_USAGE_STORAGE).size()
	return kept.call(a) == kept.call(b) and a.get_meta_list() == b.get_meta_list() and a.get_property_list().all(func(p: Dictionary) -> bool: return not p.usage & PROPERTY_USAGE_STORAGE or p.name in ["resource_path", "resource_scene_unique_id"] or _same(a.get(p.name), b.get(p.name), deep + 1))

## Whether this file holds something else than Godot knows. What Godot wrote itself, with Ctrl+S, is the same as what it has open.
func _elsewhere(path: String) -> bool:
	var at := _print(path)
	if at == _held[path]: return false
	var there := ResourceLoader.load(path, "", ResourceLoader.CACHE_MODE_IGNORE) if at else null
	if there == null or not _same(load(path), there): return true
	_held[path] = at
	return false

## Godot saved this one.
func saved(path: String) -> void:
	_yes.erase(path)
	if _held.has(path): _held[path] = _print(path)
	if not _open.has(path): return
	_open[path][1] = _print(path)
	_open[path][2] = false

## A level was saved, and Godot wrote what goes along with it, without a word about that.
func along() -> void:
	for path: String in _held: _elsewhere(path)

## Why this one can't be saved by itself, or nothing.
func _stops(path: String) -> Dictionary:
	# without a file yet Godot has to ask where it goes
	if path.is_empty():
		return _fail("This level has no file yet. Save it once in Godot with Ctrl+S. After that Cairvio does it.")
	if _yes.get(path, "-") != _print(path) and (_elsewhere(path) if _held.has(path) else _open.has(path) and _print(path) != _open[path][1]):
		return { "wrong": "%s was changed outside Godot too, so Cairvio didn’t save over that." % path.get_file(), "beside": path }
	# Godot says it went well too when it couldn't write
	if (not _held.has(path) or EditorInterface.has_method("is_object_edited")) and FileAccess.file_exists(path) and FileAccess.open(path, FileAccess.READ_WRITE) == null:
		return _fail("%s can’t be written now, so it isn’t saved yet." % path.get_file())
	return {}

## Keeps these files as they are, before Godot writes over them. Gives where each one went.
func _before(paths: Array, into: String) -> Dictionary:
	var kept := {}
	var now := int(Time.get_unix_time_from_system() * 1000)
	var room := 50 << 20
	for path: String in paths if into else []:
		var f := FileAccess.open(path, FileAccess.READ)
		if f == null: continue
		# before Godot 4.7 it can be a lot that isn't even written
		if _held.has(path) and not EditorInterface.has_method("is_object_edited"):
			if f.get_length() > room: continue
			room -= f.get_length()
		f.close()
		var to := into.path_join("%d-%s" % [now, path.trim_prefix("res://").replace("/", "__")])
		if DirAccess.copy_absolute(ProjectSettings.globalize_path(path), to) == OK: kept[path] = to
	return kept

## Saves the open level when there is something to save, with what goes along. `all`: the other open levels too.
func save(asked: Dictionary) -> Dictionary:
	seen()
	# the one they want saved over what changed outside. With two of those it is asked twice
	if asked.get("sure"): _yes[asked["sure"]] = _print(asked["sure"])
	var knows := EditorInterface.has_method("get_unsaved_scenes")
	var left: Array = Array(EditorInterface.call("get_unsaved_scenes")) if knows else Array(EditorInterface.get_open_scenes()).filter(func(p: String) -> bool: return _open.has(p) and _open[p][2])
	var top := EditorInterface.get_edited_scene_root()
	var path := top.scene_file_path if top else ""
	var with := _edited()
	# Godot itself misses what the bar took back after a save
	var here: bool = top != null and (left.has(path) or (_open[path][2] if path else not knows))
	left.erase(path)
	# Godot saves the others only all at once, and not beside a game that plays
	if not asked.get("all") or EditorInterface.is_playing_scene(): left = []
	# a style that was changed on its own goes along with the level that is open
	if asked.get("all") and with and path and EditorInterface.has_method("is_object_edited"): here = true
	if not here and not left: return { "done": 0 }
	for p: String in with:
		var no := _stops(p)
		if no: return no
	var wrong := {}
	if here:
		wrong = _stops(path)
		if wrong: return wrong
	for p: String in left:
		wrong = _stops(p)
		if wrong: break
	if wrong: left = []
	if not here and not left: return wrong
	var kept := _before(([path] if here else []) + left + with, str(asked.get("into", "")))
	if here and EditorInterface.save_scene() != OK: return _fail("Godot couldn’t save the level.")
	if left: EditorInterface.save_all_scenes()
	# what wasn't written after all needs no copy
	for p: String in kept:
		if _held.has(p) and _print(p) == FileAccess.get_md5(kept[p]): DirAccess.remove_absolute(kept[p])
	for p: String in ([path] if here else []) + left + with: saved(p)
	return wrong if wrong else { "done": (1 if here else 0) + left.size() }

## Takes back the last change of the bar, only when nothing happened after it. What the person did is theirs to undo.
func undo() -> Dictionary:
	var top := EditorInterface.get_edited_scene_root()
	var all := EditorInterface.get_editor_undo_redo()
	var past := all.get_history_undo_redo(all.get_object_history_id(top)) if top else null
	if past == null or _last != [top, past.get_version()] or not past.get_current_action_name().begins_with("Cairvio: "):
		return _fail("Something changed there after that, so I leave it. Ctrl+Z in Godot steps back one by one.")
	# Godot gives an add-on no other way: its own list keeps an empty step, so one Ctrl+Z later on can seem to do nothing
	past.undo()
	_last = []
	return { "done": 1 }

func front() -> Dictionary:
	var w := EditorInterface.get_base_control().get_window()
	if w.mode == Window.MODE_MINIMIZED: w.mode = Window.MODE_MAXIMIZED
	# Windows lets a program in the back come on top this way, and not take the keyboard
	if OS.get_name() == "Windows" and not w.always_on_top:
		w.always_on_top = true
		w.always_on_top = false
	w.move_to_foreground()
	return { "done": 1 }

## The window as it stands on the screen, and nothing of any other window.
func picture(at: String) -> Dictionary:
	var shot := EditorInterface.get_base_control().get_viewport().get_texture().get_image()
	if shot == null or shot.is_empty():
		return _fail("Godot gave no picture.")
	shot.convert(Image.FORMAT_RGB8)
	var most := maxi(shot.get_width(), shot.get_height())
	if most > 1800:
		shot.resize(shot.get_width() * 1800 / most, shot.get_height() * 1800 / most, Image.INTERPOLATE_BILINEAR)
	return { "done": 1 } if shot.save_jpg(at.path_join("picture.jpg"), 0.88) == OK else _fail("The picture couldn't be kept.")

func _short(v: Variant) -> Variant:
	match typeof(v):
		TYPE_FLOAT: return snappedf(v, 0.01)
		TYPE_VECTOR2, TYPE_VECTOR2I: return [snappedf(v.x, 0.01), snappedf(v.y, 0.01)]
		TYPE_VECTOR3, TYPE_VECTOR3I: return [snappedf(v.x, 0.01), snappedf(v.y, 0.01), snappedf(v.z, 0.01)]
		TYPE_COLOR: return "#" + v.to_html(v.a < 1.0)
	return v

func look(params: Dictionary) -> Dictionary:
	var top := EditorInterface.get_edited_scene_root()
	if top == null:
		return _fail("No level is open in Godot.")
	var parts := []
	var left := [top]
	while left and parts.size() < MOST:
		var n: Node = left.pop_front()
		var p := { "path": "." if n == top else str(top.get_path_to(n)), "type": n.get_class() }
		if n is Node2D: p["position"] = _short(n.position); p["global"] = _short(n.global_position)
		elif n is Node3D: p["position"] = _short(n.position); p["global"] = _short(n.global_position)
		elif n is Control: p["position"] = _short(n.position); p["global"] = _short(n.global_position); p["size"] = _short(n.size)
		if n is Node2D or n is Node3D or n is Control:
			if not n.visible: p["visible"] = false
			if not (n.scale - n.scale.sign().abs()).is_zero_approx(): p["scale"] = _short(n.scale)
			if n.rotation: p["rotation"] = _short(n.rotation)
		if n is CanvasItem and n.modulate != Color.WHITE: p["modulate"] = _short(n.modulate)
		if n is ColorRect: p["color"] = _short(n.color)
		if n is Label or n is Button: p["text"] = str(n.text).left(60)
		if n.scene_file_path and n != top:
			p["scene"] = n.scene_file_path
			# what the level itself hung in it
			left.append_array(_ours(n, top).filter(func(c: Node) -> bool: return c.get_parent() == n or c.get_parent().owner != top))
		else:
			left.append_array(n.get_children())
		parts.append(p)
	var out := { "level": top.scene_file_path, "parts": parts, "cut": not left.is_empty() }
	out["selected"] = selected(top)
	if params.get("marks") is Array and params["marks"]:
		var mark := _spot(params["marks"], top)
		if mark: out["mark"] = mark
	return out

## The drawn spot, from pixels of the screen to places in the level. Empty when it isn't on a level.
func _spot(marks: Array, top: Node) -> Dictionary:
	var flat := EditorInterface.get_editor_viewport_2d()
	var deep := EditorInterface.get_editor_viewport_3d(0)
	var view: SubViewport = flat if (flat.get_parent() as Control).is_visible_in_tree() else deep
	var frame := view.get_parent() as Control
	# a flat level isn't drawn in the 3D view, and the other way round
	if not frame.is_visible_in_tree() or (view == deep and top is CanvasItem) or (view == flat and top is Node3D):
		return {}
	var scale := Vector2(view.size) / frame.size / frame.get_screen_transform().get_scale()
	var spot := Rect2()
	for i: int in marks.size():
		var at := (Vector2(marks[i][0], marks[i][1]) - frame.get_screen_position()) * scale
		if view == flat: at = (view.global_canvas_transform * view.canvas_transform).affine_inverse() * at
		spot = Rect2(at, Vector2.ZERO) if i == 0 else spot.expand(at)
	if view == flat:
		return { "middle": _short(spot.get_center()), "from": _short(spot.position), "to": _short(spot.end) }
	var eye := view.get_camera_3d()
	if eye == null:
		return {}
	# what the middle of the drawing lies on: the first thing behind it, or else the ground
	var from := eye.project_ray_origin(spot.get_center())
	var way := eye.project_ray_normal(spot.get_center())
	var hit: Variant = null
	var on := ""
	var around := []
	for n: Node in top.find_children("*", "Node3D", true, false) + [top]:
		if not n is Node3D or not n.is_visible_in_tree(): continue
		var its := str(top.get_path_to(n))
		if n != top and not eye.is_position_behind(n.global_position) and spot.has_point(eye.unproject_position(n.global_position)) and around.size() < 30: around.append(its)
		if not n is GeometryInstance3D: continue
		var back: Transform3D = n.global_transform.affine_inverse()
		var at: Variant = n.get_aabb().intersects_ray(back * from, back.basis * way)
		if at == null: continue
		at = n.global_transform * at
		if hit == null or from.distance_squared_to(at) < from.distance_squared_to(hit): hit = at; on = its
	if hit == null: hit = Plane(Vector3.UP, 0).intersects_ray(from, way)
	if hit == null: hit = from + way * 10
	return { "middle": _short(hit), "on": on if on else "the ground", "around": around }

## A plain value in the shape that this property has. Null when it doesn't fit.
func _fit(now: Variant, v: Variant) -> Variant:
	var list: Array = v if v is Array else []
	var ok := list.all(func(x: Variant) -> bool: return x is float or x is int)
	match typeof(now):
		TYPE_BOOL: return v if v is bool else null
		TYPE_INT: return int(v) if v is float or v is int else null
		TYPE_FLOAT: return float(v) if v is float or v is int else null
		TYPE_STRING: return v if v is String else null
		TYPE_VECTOR2: return Vector2(list[0], list[1]) if ok and list.size() == 2 else null
		TYPE_VECTOR2I: return Vector2i(int(list[0]), int(list[1])) if ok and list.size() == 2 else null
		TYPE_VECTOR3: return Vector3(list[0], list[1], list[2]) if ok and list.size() == 3 else null
		TYPE_COLOR: return Color.html(v) if v is String and Color.html_is_valid(v) else null
	return null

func change(params: Dictionary) -> Dictionary:
	var top := EditorInterface.get_edited_scene_root()
	if top == null:
		return _fail("No level is open in Godot.")
	if str(params.get("level", "")) != top.scene_file_path:
		return _fail("Another level is open now.")
	var list: Array = params["changes"] if params.get("changes") is Array else []
	if list.is_empty() or list.size() > 200:
		return _fail("Give 1 to 200 changes.")
	# everything is looked at first, so a list with a mistake changes nothing
	var fresh := {}
	var steps := []
	var free_all := func() -> void:
		for n: Node in fresh.values(): n.free()
	_files = params.get("files") == true
	for c: Variant in list:
		var why := _plan(c, top, fresh, steps) if c is Dictionary else "A change is not an object."
		if why:
			free_all.call()
			return _fail(why)
	var undo := EditorInterface.get_editor_undo_redo()
	undo.create_action("Cairvio: " + str(params.get("words", "a change")).left(60), UndoRedo.MERGE_DISABLE, top, true)
	# one change to where a part of a screen stands moves its sides too, so all of that goes back, as the last thing
	var laid := []
	for s: Array in steps:
		if s[0] != "set" or s[1] is not Control or s[1] in laid: continue
		laid.append(s[1])
		for k: String in PLACED: undo.add_undo_property(s[1], k, s[1].get(k))
	var gone := []
	for s: Array in steps:
		match s[0]:
			"add":
				var n: Node = s[2]
				undo.add_do_method(s[1], "add_child", n, true)
				for part: Node in s[3]: undo.add_do_method(part, "set_owner", top)
				undo.add_do_reference(n)
				undo.add_undo_method(s[1], "remove_child", n)
			"set":
				undo.add_do_property(s[1], s[2], s[3])
				undo.add_undo_property(s[1], s[2], s[4])
			"remove":
				var n: Node = s[1]
				var before := gone.filter(func(x: Node) -> bool: return x.get_parent() == n.get_parent() and x.get_index() < n.get_index()).size()
				gone.append(n)
				undo.add_do_method(n.get_parent(), "remove_child", n)
				# the way back is done from the last line to the first
				for part: Node in [n] + _ours(n, top): undo.add_undo_method(part, "set_owner", top)
				undo.add_undo_method(n.get_parent(), "move_child", n, n.get_index() - before)
				undo.add_undo_method(n.get_parent(), "add_child", n, true)
				undo.add_undo_reference(n)
	var past := undo.get_history_undo_redo(undo.get_object_history_id(top))
	# after something new, what was taken back can't come again
	for p: Array in _put:
		if p[1] == past.get_instance_id() and p[4]: p[2] = -1
	undo.commit_action()
	_last = [top, past.get_version()]
	if params.get("id"): _put.append([str(params["id"]), past.get_instance_id(), past.get_version(), past.get_current_action_name(), false])
	# one that was taken back has to stay in the list: gone from it means done again
	var stands := _put.filter(func(p: Array) -> bool: return not p[4])
	if stands.size() > 50: _put.erase(stands[0])
	return { "done": steps.size() }

## All under a thing that belongs to this level, also what hangs in a scene of its own inside it. The rest comes with that scene.
func _ours(n: Node, top: Node) -> Array:
	return n.find_children("*", "", true, false).filter(func(c: Node) -> bool: return c.owner == top)

## A file of this game, or why it can't be used.
func _load(path: Variant) -> Array:
	if not _files or path is not String or not path.begins_with("res://") or ".." in path:
		return ["That needs a file of this game.", null]
	if not ResourceLoader.exists(path):
		return ["Godot can't use %s." % path if FileAccess.file_exists(path) else "There is no %s." % path, null]
	var res := ResourceLoader.load(path, "", ResourceLoader.CACHE_MODE_REPLACE if path.get_extension() in ["gd", "tscn"] else ResourceLoader.CACHE_MODE_REUSE)
	return ["Godot can't read %s." % path, null] if res == null else ["", res]

## Sets one property of a thing, or gives why that can't be. Only what the inspector of Godot shows too.
func _take(n: Node, called: String, k: String, v: Variant) -> Array:
	for p: Dictionary in n.get_property_list() if _files else []:
		if p.name != k or p.type != TYPE_OBJECT or p.hint != PROPERTY_HINT_RESOURCE_TYPE: continue
		if v == null: return ["", null]
		var got := _load(v)
		if got[0]: return got
		if not Array(p.hint_string.split(",")).any(func(t: String) -> bool: return ClassDB.is_parent_class(got[1].get_class(), t.strip_edges())):
			return ["%s of %s can't be %s." % [k, called, v], null]
		if got[1] is Script and (got[1].is_tool() or not got[1].can_instantiate() and not got[1].get_instance_base_type()):
			return ["%s can't go on %s." % [v, called], null]
		return got
	# a text with marks in it can make Godot load a file, and so can a text that names one
	var names_file := [PROPERTY_HINT_FILE, PROPERTY_HINT_DIR, PROPERTY_HINT_GLOBAL_FILE, PROPERTY_HINT_GLOBAL_DIR]
	if n is RichTextLabel and (k == "bbcode_enabled" or (k == "text" and n.bbcode_enabled)) or not n.get_property_list().any(func(p: Dictionary) -> bool: return p.name == k and p.usage & (PROPERTY_USAGE_EDITOR | PROPERTY_USAGE_STORAGE) and not p.usage & PROPERTY_USAGE_READ_ONLY and p.hint not in names_file):
		return ["%s has no %s that can be set." % [called, k], null]
	var fits: Variant = _fit(n.get(k), v)
	return ["%s of %s can't be %s." % [k, called, v], null] if fits == null else ["", fits]

func _plan(c: Dictionary, top: Node, fresh: Dictionary, steps: Array) -> String:
	var what := str(c.get("do", ""))
	var find := func(path: String) -> Node: return fresh[path] if fresh.has(path) else top.get_node_or_null(path)
	var node: Node = find.call(str(c.get("node", "")))
	if node == null or (node != top and not top.is_ancestor_of(node) and node not in fresh.values()):
		return "There is no %s in this level." % c.get("node")
	if node != top and node not in fresh.values() and node.owner != top:
		return "%s is part of a scene of its own, so it can't be changed in this level." % c.get("node")
	var props: Dictionary = c["set"] if c.get("set") is Dictionary else {}
	if what == "remove":
		if node == top or node in fresh.values(): return "That can't be removed."
		steps.append(["remove", node])
		return ""
	if what == "copy" or what == "add":
		var name := str(c.get("name", "")).validate_node_name()
		if not name or fresh.has(name): return "A new thing needs a name of its own."
		var made: Node
		var parent := node
		var ours := []
		if what == "copy":
			if node == top or node in fresh.values(): return "That can't be copied."
			# what is in the list before this isn't done yet
			if steps.any(func(s: Array) -> bool: return s[0] != "set" and s[1] != top and (s[1] == node or node.is_ancestor_of(s[1]))):
				return "Copy %s before you add something to it or remove it." % c.get("node")
			made = node.duplicate()
			for s: Array in steps:
				if s[0] != "set" or not (s[1] == node or node.is_ancestor_of(s[1])): continue
				var same := made.get_node_or_null(node.get_path_to(s[1]))
				if same: same.set(s[2], s[3])
			parent = node.get_parent()
			ours = _ours(node, top).map(func(n: Node) -> Node: return made.get_node_or_null(node.get_path_to(n))).filter(func(n: Node) -> bool: return n != null)
		else:
			var type := StringName(str(c.get("type", "")))
			if c.has("scene"):
				var got := _load(c["scene"])
				if got[0]: return got[0]
				if got[1] is not PackedScene or c["scene"] == top.scene_file_path: return "%s can't stand in this level." % c["scene"]
				made = got[1].instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
				if made == null: return "Godot can't read %s." % c["scene"]
				type = made.get_class()
			if not ClassDB.class_exists(type) or not ClassDB.can_instantiate(type) or not STANDS.any(func(s: StringName) -> bool: return ClassDB.is_parent_class(type, s)):
				return "%s can't be made here." % type
			if made == null: made = ClassDB.instantiate(type)
		if parent.has_node(name):
			made.free()
			return "There is a %s already." % name
		made.name = name
		fresh[name] = made
		for k: String in props:
			var got := _take(made, name, k, props[k])
			if got[0]: return got[0]
			made.set(k, got[1])
		steps.append(["add", parent, made, [made] + ours])
		return ""
	if what == "set":
		if props.is_empty(): return "Nothing to set."
		for k: String in props:
			var got := _take(node, str(c.get("node")), k, props[k])
			if got[0]: return got[0]
			if node in fresh.values(): node.set(k, got[1])
			else: steps.append(["set", node, k, got[1], node.get(k)])
		return ""
	return "Do is copy, add, set or remove, not %s." % what
