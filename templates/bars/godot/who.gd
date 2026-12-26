@tool
extends Control
## Who works along in this editor, and what each one does now, over the right side of the level. Cairvio writes it in who.json, and this only shows it.
## The mouse goes through all of it, so it never takes a click from the level. A button in the bar at the top hides it.
const SAYS := Color("b0b0b8")
const ASKS := Color("e5ae52")
## So long after Cairvio was last heard it is closed, and what it said may not be true anymore.
const OLD := 8
var _file := ""
var _said := ""
var _read := 0
var _rows: VBoxContainer
var _box: PanelContainer
var _turns: Array[Control] = []
var _names: Array[Control] = []
var _on := true
var _known := false
var _aside := false
var _scale := 1.0
var button: Button

func _init(folder: String) -> void:
	_file = folder.path_join("who.json")
	_scale = EditorInterface.get_editor_scale()
	mouse_filter = MOUSE_FILTER_IGNORE
	set_anchors_preset(PRESET_FULL_RECT)
	# only for this game, and in what Godot keeps for itself: not in the game's own settings
	_on = EditorInterface.get_editor_settings().get_project_metadata("cairvio_bar", "who", true)
	button = Button.new()
	button.text = "Agents"
	button.flat = true
	button.toggle_mode = true
	button.button_pressed = _on
	button.focus_mode = FOCUS_NONE
	button.tooltip_text = "Show who works with you here"
	button.visible = false
	button.toggled.connect(func(on: bool) -> void:
		_on = on
		EditorInterface.get_editor_settings().set_project_metadata("cairvio_bar", "who", on))
	_box = PanelContainer.new()
	_box.mouse_filter = MOUSE_FILTER_IGNORE
	_box.add_theme_stylebox_override("panel", _plate(Color("16161aeb"), 11, Color("3b3b42"), 8))
	_box.visible = false
	add_child(_box)
	_rows = VBoxContainer.new()
	_rows.mouse_filter = MOUSE_FILTER_IGNORE
	_rows.add_theme_constant_override("separation", int(7 * _scale))
	_box.add_child(_rows)
	var beat := Timer.new()
	beat.wait_time = 0.08
	beat.autostart = true
	beat.timeout.connect(_beat)
	add_child(beat)

func _plate(color: Color, round: float, edge := Color.TRANSPARENT, room := 0.0) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = color
	s.set_corner_radius_all(int(round * _scale))
	if edge.a: s.set_border_width_all(maxi(1, int(_scale))); s.border_color = edge
	s.set_content_margin_all(room * _scale)
	return s

func _beat() -> void:
	_read += 1
	# four times a second is soon enough for words
	if _read % 3 == 0: _look()
	_place()
	if _box.visible:
		for face: Control in _turns: face.queue_redraw()

func _look() -> void:
	_known = FileAccess.file_exists(_file) and Time.get_unix_time_from_system() - FileAccess.get_modified_time(_file) < OLD
	button.visible = _known
	if not _known: return
	var said := FileAccess.get_file_as_string(_file)
	if said == _said or said.is_empty(): return
	var all: Variant = JSON.parse_string(said)
	if all is not Array: return
	_said = said
	_turns.clear()
	_names.clear()
	for row: Node in _rows.get_children(): _rows.remove_child(row); row.queue_free()
	# who only waits to be called takes no line: all of those stand beside each other
	var ready := HFlowContainer.new()
	ready.mouse_filter = MOUSE_FILTER_IGNORE
	ready.add_theme_constant_override("h_separation", int(5 * _scale))
	ready.add_theme_constant_override("v_separation", int(5 * _scale))
	for who: Variant in all:
		if who is not Dictionary: continue
		if who.get("is"): _rows.add_child(_row(who))
		else: ready.add_child(_face(who))
	if ready.get_child_count():
		var note := _line("Ready when you call", SAYS, 12)
		_names.append(note)
		_rows.add_child(note)
		_rows.add_child(ready)
	else: ready.free()
	_box.reset_size()

func _row(who: Dictionary) -> Control:
	var row := HBoxContainer.new()
	row.mouse_filter = MOUSE_FILTER_IGNORE
	row.add_theme_constant_override("separation", int(10 * _scale))
	row.add_child(_face(who))
	var state := str(who.get("is"))
	var words := VBoxContainer.new()
	words.mouse_filter = MOUSE_FILTER_IGNORE
	words.add_theme_constant_override("separation", 0)
	words.add_child(_line(str(who.get("name")), Color("ececee"), 13))
	words.add_child(_line(str(who.get("says")), ASKS if state == "asks" else Color("ececee") if state == "busy" else SAYS, 12))
	_names.append(words)
	row.add_child(words)
	return row

func _face(who: Dictionary) -> Label:
	var hue := Color.from_string(str(who.get("hue")), Color.GRAY)
	var state := str(who.get("is"))
	var face := Label.new()
	face.text = str(who.get("face"))
	face.mouse_filter = MOUSE_FILTER_IGNORE
	face.custom_minimum_size = Vector2.ONE * 26 * _scale
	face.size_flags_horizontal = SIZE_SHRINK_BEGIN
	face.size_flags_vertical = SIZE_SHRINK_CENTER
	face.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	face.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	face.add_theme_color_override("font_color", Color("111113"))
	face.add_theme_font_size_override("font_size", int(12 * _scale))
	# a person is round and an agent is square, as in Cairvio itself
	face.add_theme_stylebox_override("normal", _plate(hue, 13 if state == "you" else 6))
	if state == "busy" or state == "asks":
		face.draw.connect(func() -> void:
			var ring := Rect2(Vector2.ZERO, face.size).grow(3 * _scale)
			if state == "asks": face.draw_rect(ring, ASKS, false, 2 * _scale)
			else: _ring(face, ring, hue))
		if state == "busy": _turns.append(face)
	return face

func _line(text: String, color: Color, size: int) -> Label:
	var l := Label.new()
	l.text = text
	l.mouse_filter = MOUSE_FILTER_IGNORE
	l.custom_minimum_size.x = 190 * _scale
	l.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	# the lines of Godot itself have room around them
	l.add_theme_stylebox_override("normal", StyleBoxEmpty.new())
	l.add_theme_color_override("font_color", color)
	l.add_theme_font_size_override("font_size", int(size * _scale))
	return l

## A bright piece that runs around the face.
func _ring(on: Control, r: Rect2, hue: Color) -> void:
	var round := r.size.x * 2 + r.size.y * 2
	var from := fmod(Time.get_ticks_msec() / 1300.0, 1.0) * round
	var points := PackedVector2Array()
	for i: int in 25: points.append(_along(r, fmod(from + i * round * 0.4 / 24, round)))
	on.draw_polyline(points, hue, 2 * _scale, true)

func _along(r: Rect2, far: float) -> Vector2:
	if far < r.size.x: return r.position + Vector2(far, 0)
	far -= r.size.x
	if far < r.size.y: return Vector2(r.end.x, r.position.y + far)
	far -= r.size.y
	if far < r.size.x: return Vector2(r.end.x - far, r.end.y)
	return Vector2(r.position.x, r.end.y - (far - r.size.x))

## Over the right side of the level that shows, and nowhere else: not over code, and not over a game that plays.
func _place() -> void:
	var flat := EditorInterface.get_editor_viewport_2d().get_parent() as Control
	var deep := EditorInterface.get_editor_viewport_3d(0).get_parent() as Control
	var frame := flat if flat.is_visible_in_tree() else deep if deep.is_visible_in_tree() else null
	var small := false
	if frame:
		# a small view keeps its room: there only the faces stand
		small = frame.size.x < 620 * _scale
		for words: Control in _names: words.visible = not small
	var size := _box.get_combined_minimum_size()
	# worked out first and set once: each turn on and off draws the whole editor again
	var shows := _on and _known and not _aside and frame != null and frame.size.x > 260 * _scale and size.y < frame.size.y
	if _box.visible != shows: _box.visible = shows
	if not shows: return
	_box.size = size
	var at := frame.get_global_rect()
	# the 3D view has its own compass in that corner
	_box.global_position = Vector2(at.end.x - size.x - 14 * _scale, at.position.y + (120 if frame == deep else 14) * _scale)

func shows() -> bool:
	return _box.visible

func aside(away: bool) -> void:
	_aside = away
	_place()
