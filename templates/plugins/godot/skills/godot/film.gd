extends SceneTree
## Films one effect or material for film.mjs beside this file, in an empty game. It finds by itself how far away to stand.
@warning_ignore_start("untyped_declaration", "unsafe_property_access", "unsafe_method_access", "unsafe_cast", "unsafe_call_argument", "return_value_discarded")

## Between two pictures: 5 frames of 1/60 second make 12 pictures in a second.
const STEP := 5
## A steady effect runs this long before the film starts, so it doesn't begin with nothing.
const WARM := 150
const SKY := { "dark": Color("10142a"), "day": Color("a9c4dc") }

var job: Dictionary
var it: Node
var flat := false
var once := false
var camera: Node
var world := WorldEnvironment.new()
var sun := DirectionalLight3D.new()
var backdrop := ColorRect.new()
var ground := MeshInstance3D.new()
## The middle of what is seen, and half its height with some room.
var middle := Vector3.ZERO
var half := 6.0
## The picture that shows most of an effect that goes off once, for when it stands still.
var poster := 0

func _initialize() -> void:
	job = JSON.parse_string(OS.get_environment("CAIRVIO_PLAY"))
	_go()

func _say(kind: String, what: Variant) -> void:
	print("@play ", JSON.stringify({ "kind": kind, "what": what }))

func _stop(why: String) -> void:
	_say("wrong", why)
	quit(1)

func _all(from: Node) -> Array[Node]:
	var list: Array[Node] = [from]
	for c in from.get_children():
		list.append_array(_all(c))
	return list

func _go() -> void:
	if job["guardMouse"]:
		DisplayServer.window_set_flag(DisplayServer.WINDOW_FLAG_NO_FOCUS, true)
	await process_frame
	var file: Resource = load(job["main"])
	if job["kind"] == "effect":
		if not file is PackedScene or not file.can_instantiate():
			return _stop("Godot can't open this effect.")
		it = file.instantiate()
	else:
		it = _on_shape(file)
		if it == null:
			return _stop("This material isn't one for a shape or a picture, so there is nothing to show it on.")
	flat = _is_flat(it)
	_stage()
	root.add_child(it)
	if job["kind"] == "effect":
		once = _plays_once()
		# only where it is counts here, so a rough picture will do
		root.msaa_3d = Viewport.MSAA_DISABLED
		root.scaling_3d_scale = 0.3
		if not await _frame():
			return _stop("Nothing of this effect can be seen.")
		root.msaa_3d = Viewport.MSAA_4X
		root.scaling_3d_scale = 1.0
	else:
		half = 1.1 if not flat else 130.0
	for how: String in ["dark", "day"]:
		if not await _film(how):
			return
	_say("film", { "once": once, "flat": flat, "poster": poster })
	quit()

func _is_flat(node: Node) -> bool:
	for n in _all(node):
		if n is VisualInstance3D:
			return false
	return true

func _on_shape(material: Resource) -> Node:
	var mode := Shader.MODE_SPATIAL if material is BaseMaterial3D else Shader.MODE_CANVAS_ITEM if material is CanvasItemMaterial else -1
	if material is ShaderMaterial and material.shader:
		mode = material.shader.get_mode()
	if mode == Shader.MODE_SPATIAL:
		var ball := MeshInstance3D.new()
		ball.mesh = SphereMesh.new()
		ball.mesh.radius = 0.85
		ball.mesh.height = 1.7
		ball.mesh.radial_segments = 128
		ball.mesh.rings = 64
		ball.material_override = material
		return ball
	if mode == Shader.MODE_CANVAS_ITEM:
		var card := TextureRect.new()
		card.texture = GradientTexture2D.new()
		card.texture.gradient = Gradient.new()
		card.texture.gradient.colors = PackedColorArray([Color("8a97ad"), Color("dfe5ee")])
		card.texture.fill_to = Vector2(1, 1)
		card.texture.width = 320
		card.texture.height = 200
		card.size = Vector2(320, 200)
		card.position = card.size / -2.0
		card.material = material
		return card
	return null

## What stands round it: a camera, a light, the sky and a ground.
func _stage() -> void:
	if flat:
		camera = Camera2D.new()
		var behind := CanvasLayer.new()
		behind.layer = -100
		backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
		behind.add_child(backdrop)
		root.add_child(behind)
		for n: Node in [world, sun, ground]:
			n.free()
	else:
		backdrop.free()
		camera = Camera3D.new()
		camera.fov = 40.0
		world.environment = Environment.new()
		world.environment.background_mode = Environment.BG_COLOR
		world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		world.environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
		if job["kind"] == "material":
			# something to mirror
			world.environment.sky = Sky.new()
			world.environment.sky.sky_material = ProceduralSkyMaterial.new()
			world.environment.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
		sun.rotation_degrees = Vector3(-42, -38, 0)
		ground.mesh = PlaneMesh.new()
		ground.mesh.size = Vector2(400, 400)
		ground.material_override = StandardMaterial3D.new()
		ground.visible = false
		for n: Node in [world, sun, ground]:
			root.add_child(n)
	root.add_child(camera)
	camera.make_current()

func _light(how: String) -> void:
	var day := how == "day"
	if flat:
		backdrop.color = SKY[how]
		return
	world.environment.background_color = SKY[how]
	world.environment.ambient_light_color = Color("dbe6f2") if day else Color("5a6a9a")
	world.environment.ambient_light_energy = 0.7 if day else 0.4
	sun.light_energy = 1.1 if day else (0.7 if job["kind"] == "material" else 0.08)
	ground.material_override.albedo_color = Color("8d9a86") if day else Color("3a4468")
	if world.environment.sky:
		var sky: ProceduralSkyMaterial = world.environment.sky.sky_material
		sky.sky_top_color = Color("5f8fc4") if day else Color("141a38")
		sky.sky_horizon_color = Color("dbe6f0") if day else Color("4a5684")
		sky.ground_bottom_color = Color("6d7568") if day else Color("0c0f1e")
		sky.ground_horizon_color = sky.sky_horizon_color

func _look_from() -> void:
	if flat:
		camera.position = Vector2(middle.x, middle.y)
		camera.zoom = Vector2.ONE * (root.size.y / 2.0 / half)
		return
	var far := half / tan(deg_to_rad(camera.fov / 2.0))
	camera.near = far / 200.0
	camera.far = far * 40.0 + 100.0
	camera.position = middle + Vector3(0, far * 0.09, far)
	camera.look_at(middle)

## An effect such as a splash goes off once. It is started again for each take.
func _plays_once() -> bool:
	var any := false
	for n in _all(it):
		if "one_shot" in n and "emitting" in n:
			any = true
			if not n.one_shot:
				return false
	return any

func _begin() -> void:
	for n in _all(it):
		if "emitting" in n:
			# the same dots each time, so that two takes can be compared
			n.use_fixed_seed = true
			n.seed = 7
			n.emitting = true
			n.restart(true)
		elif n is AnimationPlayer:
			var names: PackedStringArray = n.get_animation_list()
			var name: String = n.autoplay if n.autoplay else names[0] if names.size() else ""
			if name and (once or n.autoplay):
				n.stop()
				n.play(name)

func _wait(frames: int) -> void:
	for i in frames:
		await process_frame

func _shot() -> Image:
	await RenderingServer.frame_post_draw
	var shot := root.get_texture().get_image()
	shot.convert(Image.FORMAT_RGB8)
	return shot

## Where this picture differs from the empty one, from 0 to 1.
func _apart(empty: PackedByteArray, shot: Image) -> Rect2:
	shot.resize(120, 75, Image.INTERPOLATE_BILINEAR)
	var data := shot.get_data()
	var from := Vector2i(999, 999)
	var to := Vector2i(-1, -1)
	for y in 75:
		for x in 120:
			var i := (y * 120 + x) * 3
			if absi(data[i] - empty[i]) + absi(data[i + 1] - empty[i + 1]) + absi(data[i + 2] - empty[i + 2]) > 24:
				from = from.min(Vector2i(x, y))
				to = to.max(Vector2i(x, y))
	if to.x < 0:
		return Rect2()
	return Rect2(Vector2(from) / Vector2(120, 75), Vector2(to - from + Vector2i.ONE) / Vector2(120, 75))

## Looks from far away where it is and how large, and comes closer. False when there is nothing to see.
func _frame() -> bool:
	# dark smoke and bright sparks both show on this
	var grey := Color(0.45, 0.45, 0.45)
	if flat:
		backdrop.color = grey
	else:
		world.environment.background_color = grey
	half = 400.0 if flat else 6.0
	for go in 6:
		_look_from()
		it.visible = false
		await _wait(3)
		var clean := await _shot()
		clean.resize(120, 75, Image.INTERPOLATE_BILINEAR)
		var empty := clean.get_data()
		it.visible = true
		_begin()
		await _wait(2 if once else WARM)
		var seen := Rect2()
		for i in 15:
			await _wait(10)
			var one := _apart(empty, await _shot())
			if one.has_area():
				seen = seen.merge(one) if seen.has_area() else one
		if not seen.has_area():
			# too small to see from here, or far larger than this
			if go == 0:
				half = 60.0 if flat else 1.0
				continue
			if go == 1:
				half = 4000.0 if flat else 50.0
				continue
			return false
		var wide := half * 2.0 * 1.6
		var at := seen.get_center() - Vector2(0.5, 0.5)
		var full := seen.size.x > 0.97 or seen.size.y > 0.97
		middle += Vector3(at.x * wide, (at.y if flat else -at.y) * half * 2.0, 0)
		var need := maxf(seen.size.y * half, seen.size.x * wide / 2.0 / 1.6) * 1.25
		if full:
			# rain or fog can be all around: then this is a good place to stand
			if go >= 3:
				return true
			half *= 2.5
			continue
		var settled := absf(need - half) < half * 0.2
		half = maxf(need, 4.0 if flat else 0.05)
		if settled:
			break
	return true

func _film(how: String) -> bool:
	var f: Dictionary = job["film"]
	var size := Vector2i(int(f["width"]), int(f["height"]))
	var columns := int(f["columns"])
	var frames := int(f["frames"])
	var sheet := Image.create_empty(size.x * columns, size.y * ceili(float(frames) / columns), false, Image.FORMAT_RGB8)
	_light(how)
	if not flat and job["kind"] == "effect":
		ground.visible = true
		# what starts on the ground stands on it, and what is in the air has it below
		var low := middle.y - half / 1.25
		ground.position.y = minf(low, 0.0) if low > -half * 0.3 else low
	_look_from()
	_begin()
	await _wait(2 if once else WARM if job["kind"] == "effect" else 30)
	var first := PackedByteArray()
	var most := 0.0
	for i in frames:
		if job["kind"] == "material" and not flat:
			it.rotation.y = TAU * i / frames
		var shot := await _shot()
		if once and how == "dark":
			var little: Image = shot.duplicate()
			little.resize(120, 75, Image.INTERPOLATE_BILINEAR)
			if first.is_empty():
				first = little.get_data()
			var shows := _apart(first, little).get_area()
			if shows > most:
				most = shows
				poster = i
		if shot.get_size() != size:
			shot.resize(size.x, size.y, Image.INTERPOLATE_LANCZOS)
		@warning_ignore("integer_division")
		sheet.blit_rect(shot, Rect2i(Vector2i.ZERO, size), Vector2i(i % columns, i / columns) * size)
		await _wait(STEP - 1)
	if sheet.save_webp(job["out"].path_join(how + ".webp"), true, 0.8) != OK:
		_stop("The film couldn't be kept.")
		return false
	return true
