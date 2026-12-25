extends CanvasLayer
# Goes along only in a test version (windows.mjs --people), never in the game itself. It tells the player what is kept, asks what they
# thought, and puts one file on their desktop. It sends nothing: the player decides who gets that file.
# The words and answers are those of Cairvio's own window (app/src/shared/players.ts).

const WHYS := {"done": "I finished it", "dull": "It got boring", "stuck": "I didn’t know what to do", "hard": "It was too hard", "broke": "Something broke", "time": "I had no more time"}
const ASKS := {"best": "What was the best moment?", "bad": "What annoyed or confused you?", "wanted": "What did you want to do, but couldn’t?", "friend": "How would you tell a friend what this game is?"}
const EVERY := 3.0
const MOST_PICTURES := 900
const WIDE := 480
const HEAVIEST := 45_000_000

var on := false          # the player said yes
var over := false
var played := 0.0        # seconds of play, without the time these questions took
var next_picture := 1.0
var next_state := 0.0
var apart := EVERY
var pressed: Array = []
var pictures: Array = []
var heavy := 0
var states: Array = []
var notes: Array = []
var began := 0.0
var helper = null
var box: Control = null
var hint: Label = null
var was_paused := false
var was_mouse := Input.MOUSE_MODE_VISIBLE
var why := ""
var fields := {}

func _ready() -> void:
	layer = 128
	process_mode = Node.PROCESS_MODE_ALWAYS
	began = Time.get_unix_time_from_system()
	# the game's own play.gd, which says where a player is
	if ResourceLoader.exists("res://cairvio_play.gd"):
		var script = load("res://cairvio_play.gd")
		if script is GDScript and script.can_instantiate(): helper = script.new()
	get_tree().auto_accept_quit = false
	# the game sets its own mouse and pause in its first frame
	await get_tree().process_frame
	await get_tree().process_frame
	_hello()

func _notification(what: int) -> void:
	if what != NOTIFICATION_WM_CLOSE_REQUEST: return
	# a second press on the cross always closes
	if on and not over and box == null: _ask.call_deferred()
	else: get_tree().quit()

func _process(delta: float) -> void:
	if not on or over or box != null: return
	played += delta / maxf(Engine.time_scale, 0.0001)
	if Input.is_anything_pressed(): _press()
	if played >= next_state:
		next_state = played + 1.0
		_look()
	if played >= next_picture:
		next_picture = played + apart
		_picture()

func _input(event: InputEvent) -> void:
	if not on or over or box != null: return
	if event is InputEventMouseMotion or event is InputEventScreenDrag: _press()
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_F8:
			get_viewport().set_input_as_handled()
			_write()
		elif event.keycode == KEY_F9:
			get_viewport().set_input_as_handled()
			_ask()

func _ms() -> int: return int(played * 1000.0)

# the game closed by itself, with a button of its own: the questions are gone, and what they did by then is not
func _exit_tree() -> void:
	if not on or over: return
	over = true
	var made := _store()
	if made != "": OS.shell_show_in_file_manager(made)

# that something was done, and never what
func _press() -> void:
	if pressed.is_empty() or _ms() - pressed[-1] >= 250: pressed.append(_ms())

func _look() -> void:
	var scene := get_tree().current_scene
	if scene == null: return
	var one := {"at": _ms(), "scene": scene.scene_file_path.get_file().get_basename().capitalize(), "state": {}}
	if helper != null and helper.has_method("state"):
		var said = helper.state(scene)
		if said is Dictionary: one["state"] = said
	if states.is_empty() or states[-1]["scene"] != one["scene"] or states[-1]["state"] != one["state"]:
		states.append(one)
		if states.size() > 4000: states = states.slice(1000)

func _picture() -> void:
	await RenderingServer.frame_post_draw
	if over or box != null: return
	var image := get_viewport().get_texture().get_image()
	if image == null or image.is_empty(): return
	if image.get_width() > WIDE: image.resize(WIDE, int(image.get_height() * float(WIDE) / image.get_width()), Image.INTERPOLATE_BILINEAR)
	if image.get_format() != Image.FORMAT_RGB8: image.convert(Image.FORMAT_RGB8)
	var jpg := Marshalls.raw_to_base64(image.save_jpg_to_buffer(0.6))
	pictures.append({"at": _ms(), "jpg": jpg})
	heavy += jpg.length()
	if pictures.size() > MOST_PICTURES or heavy > HEAVIEST:
		# every second one goes, and from now on they come half as often
		var fewer := []
		for i in range(pictures.size() - 1, -1, -2): fewer.push_front(pictures[i])
		pictures = fewer
		heavy = 0
		for p in pictures: heavy += str(p["jpg"]).length()
		apart *= 2.0

# ---- what the player sees

func _open(title: String) -> VBoxContainer:
	if box == null:
		was_paused = get_tree().paused
		was_mouse = Input.mouse_mode
	else: box.queue_free()
	get_tree().paused = true
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	var back := ColorRect.new()
	back.color = Color(0.055, 0.055, 0.063, 0.97)
	back.set_anchors_preset(Control.PRESET_FULL_RECT)
	back.theme = _theme()
	add_child(back)
	box = back
	var scroll := ScrollContainer.new()
	scroll.set_anchors_preset(Control.PRESET_FULL_RECT)
	back.add_child(scroll)
	var middle := CenterContainer.new()
	middle.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	middle.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.add_child(middle)
	var list := VBoxContainer.new()
	list.custom_minimum_size.x = minf(620.0 * _scale(), get_viewport().get_visible_rect().size.x * 0.9)
	list.add_theme_constant_override("separation", int(10 * _scale()))
	middle.add_child(list)
	_say(list, title, 1.5)
	return list

# a pixel game can be 320 wide and a large one 3840, and the words have to be readable in both
func _scale() -> float:
	var window := Vector2(get_window().size)
	var drawn := get_viewport().get_visible_rect().size
	return drawn.y / maxf(1.0, window.y) * clampf(window.y / 720.0, 0.85, 3.0)

func _theme() -> Theme:
	var t := Theme.new()
	t.default_font = ThemeDB.fallback_font
	t.default_font_size = maxi(6, int(17 * _scale()))
	for look in [["normal", Color("222226"), Color("3b3b42")], ["hover", Color("2c2c32"), Color("8e8e98")], ["pressed", Color("26334a"), Color("7ab0ff")], ["hover_pressed", Color("26334a"), Color("7ab0ff")]]:
		var s := StyleBoxFlat.new()
		s.bg_color = look[1]
		s.border_color = look[2]
		s.set_border_width_all(maxi(1, int(_scale())))
		s.set_corner_radius_all(int(8 * _scale()))
		s.content_margin_left = 12 * _scale()
		s.content_margin_right = 12 * _scale()
		s.content_margin_top = 6 * _scale()
		s.content_margin_bottom = 6 * _scale()
		t.set_stylebox(look[0], "Button", s)
	t.set_constant("h_separation", "HFlowContainer", int(8 * _scale()))
	t.set_constant("v_separation", "HFlowContainer", int(8 * _scale()))
	return t

func _say(to: Control, text: String, bigger := 1.0) -> Label:
	var l := Label.new()
	l.text = text
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_font_size_override("font_size", maxi(6, int(17 * _scale() * bigger)))
	to.add_child(l)
	return l

func _button(to: Control, text: String, run: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.pressed.connect(run)
	to.add_child(b)
	return b

func _close() -> void:
	if box != null: box.queue_free()
	box = null
	get_tree().paused = was_paused
	Input.mouse_mode = was_mouse

func _hello() -> void:
	var list := _open("You try this game first")
	_say(list, "There is no wrong way to play. If something is unclear, that is the game’s fault. Stop whenever you like.")
	_say(list, "What is kept for the maker:\n•  Pictures of the game, and what the game says about itself\n•  When you do something, but not which keys or what you type\n•  How long you play, and what you write down yourself")
	_say(list, "No sound, no camera, and nothing else on this computer. Nothing is sent. When you stop, you get a file on your desktop, and you decide whether the maker gets it. The maker can show parts of it to the AI that helps to make the game.")
	var row := HFlowContainer.new()
	list.add_child(row)
	_button(row, "That’s fine, start", func():
		on = true
		_close()
		_hint()).grab_focus()
	_button(row, "Play without keeping anything", func():
		over = true
		_close())

func _hint() -> void:
	hint = Label.new()
	hint.text = "F8  write something down     F9  stop"
	hint.theme = _theme()
	hint.add_theme_font_size_override("font_size", maxi(6, int(14 * _scale())))
	hint.add_theme_color_override("font_outline_color", Color.BLACK)
	hint.add_theme_constant_override("outline_size", maxi(1, int(4 * _scale())))
	hint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(hint)
	hint.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT, Control.PRESET_MODE_MINSIZE, int(8 * _scale()))

func _field(to: Control) -> TextEdit:
	var f := TextEdit.new()
	f.custom_minimum_size.y = 56 * _scale()
	f.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	to.add_child(f)
	return f

func _write() -> void:
	var list := _open("What do you think now?")
	var field := _field(list)
	field.grab_focus()
	var row := HFlowContainer.new()
	list.add_child(row)
	_button(row, "Keep it", func():
		if field.text.strip_edges() != "" and notes.size() < 100: notes.append({"at": _ms(), "text": field.text.strip_edges().left(600)})
		_close())
	_button(row, "Cancel", _close)

func _ask() -> void:
	var list := _open("Why did you stop?")
	var group := ButtonGroup.new()
	group.allow_unpress = true
	var row := HFlowContainer.new()
	list.add_child(row)
	why = ""
	for k in WHYS:
		var b := _button(row, WHYS[k], func(): pass)
		b.toggle_mode = true
		b.button_group = group
		b.toggled.connect(_because.bind(k))
	_say(list, "Be honest: that helps most. Leave empty what you don’t know.", 0.9)
	fields = {}
	for k in ASKS:
		_say(list, ASKS[k])
		fields[k] = _field(list)
	var last := HFlowContainer.new()
	list.add_child(last)
	_button(last, "Make the file", _save)
	_button(last, "Play on", _close)
	_button(last, "Throw it all away and close", func():
		over = true
		get_tree().quit())

func _because(is_on: bool, k: String) -> void:
	if is_on: why = k
	elif why == k: why = ""

# the file, or nothing when no folder takes it
func _store() -> String:
	var says := {}
	for k in fields: if fields[k].text.strip_edges() != "": says[k] = fields[k].text.strip_edges().left(1000)
	var title := str(ProjectSettings.get_setting("application/config/name", "Game"))
	var all := {"cairvioPlayed": 1, "game": title, "version": str(ProjectSettings.get_setting("cairvio/people/version", "")), "when": int(began * 1000.0), "ms": _ms(), "why": why, "says": says, "notes": notes, "pressed": pressed, "states": states, "pictures": pictures}
	var text := JSON.stringify(all)
	var named := (title.validate_filename() + " - what I played " + Time.get_datetime_string_from_system().replace(":", ".").replace("T", " ") + ".json")
	for folder in [OS.get_system_dir(OS.SYSTEM_DIR_DESKTOP), OS.get_system_dir(OS.SYSTEM_DIR_DOCUMENTS), OS.get_user_data_dir()]:
		if folder == "": continue
		var file := FileAccess.open(folder.path_join(named), FileAccess.WRITE)
		if file == null: continue
		file.store_string(text)
		file.close()
		if file.get_error() == OK or FileAccess.file_exists(folder.path_join(named)):
			return folder.path_join(named)
	return ""

func _save() -> void:
	_look()
	var made := _store()
	if made == "":
		_say(box.get_child(0).get_child(0).get_child(0), "The file couldn’t be written on this computer.")
		return
	over = true
	if hint != null: hint.queue_free()
	var list := _open("Thank you")
	_say(list, "This file has your answers, your notes and %d pictures of the game. Nothing was sent. Send it to the maker yourself, if you want to." % pictures.size())
	_say(list, made, 0.9)
	var row := HFlowContainer.new()
	list.add_child(row)
	_button(row, "Show the file", func(): OS.shell_show_in_file_manager(made))
	_button(row, "Close the game", func(): get_tree().quit())
