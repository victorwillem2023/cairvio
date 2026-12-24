extends SceneTree
## Draws one picture of a scene that is written down as data, for play.mjs beside this file. A scene can be made by anyone, so it holds
## only what is seen: nodes and resources from the lists below. It can't bring a script, read a file or reach the web.

const NODES := ["Node3D", "Camera3D", "WorldEnvironment", "MeshInstance3D", "DirectionalLight3D", "OmniLight3D", "SpotLight3D", "CPUParticles3D", "FogVolume", "Label3D", "ReflectionProbe",
	"CSGBox3D", "CSGSphere3D", "CSGCylinder3D", "CSGTorus3D", "CSGPolygon3D", "CSGCombiner3D",
	"Node2D", "Camera2D", "Polygon2D", "Line2D", "Sprite2D", "PointLight2D", "DirectionalLight2D", "LightOccluder2D", "CanvasModulate", "CPUParticles2D", "CanvasLayer",
	"Control", "Label", "ColorRect", "TextureRect", "Panel", "PanelContainer", "MarginContainer", "HBoxContainer", "VBoxContainer", "CenterContainer", "ProgressBar"]
const RESOURCES := ["Environment", "Sky", "ProceduralSkyMaterial", "PhysicalSkyMaterial", "PanoramaSkyMaterial", "CameraAttributesPractical",
	"StandardMaterial3D", "ORMMaterial3D", "ShaderMaterial", "FogMaterial", "CanvasItemMaterial", "Shader",
	"BoxMesh", "SphereMesh", "CapsuleMesh", "CylinderMesh", "PlaneMesh", "QuadMesh", "PrismMesh", "TorusMesh", "TextMesh",
	"Gradient", "GradientTexture1D", "GradientTexture2D", "NoiseTexture2D", "FastNoiseLite", "Curve", "CurveTexture", "OccluderPolygon2D",
	"LabelSettings", "StyleBoxFlat", "SystemFont"]
const MOST_NODES := 4000
const MOST_COPIES := 120000
## The triangles of all scattered copies together.
const MOST_TRIANGLES := 200000000
## What one point of the picture may cost in a shader, in rounds of its loops and calls of its functions.
const MOST_WORK := 20000
## The points of all shapes and the dots of all textures together, or one scene could fill the memory of the computer.
const MOST_DETAIL := 24000000

var job: Dictionary
var trouble: PackedStringArray = []
var made := 0
var copies := 0
var detail := 0
var scattered := 0
var grounds := 0
## What gives the ground its height. Null: it is flat.
var ground: FastNoiseLite
var ground_height := 0.0
var ground_calm := 0.0
var models := {}

func _initialize() -> void:
	job = JSON.parse_string(OS.get_environment("CAIRVIO_PLAY"))
	_go()

func _wrong(what: String) -> void:
	if trouble.size() < 20 and what not in trouble:
		trouble.append(what)

func _go() -> void:
	var data: Variant = JSON.parse_string(FileAccess.get_file_as_string(job["scene"]))
	if not data is Dictionary or not data.get("nodes") is Array:
		print("@play ", JSON.stringify({ "kind": "wrong", "what": "The scene has to be JSON with a list \"nodes\"." }))
		return quit(1)
	if job["guardMouse"]:
		DisplayServer.window_set_flag(DisplayServer.WINDOW_FLAG_NO_FOCUS, true)
	RenderingServer.render_loop_enabled = false
	# before this nothing has a place yet
	await process_frame
	# the ground comes first, whatever its place: other things stand on it
	for n: Variant in data["nodes"]:
		if n is Dictionary and n.get("ground") is Dictionary:
			_know_ground(n["ground"])
			break
	for n: Variant in data["nodes"]:
		_node(n, root)
	# noise is drawn in the background, and shapes that are cut out of each other are made at the next frame
	for i in 30:
		await process_frame
	await create_timer(0.3, true, false, true).timeout
	RenderingServer.render_loop_enabled = true
	for i in int(job.get("frames", 3)):
		await RenderingServer.frame_post_draw
	var shot := root.get_texture().get_image()
	for m: Variant in models.values():
		if m:
			m.free()
	if shot.save_png(job["out"]) != OK:
		_wrong("The picture couldn't be kept.")
	print("@play ", JSON.stringify({ "kind": "scene", "what": { "file": job["out"], "trouble": Array(trouble) } }))
	quit()

func _node(n: Variant, on: Node) -> void:
	if not n is Dictionary:
		return _wrong("A node is an object, like { \"new\": \"MeshInstance3D\" }.")
	made += 1
	if made > MOST_NODES:
		return _wrong("There are more than %d nodes. Use scatter for many copies." % MOST_NODES)
	var it: Node
	if n.has("model"):
		it = _model(str(n["model"]))
		if it:
			it = it.duplicate()
			if n.get("material") is Dictionary:
				var skin := _resource(n["material"]) as Material
				for m: MeshInstance3D in it.find_children("*", "MeshInstance3D", true, false):
					m.material_override = skin
	elif n.has("scatter"):
		it = _scatter(n)
	elif n.has("ground"):
		it = _ground(n)
	elif str(n.get("new")) in NODES:
		it = ClassDB.instantiate(n["new"])
	else:
		return _wrong("\"%s\" is no node that can be used here." % n.get("new"))
	if it == null:
		return
	on.add_child(it)
	for key: String in n:
		if key in ["new", "model", "scatter", "ground", "count", "in", "away", "scale_between", "calm", "seed", "children", "look_at", "on_ground", "size_of"] or (key == "material" and not n.has("new")):
			continue
		_put(it, key, n[key])
	if n.get("on_ground") and it is Node3D:
		it.position.y += _height(it.position.x, it.position.z)
	if n.has("look_at") and it is Node3D:
		var to := _vector(n["look_at"])
		if not to.is_equal_approx(it.global_position):
			it.look_at(to, Vector3.UP if absf((to - it.global_position).normalized().y) < 0.99 else Vector3.FORWARD)
	if it is Camera3D or it is Camera2D:
		it.make_current()
	for c: Variant in n.get("children", []) if n.get("children") is Array else []:
		_node(c, it)

func _numbers(v: Variant) -> Array:
	return v.filter(func(x: Variant) -> bool: return x is float or x is int) if v is Array else []

func _vector(v: Variant) -> Vector3:
	var a := _numbers(v)
	return Vector3(a[0], a[1], a[2]) if a.size() == 3 else Vector3.ONE * float(v) if v is float else Vector3.ZERO

## Sets one property, with the value as the kind that property has.
func _put(it: Object, key: String, v: Variant) -> void:
	if key in ["script", "resource_path", "scene_file_path"]:
		return _wrong("A scene can't set %s." % key)
	if not _fits_in(it, key, v):
		return _wrong("%s of %s is more than this computer should draw." % [key, it.get_class()])
	if it is Shader and key == "code":
		# Godot gets exactly the text that is looked at here
		v = _bare(str(v))
	if it is Shader and key == "code" and not _harmless(v):
		return _wrong("This shader can't be used here: no lines with #, no text in quotes, no while or do, and at most three loops like for (int i = 0; i < 8; i++), up to 64, that leave i alone, also without out, inout, frexp and modf, and have { } around an if. All of it together has to stay light.")
	if it is ShaderMaterial and key.begins_with("shader_parameter/"):
		it.set_shader_parameter(key.trim_prefix("shader_parameter/"), _free(v))
		return
	for p: Dictionary in it.get_property_list():
		if p["name"] == key:
			var value: Variant = _as(v, p)
			if value == null and v != null:
				return _wrong("%s can't be %s in %s." % [key, JSON.stringify(v).left(80), it.get_class()])
			it.set(key, value)
			return
	_wrong("%s has no \"%s\"." % [it.get_class(), key])

## Whether there is room for it in the memory of the computer.
func _fits_in(it: Object, key: String, v: Variant) -> bool:
	if v is String:
		return v.length() <= 8000
	if v is Array:
		return v.size() <= 5000
	if not v is float or v is bool:
		return true
	var n := absf(v)
	if not is_finite(n):
		return false
	if key.contains("mask") or key.contains("layers") or key == "seed":
		return n <= 4294967295.0
	if n > 1e6 or n > 60 and key in ["preprocess", "fixed_fps", "round_precision"] or key == "curve_step" and n < 0.5:
		return false
	var fine := 0
	if it is PrimitiveMesh or it is CSGShape3D:
		if key.contains("subdivide") or key.contains("segments") or key.contains("rings") or key.contains("sides"):
			if n > 1024:
				return false
			fine = int(n * n)
	elif it is Texture2D and key in ["width", "height"]:
		if n > 2048:
			return false
		fine = int(n * n)
	elif key == "amount" and (it is CPUParticles3D or it is CPUParticles2D):
		if n > 20000:
			return false
		fine = int(n * 20)
	if key.contains("octaves") and n > 10 or key in ["font_size", "outline_size"] and n > 512:
		return false
	detail += fine
	return detail <= MOST_DETAIL

## A shader without its comments. A space comes where one was, so what stood on both sides of it never becomes one word.
static func _bare(code: String) -> String:
	return RegEx.create_from_string("(?s)/\\*.*?\\*/|//[^\\n]*").sub(code, " ", true)

## A shader runs on the graphics card, which has no way to stop one that never ends. And a line with # can have Godot open a file.
static func _harmless(plain: String) -> bool:
	if ["#", "\"", "/*", "*/", "//"].any(func(mark: String) -> bool: return mark in plain) or RegEx.create_from_string("\\b(while|do)\\b").search(plain):
		return false
	var all := RegEx.create_from_string("\\bfor\\b").search_all(plain).size()
	var good := RegEx.create_from_string("\\bfor\\s*\\(\\s*int\\s+(\\w+)\\s*=\\s*\\d+\\s*;\\s*(\\w+)\\s*<=?\\s*(\\d{1,2})\\s*;\\s*(\\w+)\\+\\+\\s*\\)")
	var loops := good.search_all(plain)
	if loops.size() != all or all > 3 or (all > 0 and RegEx.create_from_string("\\b(inout|out|frexp|modf|[ui]mulExtended|uaddCarry|usubBorrow)\\b").search(plain)):
		return false
	# a counter in brackets is still the counter
	var rest := good.sub(plain, " ", true).replace("(", " ").replace(")", " ")
	# and a new one with the same name, like vec2 i = floor(p), is another
	rest = RegEx.create_from_string("\\b(?:float|int|uint|bool|[biu]?vec[234]|mat[234])\\s+\\w+\\s*=(?!=)").sub(rest, " ", true)
	for l in loops:
		var i := l.get_string(1)
		if l.get_string(2) != i or l.get_string(4) != i or int(l.get_string(3)) > 64:
			return false
		if RegEx.create_from_string("\\b%s\\s*(\\+\\+|--|[-+*/%%&|^]=|<<=|>>=|=(?!=))|(\\+\\+|--)\\s*%s\\b" % [i, i]).search(rest):
			return false
	# a function that calls another twice, which calls another twice, needs no loop to never be done
	var costs := {}
	var cost := 0
	# the names before a { outside every function: one of them is that of the function
	var names: Array[String] = []
	# how many rounds the code here goes, and that of the blocks around it
	var rounds := 1
	var around: Array[int] = []
	var next := 1
	for t in RegEx.create_from_string(good.get_pattern() + "|(\\w+)\\s*\\(|[{};]").search_all(plain):
		if rounds * next > MOST_WORK or cost > MOST_WORK:
			return false
		var its := t.get_string(5)
		if t.get_string(3):
			next *= int(t.get_string(3)) + 1
			cost += rounds * next
			if RegEx.create_from_string("^\\s*(if|switch)\\b").search(plain.substr(t.get_end())):
				return false
		elif its:
			if around.is_empty():
				names.append(its)
			cost += rounds * next * int(costs.get(its, 0))
		elif t.get_string() == "{":
			if around.is_empty():
				cost = 1
			around.append(rounds)
			rounds *= next
			next = 1
		elif t.get_string() == "}":
			if around.is_empty():
				return false
			rounds = around.pop_back()
			next = 1
			if around.is_empty():
				for n in names:
					costs[n] = int(costs.get(n, 0)) + cost
				names.clear()
		else:
			next = 1
			if around.is_empty():
				names.clear()
	return cost <= MOST_WORK

## For a shader, which doesn't say beforehand what it takes.
func _free(v: Variant) -> Variant:
	if v is Dictionary:
		return _resource(v)
	if v is String:
		return Color.html(v) if Color.html_is_valid(v) else null
	var a := _numbers(v)
	match a.size():
		2: return Vector2(a[0], a[1])
		3: return Vector3(a[0], a[1], a[2])
		4: return Vector4(a[0], a[1], a[2], a[3])
	return v if v is float or v is bool else null

func _as(v: Variant, p: Dictionary) -> Variant:
	var a := _numbers(v)
	match int(p["type"]):
		TYPE_BOOL: return v if v is bool else null
		TYPE_INT:
			if v is String:
				# a choice by its name, like "Alpha Scissor"
				var next := 0
				for o: String in str(p["hint_string"]).split(","):
					var pair := o.split(":")
					if pair.size() > 1:
						next = int(pair[-1])
					if pair[0].strip_edges().to_lower() == v.to_lower():
						return next
					next += 1
				return null
			return int(v) if v is float else null
		TYPE_FLOAT: return float(v) if v is float else null
		TYPE_STRING, TYPE_STRING_NAME: return v if v is String else null
		TYPE_VECTOR2: return Vector2(a[0], a[1]) if a.size() == 2 else null
		TYPE_VECTOR2I: return Vector2i(a[0], a[1]) if a.size() == 2 else null
		TYPE_VECTOR3: return Vector3(a[0], a[1], a[2]) if a.size() == 3 else Vector3.ONE * v if v is float else null
		TYPE_VECTOR4: return Vector4(a[0], a[1], a[2], a[3]) if a.size() == 4 else null
		TYPE_COLOR: return Color.html(v) if v is String and Color.html_is_valid(v) else Color(a[0], a[1], a[2], a[3] if a.size() > 3 else 1.0) if a.size() > 2 else null
		TYPE_PACKED_FLOAT32_ARRAY: return PackedFloat32Array(a) if v is Array else null
		TYPE_PACKED_STRING_ARRAY: return PackedStringArray(v) if v is Array and v.all(func(x: Variant) -> bool: return x is String) else null
		TYPE_PACKED_COLOR_ARRAY: return PackedColorArray(v.filter(func(x: Variant) -> bool: return x is String and Color.html_is_valid(x)).map(func(x: String) -> Color: return Color.html(x))) if v is Array else null
		TYPE_PACKED_VECTOR2_ARRAY: return PackedVector2Array(v.map(_numbers).filter(func(x: Array) -> bool: return x.size() == 2).map(func(x: Array) -> Vector2: return Vector2(x[0], x[1]))) if v is Array else null
		TYPE_OBJECT:
			var r: Resource = _resource(v) if v is Dictionary else null
			return r if r and _fits(r, str(p["hint_string"])) else null
	return null

func _fits(r: Resource, kinds: String) -> bool:
	return kinds == "" or Array(kinds.split(",")).any(func(k: String) -> bool: return not k.begins_with("-") and r.is_class(k))

func _resource(v: Dictionary) -> Resource:
	if v.has("surface"):
		return _surface(v)
	if v.get("sky") is String:
		var pano := PanoramaSkyMaterial.new()
		pano.panorama = _picture(_file("sky", str(v["sky"]), ["hdr"]))
		return pano
	if str(v.get("new")) not in RESOURCES:
		_wrong("\"%s\" is no resource that can be used here." % v.get("new"))
		return null
	var it: Resource = ClassDB.instantiate(v["new"])
	if it is Curve:
		for at: Variant in v.get("points", []) if v.get("points") is Array else []:
			var a := _numbers(at)
			if a.size() == 2:
				it.add_point(Vector2(a[0], a[1]))
		return it
	# a shader first: its material has no parameters before that
	for key: String in v:
		if key == "shader":
			_put(it, key, v[key])
	for key: String in v:
		if key not in ["new", "shader"]:
			_put(it, key, v[key])
	return it

## A file of something that was fetched before, by its name alone.
func _file(what: String, name: String, kinds: Array) -> String:
	if job["things"].has(what + " " + name):
		return job["things"][what + " " + name]
	if name.is_valid_filename() and not name.begins_with("."):
		for group: String in ["", "models", "surfaces", "skies"]:
			var at: String = str(job["scans"]).path_join(group).path_join(name)
			for f in DirAccess.get_files_at(at) if job["scans"] and DirAccess.dir_exists_absolute(at) else PackedStringArray():
				if f.get_extension().to_lower() in kinds:
					return at.path_join(f)
	_wrong("\"%s\" isn't there. Fetch it first." % name)
	return ""

func _picture(file: String) -> Texture2D:
	if not file or not FileAccess.file_exists(file):
		return null
	var image := Image.load_from_file(file)
	if image == null:
		return null
	if not image.is_compressed() and image.get_format() < Image.FORMAT_RF:
		image.generate_mipmaps()
	return ImageTexture.create_from_image(image)

## A photographed surface, as large as it is in the world. What else is said goes on top.
func _surface(v: Dictionary) -> Material:
	var at := _file("surface", str(v["surface"]), ["jpg"]).get_base_dir()
	var m := StandardMaterial3D.new()
	if not at:
		return m
	m.albedo_texture = _picture(at.path_join("colour.jpg"))
	m.normal_enabled = true
	m.normal_texture = _picture(at.path_join("relief.jpg"))
	var arm := _picture(at.path_join("arm.jpg"))
	m.roughness_texture = arm if arm else _picture(at.path_join("rough.jpg"))
	if arm:
		m.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_GREEN
		m.ao_enabled = true
		m.ao_texture = arm
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	m.uv1_scale = Vector3.ONE / maxf(0.05, float(v["across"]) if v.get("across") is float else 2.0)
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	for key: String in v:
		if key not in ["surface", "across"]:
			_put(m, key, v[key])
	return m

## A model with everything in it, or nothing when that can't be. Godot opens what a model names with its own loader, and that can lead
## to a file with code, so here Godot gets no names at all: the pictures and shapes beside the model are read as bytes and put inside.
static func _whole(file: String) -> PackedByteArray:
	var bytes := FileAccess.get_file_as_bytes(file)
	var packed := bytes.slice(0, 4).get_string_from_ascii() == "glTF"
	var rest := PackedByteArray()
	if packed:
		if bytes.size() < 20 or bytes.decode_u32(12) > bytes.size() - 20 or bytes.slice(16, 20).get_string_from_ascii() != "JSON":
			return []
		var end := 20 + bytes.decode_u32(12)
		rest = bytes.slice(end)
		bytes = bytes.slice(20, end)
	var data: Variant = JSON.parse_string(bytes.get_string_from_utf8())
	if not data is Dictionary or not _inlined(data, file.get_base_dir()):
		return []
	# written again, so that Godot reads exactly what was looked at here
	var text := JSON.stringify(data, "", false, true).to_utf8_buffer()
	if not packed:
		return text
	while text.size() % 4:
		text.append(32)
	var out := "glTF".to_ascii_buffer()
	out.resize(20)
	out.encode_u32(4, 2)
	out.encode_u32(8, 20 + text.size() + rest.size())
	out.encode_u32(12, text.size())
	out.encode_u32(16, 0x4E4F534A)
	return out + text + rest

static func _inlined(v: Variant, folder: String) -> bool:
	if v is Array:
		return v.all(func(x: Variant) -> bool: return _inlined(x, folder))
	if not v is Dictionary:
		return true
	for key: String in v:
		if key != "uri":
			if not _inlined(v[key], folder):
				return false
			continue
		var uri := str(v[key]).replace("%20", " ")
		if uri.begins_with("data:"):
			continue
		var kind := RegEx.create_from_string("(?i)^\\w[\\w ./()+-]*\\.(png|jpe?g|webp|bin)$").search(uri)
		if kind == null or ".." in uri or not FileAccess.file_exists(folder.path_join(uri)):
			return false
		var its: String = { "png": "image/png", "webp": "image/webp", "bin": "application/octet-stream" }.get(kind.get_string(1).to_lower(), "image/jpeg")
		v[key] = "data:%s;base64,%s" % [its, Marshalls.raw_to_base64(FileAccess.get_file_as_bytes(folder.path_join(uri)))]
	return true

func _model(name: String) -> Node:
	if not models.has(name):
		models[name] = null
		var file := _file("model", name, ["gltf", "glb"])
		var whole := _whole(file) if file else PackedByteArray()
		if file and whole.is_empty():
			_wrong("The model \"%s\" can't be read, or names files that aren't beside it." % name)
		elif file:
			var doc := GLTFDocument.new()
			var state := GLTFState.new()
			if doc.append_from_buffer(whole, "", state) == OK:
				models[name] = doc.generate_scene(state)
			if models[name] == null:
				_wrong("The model \"%s\" can't be read." % name)
			else:
				for m: MeshInstance3D in models[name].find_children("*", "MeshInstance3D", true, false):
					for i in m.mesh.get_surface_count():
						var skin := m.mesh.surface_get_material(i) as BaseMaterial3D
						# leaves and grass: hard edges, and light that comes through
						if skin and skin.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
							skin.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
							skin.alpha_scissor_threshold = 0.4
							skin.cull_mode = BaseMaterial3D.CULL_DISABLED
							skin.backlight_enabled = true
							skin.backlight = Color(0.35, 0.4, 0.2)
	return models[name]

func _know_ground(g: Dictionary) -> void:
	ground = FastNoiseLite.new()
	ground.seed = int(g.get("seed", 1))
	ground.frequency = 1.0 / maxf(1.0, float(g.get("between", 30.0)))
	ground_height = float(g.get("height", 0.0))
	ground_calm = float(g.get("calm", 0.0))

## How high the ground is. `calm`: so many metres round the middle stay flat, and it rises slowly after that.
func _height(x: float, z: float) -> float:
	if ground == null or ground_height == 0.0:
		return 0.0
	var h := (ground.get_noise_2d(x, z) * 0.5 + 0.5) * ground_height
	return h * smoothstep(ground_calm, ground_calm * 2.0 + 1.0, Vector2(x, z).length()) if ground_calm > 0.0 else h

func _ground(n: Dictionary) -> Node3D:
	grounds += 1
	if grounds > 4:
		_wrong("There are more than four grounds.")
		return null
	if not n["ground"] is Dictionary:
		_wrong("The ground is an object, like { \"size\": [80, 80], \"height\": 4 }.")
		return null
	var size := _numbers(n["ground"].get("size", [80.0, 80.0]))
	if size.size() != 2:
		size = [80.0, 80.0]
	var many := 220
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for j in many + 1:
		for i in many + 1:
			var x: float = (float(i) / many - 0.5) * size[0]
			var z: float = (float(j) / many - 0.5) * size[1]
			tool.set_uv(Vector2(float(i) / many, float(j) / many))
			tool.add_vertex(Vector3(x, _height(x, z), z))
	for j in many:
		for i in many:
			var a := j * (many + 1) + i
			for k: int in [a, a + 1, a + many + 1, a + 1, a + many + 2, a + many + 1]:
				tool.add_index(k)
	tool.generate_normals()
	var it := MeshInstance3D.new()
	it.mesh = tool.commit()
	if n.get("material") is Dictionary:
		it.material_override = _resource(n["material"]) as Material
	return it

## Many copies of one model or mesh, by chance but the same each time. A model with several pieces in it, like a set of rocks, gives a mix of them.
func _scatter(n: Dictionary) -> Node3D:
	var what: Variant = n["scatter"]
	var meshes: Array[Mesh] = []
	var turns: Array[Transform3D] = []
	if what is String:
		var model := _model(what)
		if model == null:
			return null
		for m: MeshInstance3D in model.find_children("*", "MeshInstance3D", true, false):
			var own := Transform3D.IDENTITY
			var up: Node = m
			while up != null:
				if up is Node3D:
					own = up.transform * own
				up = up.get_parent()
			var box := own * m.get_aabb()
			meshes.append(m.mesh)
			turns.append(Transform3D(Basis.IDENTITY, -Vector3(box.get_center().x, box.position.y, box.get_center().z)) * own)
	elif what is Dictionary:
		var mesh := _resource(what) as Mesh
		if mesh:
			meshes.append(mesh)
			turns.append(Transform3D(Basis.IDENTITY, Vector3(0, -mesh.get_aabb().position.y, 0)))
	if meshes.is_empty():
		_wrong("There is nothing to scatter in %s." % JSON.stringify(what).left(80))
		return null
	var area := _numbers(n.get("in"))
	if area.size() != 4:
		area = [-20.0, -20.0, 20.0, 20.0]
	# a place that stays free: x, z and how far round it, or a strip from one point to another
	var free: Array = n.get("away", []) if n.get("away") is Array else []
	var big := _numbers(n.get("scale_between"))
	if big.size() != 2:
		big = [0.8, 1.2]
	var chance := RandomNumberGenerator.new()
	chance.seed = int(n.get("seed", 1))
	var places: Array = meshes.map(func(_m: Mesh) -> Array: return [])
	var wanted := clampi(int(n.get("count", 50)), 0, MOST_COPIES)
	copies += wanted
	if copies > MOST_COPIES:
		_wrong("There are more than %d scattered copies." % MOST_COPIES)
		return null
	for i in wanted:
		var x := chance.randf_range(area[0], area[2])
		var z := chance.randf_range(area[1], area[3])
		var size := chance.randf_range(big[0], big[1])
		var turn := chance.randf_range(0.0, TAU)
		var nth := chance.randi() % meshes.size()
		if free.any(func(f: Variant) -> bool: return _inside(Vector2(x, z), _numbers(f))):
			continue
		places[nth].append(Transform3D(Basis(Vector3.UP, turn).scaled(Vector3.ONE * size), Vector3(x, _height(x, z), z)) * turns[nth])
	for k in meshes.size():
		scattered += places[k].size() * meshes[k].get_faces().size() / 3
	if scattered > MOST_TRIANGLES:
		_wrong("The scattered copies have too many triangles together. Take a lighter model, or fewer of them.")
		return null
	var it := Node3D.new()
	for k in meshes.size():
		var many := MultiMesh.new()
		many.transform_format = MultiMesh.TRANSFORM_3D
		many.mesh = meshes[k]
		many.instance_count = places[k].size()
		for i in places[k].size():
			many.set_instance_transform(i, places[k][i])
		var show := MultiMeshInstance3D.new()
		show.multimesh = many
		if n.get("material") is Dictionary:
			show.material_override = _resource(n["material"]) as Material
		it.add_child(show)
	return it

func _inside(at: Vector2, f: Array) -> bool:
	if f.size() == 3:
		return at.distance_to(Vector2(f[0], f[1])) < f[2]
	if f.size() == 5:
		return at.distance_to(Geometry2D.get_closest_point_to_segment(at, Vector2(f[0], f[1]), Vector2(f[2], f[3]))) < f[4]
	return false
