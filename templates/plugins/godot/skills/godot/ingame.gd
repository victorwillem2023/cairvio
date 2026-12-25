extends SceneTree
# the game's own rules for its code don't count here
@warning_ignore_start("untyped_declaration", "inferred_declaration", "unsafe_property_access", "unsafe_method_access", "unsafe_cast", "unsafe_call_argument", "return_value_discarded")
## Puts one character in a scene of the game and takes a picture from every side, for ingame.mjs beside this file. Nothing of the game is saved.
## The light, the sky and the air are those of the scene. Only the camera is ours, because the game's own can stand anywhere.

## How long the scene runs first, in frames: what falls lands, and what builds itself is there.
const SETTLE := 30
const COLUMNS := 6

var job: Dictionary

func _initialize() -> void:
	job = JSON.parse_string(OS.get_environment("CAIRVIO_PLAY"))
	_go.call()

func _say(kind: String, what: Variant) -> void:
	print("@play ", JSON.stringify({ "kind": kind, "what": what }))

func _stop(why: String) -> void:
	_say("wrong", why)
	quit(1)

func _go() -> void:
	seed(1)
	OS.low_processor_usage_mode = false
	RenderingServer.render_loop_enabled = false
	if job["guardMouse"]:
		DisplayServer.window_set_flag(DisplayServer.WINDOW_FLAG_NO_FOCUS, true)
	await process_frame
	if change_scene_to_file(job["scene"]) != OK:
		return _stop("%s can't be opened." % job["scene"])
	for i in SETTLE:
		if job["guardMouse"] and Input.mouse_mode != Input.MOUSE_MODE_VISIBLE:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		await physics_frame
	if current_scene == null:
		return _stop("%s didn't start." % job["scene"])
	# from here on only the character turns
	paused = true
	# the size of the picture is ours too, whatever the game does with its window
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	root.content_scale_factor = 1.0
	var who := _character()
	if who == null:
		return _stop("%s can't be opened. Open the game in Godot once and look at what it says there." % job["character"])
	for layer: Node in root.find_children("*", "CanvasLayer", true, false):
		(layer as CanvasLayer).visible = false
	if who is Node3D:
		await _solid(who as Node3D)
	else:
		await _flat(who as Node2D)

func _character() -> Node:
	var file: Resource = load(job["character"])
	if file is Texture2D:
		var s := Sprite2D.new()
		s.texture = file
		return s
	var node: Node = (file as PackedScene).instantiate() if file is PackedScene and (file as PackedScene).can_instantiate() else null
	if node is Node3D or node is Node2D:
		return node
	if node:
		node.free()
	return null

func _shot() -> Image:
	await process_frame
	RenderingServer.force_draw(false)
	return root.get_texture().get_image()

func _keep(frames: Array[Image], columns: int, note: String, more := {}) -> void:
	var one := frames[0].get_size()
	var sheet := Image.create_empty(one.x * columns, one.y * ceili(float(frames.size()) / columns), false, Image.FORMAT_RGB8)
	for i in frames.size():
		frames[i].convert(Image.FORMAT_RGB8)
		sheet.blit_rect(frames[i], Rect2i(Vector2i.ZERO, one), Vector2i(i % columns, i / columns) * one)
	if sheet.save_webp(job["out"], true, 0.88) != OK:
		return _stop("The picture couldn't be saved.")
	_say("made", more.merged({ "columns": columns, "frames": frames.size(), "width": one.x, "height": one.y, "note": note, "by": "Godot " + str(Engine.get_version_info()["string"]).split("-")[0] }))
	quit()

## Where the parts of it that show are, seen from the character itself.
func _box(node: Node3D) -> AABB:
	var all := AABB()
	var first := true
	for v: Node in node.find_children("*", "VisualInstance3D", true, false) + ([node] if node is VisualInstance3D else []):
		if v is Light3D or v is GPUParticles3D or not (v as Node3D).is_visible_in_tree():
			continue
		var b: AABB = node.global_transform.affine_inverse() * (v as Node3D).global_transform * (v as VisualInstance3D).get_aabb()
		all = b if first else all.merge(b)
		first = false
	return all

func _hit(from: Vector3, to: Vector3) -> Dictionary:
	var ask := PhysicsRayQueryParameters3D.create(from, to)
	return root.world_3d.direct_space_state.intersect_ray(ask)

## The ground right under a place, or an empty answer.
func _ground(at: Vector3, high: float) -> Dictionary:
	var hit := _hit(at + Vector3.UP * high, at + Vector3.DOWN * 200.0)
	return hit if hit and (hit["normal"] as Vector3).y > 0.6 else {}

func _solid(who: Node3D) -> void:
	var eye := root.get_camera_3d()
	if eye == null and current_scene.find_children("*", "VisualInstance3D", true, false).is_empty():
		return _stop("There is nothing in 3D in this scene, so this character can't stand in it. Choose another scene.")
	current_scene.add_child(who)
	who.process_mode = Node.PROCESS_MODE_DISABLED
	who.global_transform = Transform3D(Basis.from_scale(who.scale), Vector3.ZERO)
	# a camera of the character itself doesn't take over
	for c: Node in who.find_children("*", "Camera3D", true, false):
		(c as Camera3D).current = false
	var box := _box(who)
	if box.size.length() < 0.01:
		return _stop("The file of this character shows nothing.")
	var tall := box.size.y
	var ahead := Vector3.FORWARD
	var from := Vector3(0, tall * 1.5, tall * 3.0)
	if eye:
		from = eye.global_position
		ahead = -eye.global_basis.z
	var note := ""
	var spot := Vector3.INF
	# first where the game itself looks, then nearer and farther along the same line
	var seen := _hit(from, from + ahead * 300.0)
	if seen and (seen["normal"] as Vector3).y > 0.6:
		spot = seen["position"]
	var flat := Vector3(ahead.x, 0, ahead.z).normalized() if Vector2(ahead.x, ahead.z).length() > 0.05 else Vector3.FORWARD
	if spot == Vector3.INF:
		for far: float in [3.0, 2.0, 5.0, 1.0, 8.0, 14.0, 0.0]:
			var under := _ground(from + flat * tall * far, tall)
			if under:
				spot = under["position"]
				break
	if spot == Vector3.INF:
		spot = from + flat * tall * 3.0 - Vector3.UP * tall * 0.6 if eye else Vector3.ZERO
		note = "The scene has no ground with a collision where its camera looks, so the feet may not touch anything."
	who.global_position = spot - Vector3.UP * box.position.y

	var cam := Camera3D.new()
	root.add_child(cam)
	if eye:
		cam.environment = eye.environment
		cam.attributes = eye.attributes
		cam.cull_mask = eye.cull_mask
	cam.fov = 34.0
	var width := maxf(box.size.x, box.size.z)
	var away := maxf(tall * 0.5 * 1.3, width * 0.5 * 1.25 * root.size.y / root.size.x) / tan(deg_to_rad(cam.fov * 0.5)) + width * 0.5
	cam.near = minf(0.05, away * 0.02)
	cam.far = maxf(eye.far if eye else 4000.0, away * 20.0)
	var middle := spot + Vector3.UP * tall * 0.5
	# from the side the game looks from, unless something stands in between there
	var best := -flat
	var room := -1.0
	for i in 8:
		var turn := -flat.rotated(Vector3.UP, TAU / 8.0 * (((i + 1) / 2) * (1 if i % 2 else -1)))
		var to := middle + turn * away + Vector3.UP * tall * 0.18
		var wall := _hit(middle, to)
		var free := (wall["position"] as Vector3).distance_to(middle) / away if wall else 1.0
		if free > room + 0.05:
			room = free
			best = turn
		if room >= 1.0:
			break
	if room < 1.0:
		note = "There is little room at this spot, so something may stand in front."
	cam.global_position = middle + best * away + Vector3.UP * tall * 0.18
	cam.look_at(middle)
	cam.make_current()

	# a model from Blender looks along +Z here, so the first picture is its front
	var front := atan2(best.x, best.z)
	var frames: Array[Image] = []
	var count: int = job["frames"]
	var size := who.scale
	if job["move"]:
		await _moving(who, cam, front, note)
		return
	# light that is worked out over several frames gets the time for it
	for i in 12:
		who.global_basis = Basis(Vector3.UP, front).scaled(size)
		await _shot()
	for i in count:
		who.global_basis = Basis(Vector3.UP, front + TAU * i / count).scaled(size)
		await _shot()
		frames.append(await _shot())
	_keep(frames, COLUMNS, note)

## One round of a movement, seen a little from the side. The camera goes along with someone who walks.
func _moving(who: Node3D, cam: Camera3D, front: float, note: String) -> void:
	var move: String = job["move"]
	var player: AnimationPlayer = null
	for p: Node in who.find_children("*", "AnimationPlayer", true, false):
		if (p as AnimationPlayer).has_animation(move):
			player = p
	if player == null:
		return _stop("The model in the game has no movement with the name %s." % move)
	# the skeleton only follows a character that is awake; its own code stays asleep
	for n: Node in [who] + who.find_children("*", "", true, false):
		n.set_script(null)
	who.process_mode = Node.PROCESS_MODE_ALWAYS
	who.global_basis = Basis(Vector3.UP, front + 0.9).scaled(who.scale)
	var ahead := who.global_basis.z.normalized() * float(job["metres"])
	var from := who.global_position
	var eye := cam.global_position
	var long := player.get_animation(move).length
	var frames: Array[Image] = []
	var count: int = job["frames"]
	player.play(move)
	player.pause()
	for i in range(-12, count):
		var at := fposmod(float(i) / count, 1.0)
		player.seek(long * at, true)
		who.global_position = from + ahead * at
		cam.global_position = eye + ahead * at
		await _shot()
		if i >= 0:
			frames.append(await _shot())
	_keep(frames, COLUMNS, note, { "seconds": long })

func _flat(who: Node2D) -> void:
	if job["move"]:
		return _stop("Only the movements of a 3D model can be filmed here.")
	if root.get_camera_3d():
		return _stop("This scene is in 3D and the character is flat. Choose a scene in 2D, or show it on a Sprite3D.")
	current_scene.add_child(who)
	who.process_mode = Node.PROCESS_MODE_DISABLED
	var eye := root.get_camera_2d()
	var middle := eye.get_screen_center_position() if eye else Vector2(ProjectSettings.get_setting("display/window/size/viewport_width"), ProjectSettings.get_setting("display/window/size/viewport_height")) * 0.5
	who.global_position = middle
	who.z_index = RenderingServer.CANVAS_ITEM_Z_MAX
	var tall := 0.0
	for s: Node in who.find_children("*", "Node2D", true, false) + [who]:
		if s is Sprite2D and (s as Sprite2D).texture:
			tall = maxf(tall, (s as Sprite2D).get_rect().size.y * absf((s as Sprite2D).global_scale.y))
		elif s is AnimatedSprite2D and (s as AnimatedSprite2D).sprite_frames:
			var a := s as AnimatedSprite2D
			if a.sprite_frames.has_animation(a.animation) and a.sprite_frames.get_frame_count(a.animation):
				tall = maxf(tall, a.sprite_frames.get_frame_texture(a.animation, 0).get_size().y * absf(a.global_scale.y))
	if tall < 1.0:
		return _stop("The file of this character shows nothing.")
	var cam := Camera2D.new()
	cam.process_mode = Node.PROCESS_MODE_ALWAYS
	root.add_child(cam)
	cam.global_position = middle
	cam.zoom = Vector2.ONE * (root.size.y * 0.5 / tall)
	cam.make_current()
	cam.reset_smoothing()
	var frames: Array[Image] = []
	for i in 3:
		await _shot()
	frames.append(await _shot())
	_keep(frames, 1, "")
