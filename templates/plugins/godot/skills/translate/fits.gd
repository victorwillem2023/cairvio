extends SceneTree
# the game's own rules for its code don't count here
@warning_ignore_start("untyped_declaration", "inferred_declaration", "unsafe_property_access", "unsafe_method_access", "unsafe_cast", "unsafe_call_argument", "return_value_discarded")
## Opens the screens of a Godot game in one language after another, for fits.mjs beside this file, which starts it. It is never part of the game.

var job: Dictionary
var helper: Object

func _initialize() -> void:
	job = JSON.parse_string(OS.get_environment("CAIRVIO_PLAY"))
	_go.call()

func _say(kind: String, what: Variant) -> void:
	print("@play ", JSON.stringify({ "kind": kind, "what": what }, "", false))

func _wait(frames: int) -> void:
	for i in frames:
		await process_frame

func _go() -> void:
	await process_frame
	if job["helper"]:
		var code: Script = load(job["helper"])
		if code and code.can_instantiate():
			helper = code.new()
	# without a window Godot makes the screen very small
	root.size = Vector2i(int(ProjectSettings.get_setting("display/window/size/viewport_width")), int(ProjectSettings.get_setting("display/window/size/viewport_height")))
	var main := str(ProjectSettings.get_setting("application/run/main_scene", ""))
	var first := TranslationServer.get_locale()
	var languages: Array = Array(TranslationServer.get_loaded_locales())
	languages.sort()
	_say("languages", languages)
	if languages.is_empty():
		languages = [first]
	for language: String in languages + ["longer"]:
		if language == "longer":
			# Godot's own way to try a game with text that is a third longer, before there is a translation
			TranslationServer.set_locale(languages[0])
			ProjectSettings.set_setting("internationalization/pseudolocalization/expansion_ratio", 0.35)
			ProjectSettings.set_setting("internationalization/pseudolocalization/replace_with_accents", false)
			TranslationServer.pseudolocalization_enabled = true
			TranslationServer.reload_pseudolocalization()
		else:
			TranslationServer.set_locale(language)
		for screen: Dictionary in job["screens"]:
			var file: String = screen["scene"] if screen["scene"] else main
			if change_scene_to_file(file) != OK:
				_say("wrong", "%s can't be opened." % file)
				return quit(1)
			await _wait(5)
			# a game can put back the language a player chose
			var own := TranslationServer.get_locale()
			if language != "longer" and own != language:
				_say("own", own)
				TranslationServer.set_locale(language)
				await _wait(3)
			if screen["at"]:
				await helper.call("go", current_scene, screen["at"])
				await _wait(20)
			_say("screen", { "language": language, "screen": screen["name"], "seen": _texts(root, []) })
	quit()

func _texts(node: Node, out: Array) -> Array:
	for child in node.get_children(true):
		if child is Control and child.is_visible_in_tree():
			_one(child, out)
		if not (child is CanvasItem and not child.visible):
			_texts(child, out)
	return out

func _one(c: Control, out: Array) -> void:
	if not (c is Label or c is Button or c is RichTextLabel or c is LineEdit):
		return
	var raw: String = c.text if not c is LineEdit else (c.text if c.text else c.placeholder_text)
	var text: String = c.atr(raw) if c.can_auto_translate() else raw
	if not text.strip_edges():
		return
	var font: Font = c.get_theme_font("normal_font" if c is RichTextLabel else "font")
	var size: int = c.get_theme_font_size("normal_font_size" if c is RichTextLabel else "font_size")
	if c is Label and c.label_settings:
		size = c.label_settings.font_size
		if c.label_settings.font:
			font = c.label_settings.font
	var none := {}
	for letter in text:
		if letter.unicode_at(0) > 32 and not font.has_char(letter.unicode_at(0)):
			none[letter] = true
	var cut := false
	if c is Label:
		cut = c.get_visible_line_count() < c.get_line_count() or (c.autowrap_mode == TextServer.AUTOWRAP_OFF and (c.clip_text or c.text_overrun_behavior != TextServer.OVERRUN_NO_TRIMMING) and _wide(size, font, text) > c.size.x + 1.0)
	elif c is RichTextLabel:
		cut = not c.scroll_active and c.get_content_height() > c.size.y + 1.0
	elif c is Button:
		cut = (c.clip_text or c.text_overrun_behavior != TextServer.OVERRUN_NO_TRIMMING) and _wide(size, font, text) > c.size.x + 1.0
	else:
		cut = _wide(size, font, text) > c.size.x + 1.0
	var at := c.get_global_transform_with_canvas() * Rect2(Vector2.ZERO, c.size)
	var seen := root.get_visible_rect().grow(1.0)
	# what scrolls may be larger than the screen
	var up := c.get_parent()
	while up and not up is ScrollContainer:
		up = up.get_parent()
	out.append({ "node": str(current_scene.get_path_to(c)) if current_scene.is_ancestor_of(c) or c == current_scene else str(c.get_path()), "text": text.left(80), "cut": cut, "off": up == null and seen.intersects(at) and not seen.encloses(at), "none": "".join(none.keys()), "box": [at.position.x, at.position.y, at.size.x, at.size.y] })

func _wide(size: int, font: Font, text: String) -> float:
	var most := 0.0
	for line in text.split("\n"):
		most = maxf(most, font.get_string_size(line, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x)
	return most
