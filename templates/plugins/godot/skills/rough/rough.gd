extends SceneTree
# the game's own rules for its code don't count here
@warning_ignore_start("untyped_declaration", "inferred_declaration", "unsafe_property_access", "unsafe_method_access", "unsafe_cast", "unsafe_call_argument", "return_value_discarded")
## Walks and jumps through a rough 3D level as a player of a given size can, for rough.mjs beside this file, which starts it. It is never part of the game.
## It looks at the level in small squares, seen from above. Squares a player can walk between are one area; from one area to another they jump or fall.

const MOST := 160_000
const SLOPE := 0.7

var job: Dictionary
var level: Node3D
var space: PhysicsDirectSpaceState3D
var body := CapsuleShape3D.new()
var cell := 0.3
## Every place to stand: where, in which square, and which area it belongs to.
var spots: Array[Vector3] = []
var area: PackedInt32Array = []
var at := {}
## True when two areas were so far apart in tries that one jump may be missed.
var unsure := false

func _initialize() -> void:
	job = JSON.parse_string(OS.get_environment("CAIRVIO_PLAY"))
	_go.call()

func _say(kind: String, what: Variant) -> void:
	print("@play ", JSON.stringify({ "kind": kind, "what": what }, "", false))

func _stop(why: String) -> void:
	_say("wrong", why)
	quit(1)

func _go() -> void:
	await process_frame
	var file: PackedScene = load(job["level"]) as PackedScene
	level = file.instantiate() as Node3D if file else null
	if level == null:
		return _stop("%s is no 3D scene." % job["level"])
	root.add_child(level)
	current_scene = level
	# shapes made of others are worked out a moment later
	for i in 4:
		await physics_frame
	space = root.world_3d.direct_space_state
	# a player or a crate that is in the level already is no wall
	for n: Node in _all(level, true):
		if n is CollisionObject3D and _moves(n):
			n.collision_layer = 0
	await physics_frame
	if job["do"] == "glb":
		return _out()
	body.radius = job["wide"] * 0.45
	body.height = maxf(body.radius * 2.0, job["high"] - job["step"])
	_check()
	if job.get("pictures"):
		await _draw()
	quit()

## The mouse belongs to the person, also when a player in the level asks for it.
func _process(_delta: float) -> bool:
	if job.get("guardMouse") and Input.mouse_mode != Input.MOUSE_MODE_VISIBLE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	return false

## Every part of the level. Who moves through it, with all they hold, only when `also` says so.
func _all(node: Node, also := false, out: Array = []) -> Array:
	if also or not (node is CharacterBody3D or node is RigidBody3D):
		out.append(node)
		for child in node.get_children():
			_all(child, also, out)
	return out

func _moves(node: Node) -> bool:
	while node and node != level:
		if node is CharacterBody3D or node is RigidBody3D:
			return true
		node = node.get_parent()
	return false

## What a part looks like or stops, as boxes in the level.
func _boxes(n: Node, only_solid: bool) -> Array[AABB]:
	var out: Array[AABB] = []
	if n is GridMap:
		var all: Array = n.get_meshes()
		for i in range(0, all.size(), 2):
			out.append(n.global_transform * (all[i] as Transform3D) * (all[i + 1] as Mesh).get_aabb())
	elif n is CSGShape3D:
		if n.is_root_shape() and (n.use_collision or not only_solid):
			out.append(n.global_transform * n.get_aabb())
	elif n is CollisionShape3D:
		if only_solid and n.shape and not n.disabled and not n.shape is WorldBoundaryShape3D and not n.get_parent() is Area3D:
			out.append(n.global_transform * n.shape.get_debug_mesh().get_aabb())
	elif n is MeshInstance3D or n is MultiMeshInstance3D:
		if not only_solid:
			out.append(n.global_transform * n.get_aabb())
	return out

func _box(only_solid := false) -> AABB:
	var out := AABB()
	var first := true
	for n: Node in _all(level):
		for b in _boxes(n, only_solid):
			if b.size.length() > 0.0:
				out = b if first else out.merge(b)
				first = false
	return out

## What has no wall or floor for a player, although it can be seen.
func _hollow() -> Array:
	var out := []
	for n: Node in _all(level):
		var solid := true
		if n is CSGShape3D:
			solid = not n.is_root_shape() or n.use_collision
		elif n is MeshInstance3D and n.mesh:
			solid = _stops(n)
		elif n is GridMap and n.mesh_library:
			solid = n.get_used_cells().all(func(c: Vector3i) -> bool: return not n.mesh_library.get_item_shapes(n.get_cell_item(c)).is_empty())
		if not solid:
			out.append(str(level.get_path_to(n)))
	return out

## Whether something is there to stop a player, under this mesh, above it or beside it.
func _stops(n: MeshInstance3D) -> bool:
	var b := n.get_aabb()
	var size := n.global_transform.basis.get_scale().abs() * b.size
	var part := BoxShape3D.new()
	# a little smaller, so that the floor it stands on doesn't count
	part.size = (size * 0.8).max(Vector3.ONE * 0.01)
	var q := PhysicsShapeQueryParameters3D.new()
	q.shape = part
	q.transform = Transform3D(n.global_transform.basis.orthonormalized(), n.global_transform * b.get_center())
	return not space.intersect_shape(q, 1).is_empty()

func _places() -> Dictionary:
	var out := {}
	for n: Node in _all(level):
		var name := str(n.name).to_lower()
		if n is Node3D and (name in ["start", "exit"] or n is Marker3D or name == "place" or name.begins_with("place ") or name.begins_with("place_") or name.begins_with("place-")):
			var called := name if name in ["start", "exit"] else str(n.name)
			out[called if not out.has(called) else str(level.get_path_to(n))] = n.global_position
	return out

func _stand(box: AABB) -> void:
	var fits := PhysicsShapeQueryParameters3D.new()
	fits.shape = body
	var down := PhysicsRayQueryParameters3D.new()
	var many := Vector2i(ceili(box.size.x / cell), ceili(box.size.z / cell))
	for x in many.x:
		for z in many.y:
			var from := Vector3(box.position.x + (x + 0.5) * cell, box.end.y + 1.0, box.position.z + (z + 0.5) * cell)
			var found := []
			for storey in 12:
				down.from = from
				down.to = Vector3(from.x, box.position.y - 1.0, from.z)
				var hit := space.intersect_ray(down)
				if not hit:
					break
				var p: Vector3 = hit["position"]
				from.y = p.y - 0.02
				if hit["normal"].y < SLOPE:
					continue
				# a door can lie between two squares, so look a little beside the middle too
				for beside: Vector2 in [Vector2.ZERO, Vector2.UP, Vector2.DOWN, Vector2.LEFT, Vector2.RIGHT, Vector2(1, 1), Vector2(-1, 1), Vector2(1, -1), Vector2(-1, -1)]:
					var q := p
					if beside:
						down.from = p + Vector3(beside.x * cell / 3.0, job["step"] + 0.01, beside.y * cell / 3.0)
						down.to = down.from + Vector3.DOWN * (job["step"] * 2.0 + 0.02)
						var floor_there := space.intersect_ray(down)
						if not floor_there or floor_there["normal"].y < SLOPE:
							continue
						q = floor_there["position"]
					fits.transform = Transform3D(Basis(), q + Vector3.UP * (job["step"] + body.height / 2.0))
					if space.intersect_shape(fits, 1).is_empty():
						found.append(spots.size())
						spots.append(q)
						break
			if found:
				at[Vector2i(x, z)] = found

func _square(p: Vector3, box: AABB) -> Vector2i:
	return Vector2i(floori((p.x - box.position.x) / cell), floori((p.z - box.position.z) / cell))

## Joins what a player can walk between, and gives the edge of every area.
func _areas(box: AABB) -> Dictionary:
	area.resize(spots.size())
	area.fill(-1)
	var edges := {}
	var count := 0
	for first in spots.size():
		if area[first] >= 0:
			continue
		area[first] = count
		var next := [first]
		var edge: Array[int] = []
		while next:
			var i: int = next.pop_back()
			var here := _square(spots[i], box)
			var around := 0
			for dx in range(-1, 2):
				for dz in range(-1, 2):
					if dx == 0 and dz == 0:
						continue
					for j: int in at.get(here + Vector2i(dx, dz), []):
						if absf(spots[j].y - spots[i].y) <= job["step"] * (1.0 if dx == 0 or dz == 0 else 1.42) and _beside(spots[i], spots[j]):
							around += 1
							if area[j] < 0:
								area[j] = count
								next.append(j)
			if around < 8:
				edge.append(i)
		edges[count] = edge
		count += 1
	return edges

## In a large level the squares are so far apart that a wall fits between two of them.
func _beside(a: Vector3, b: Vector3) -> bool:
	if Vector2(b.x - a.x, b.z - a.z).length() < body.radius * 1.9:
		return true
	var up: Vector3 = Vector3.UP * (maxf(a.y, b.y) + job["step"] + body.height / 2.0)
	return _free(Vector3(a.x, 0, a.z) + up, Vector3(b.x, 0, b.z) + up)

func _free(from: Vector3, to: Vector3) -> bool:
	var q := PhysicsShapeQueryParameters3D.new()
	q.shape = body
	q.transform = Transform3D(Basis(), from)
	q.motion = to - from
	return space.cast_motion(q)[0] >= 1.0

func _near(a: Vector3, b: Vector3) -> bool:
	var up := b.y - a.y
	var flat := Vector2(b.x - a.x, b.z - a.z).length()
	if up > job["jump"] or -up > job["fall"]:
		return false
	# the higher they have to land, the shorter the jump
	return flat <= job["far"] * (1.0 + sqrt(1.0 - maxf(up, 0.0) / maxf(job["jump"], 0.001))) / 2.0

## Up, across and down again, at the height that is needed.
func _leap(a: Vector3, b: Vector3) -> bool:
	var lift: float = job["step"] + body.height / 2.0 + 0.02
	for high: float in [maxf(a.y, b.y), minf(a.y + job["jump"], maxf(a.y, b.y) + 0.6)]:
		var top := Vector3(a.x, high + lift, a.z)
		var over := Vector3(b.x, high + lift, b.z)
		if _free(a + Vector3.UP * lift, top) and _free(top, over) and _free(over, b + Vector3.UP * lift):
			return true
	return false

## From which area a player gets to which other one, and how.
func _links(edges: Dictionary, box: AABB) -> Dictionary:
	var out := {}
	var near := {}
	var wide: float = maxf(job["far"], cell * 2.0)
	for a: int in edges:
		out[a] = {}
		for i: int in edges[a]:
			var key := Vector2i((_square(spots[i], box) as Vector2) * cell / wide)
			if not near.has(key):
				near[key] = []
			near[key].append(i)
	for a: int in edges:
		var tries := {}
		for i: int in edges[a]:
			var key := Vector2i((_square(spots[i], box) as Vector2) * cell / wide)
			for dx in range(-1, 2):
				for dz in range(-1, 2):
					for j: int in near.get(key + Vector2i(dx, dz), []):
						var b := area[j]
						if b == a or out[a].has(b) or not _near(spots[i], spots[j]):
							continue
						if tries.get(b, 0) > 4000:
							unsure = true
							continue
						tries[b] = tries.get(b, 0) + 1
						if _leap(spots[i], spots[j]):
							out[a][b] = [i, j]
	return out

func _reach(from: int, links: Dictionary) -> Dictionary:
	var been := { from: [] }
	var next := [from]
	while next:
		var a: int = next.pop_front()
		for b: int in links[a]:
			if not been.has(b):
				been[b] = been[a] + [links[a][b]]
				next.append(b)
	return been

func _round(p: Vector3) -> Array:
	return [snappedf(p.x, 0.1), snappedf(p.y, 0.1), snappedf(p.z, 0.1)]

var _marks: Array[Vector3] = []
var _stuck: Array[Vector3] = []

func _check() -> void:
	var seen := _box()
	if seen.size.length() == 0.0:
		return _say("wrong", "There is nothing to see in this level.")
	# a wide sea without a floor would only make the squares larger
	var box := _box(true)
	if box.size.length() == 0.0:
		box = seen
	cell = maxf(job["wide"] * 0.375, sqrt(box.size.x * box.size.z / MOST))
	var out := { "size": _round(seen.size), "cell": cell, "hollow": _hollow(), "places": [], "trapped": [], "start": true, "exit": true }
	var places := _places()
	_stand(box)
	var edges := _areas(box)
	var of := {}
	for name: String in places:
		# the place itself can float a little, or stand in the floor
		var best := -1
		for i in spots.size():
			var off: Vector3 = spots[i] - places[name]
			if Vector2(off.x, off.z).length() < maxf(1.0, cell * 2.0) and off.y < 0.6 and off.y > -2.5 and (best < 0 or off.length() < spots[best].distance_to(places[name])):
				best = i
		of[name] = best
	out["start"] = places.has("start")
	out["exit"] = places.has("exit")
	if places.has("start") and of["start"] >= 0:
		var links := _links(edges, box)
		var been := _reach(area[of["start"]], links)
		for name: String in places:
			if name == "start":
				continue
			var i: int = of[name]
			var way: Array = been.get(area[i], []) if i >= 0 else []
			out["places"].append({ "name": name, "at": _round(places[name]), "floor": i >= 0, "reached": i >= 0 and been.has(area[i]), "jumps": way.map(func(l: Array) -> Dictionary: return { "from": _round(spots[l[0]]), "to": _round(spots[l[1]]) }) })
			for l: Array in way:
				_marks.append(spots[l[0]])
				_marks.append(spots[l[1]])
		if places.has("exit") and of["exit"] >= 0 and been.has(area[of["exit"]]):
			var back := {}
			for a: int in links:
				for b: int in links[a]:
					if not back.has(b):
						back[b] = []
					back[b].append(a)
			var home := { area[of["exit"]]: true }
			var next := [area[of["exit"]]]
			while next:
				for a: int in back.get(next.pop_back(), []):
					if not home.has(a):
						home[a] = true
						next.append(a)
			var many := {}
			for i in spots.size():
				if been.has(area[i]) and not home.has(area[i]):
					if not many.has(area[i]):
						many[area[i]] = []
					many[area[i]].append(spots[i])
			for a: int in many:
				# a ledge that is only a few squares large is no place to get stuck
				if many[a].size() * cell * cell >= 0.5:
					out["trapped"].append({ "at": _round(many[a][many[a].size() / 2]), "metres": snappedf(many[a].size() * cell * cell, 0.1) })
					_stuck.append_array(many[a])
	elif places.has("start"):
		out["nowhere"] = true
	out["unsure"] = unsure
	_say("level", out)

func _dots(where: Array[Vector3], colour: Color, size: float) -> void:
	if where.is_empty():
		return
	var ball := SphereMesh.new()
	ball.radius = size
	ball.height = size * 2.0
	var paint := StandardMaterial3D.new()
	paint.albedo_color = colour
	paint.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	paint.no_depth_test = true
	ball.material = paint
	var many := MultiMesh.new()
	many.transform_format = MultiMesh.TRANSFORM_3D
	many.mesh = ball
	many.instance_count = where.size()
	for i in where.size():
		many.set_instance_transform(i, Transform3D(Basis(), where[i] + Vector3.UP * size))
	var shown := MultiMeshInstance3D.new()
	shown.multimesh = many
	root.add_child(shown)

func _draw() -> void:
	var box := _box()
	var large := maxf(box.size.length(), 1.0)
	var places := _places()
	var only := func(names: Callable) -> Array[Vector3]:
		var out: Array[Vector3] = []
		for n: String in places:
			if names.call(n):
				out.append(places[n])
		return out
	_dots(_stuck, Color(1.0, 0.5, 0.0), cell * 0.35)
	_dots(_marks, Color(0.2, 0.5, 1.0), large * 0.006)
	_dots(only.call(func(n: String) -> bool: return n == "start"), Color(0.1, 0.8, 0.2), large * 0.012)
	_dots(only.call(func(n: String) -> bool: return n == "exit"), Color(0.9, 0.1, 0.1), large * 0.012)
	_dots(only.call(func(n: String) -> bool: return n not in ["start", "exit"]), Color(0.9, 0.8, 0.1), large * 0.01)
	if not _all(level).any(func(n: Node) -> bool: return n is Light3D):
		var sun := DirectionalLight3D.new()
		sun.rotation_degrees = Vector3(-55, 35, 0)
		sun.shadow_enabled = true
		root.add_child(sun)
	if not _all(level).any(func(n: Node) -> bool: return n is WorldEnvironment):
		var air := WorldEnvironment.new()
		air.environment = Environment.new()
		air.environment.background_mode = Environment.BG_COLOR
		air.environment.background_color = Color(0.75, 0.8, 0.86)
		air.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		air.environment.ambient_light_color = Color(0.6, 0.65, 0.75)
		root.add_child(air)
	var eye := Camera3D.new()
	eye.projection = Camera3D.PROJECTION_ORTHOGONAL
	eye.far = large * 6.0
	root.add_child(eye)
	eye.make_current()
	var middle := box.get_center()
	var shape: Vector2 = root.get_visible_rect().size
	for view: Array in [["above", Vector3(0, 1, 0.0001)], ["corner", Vector3(0.7, 0.8, 1.0)]]:
		eye.look_at_from_position(middle + view[1].normalized() * large * 2.0, middle)
		# as large as fits, whatever way the level lies
		var need := 0.0
		for i in 8:
			var p := eye.global_transform.affine_inverse() * box.get_endpoint(i)
			need = maxf(need, maxf(absf(p.y), absf(p.x) * shape.y / shape.x) * 2.1)
		eye.size = need
		await process_frame
		await RenderingServer.frame_post_draw
		var file: String = job["out"].path_join("%s.png" % view[0])
		if root.get_texture().get_image().save_png(file) != OK:
			return _say("wrong", "No picture could be kept in %s." % file)
		_say("picture", file)

## The level as a model at its real size. Its names tell Godot to give it walls again when it comes back.
func _out() -> void:
	var hollow := _hollow().map(func(p: String) -> Node: return level.get_node(p))
	for n: Node in _all(level):
		if ((n is CSGShape3D and n.is_root_shape()) or n is MeshInstance3D) and n not in hollow and not str(n.name).ends_with("-col"):
			n.name = "%s-col" % n.name
	var made := GLTFDocument.new()
	var state := GLTFState.new()
	if made.append_from_scene(level, state) != OK or made.write_to_filesystem(state, job["out"]) != OK:
		return _stop("The level can't be written to %s." % job["out"])
	_say("glb", job["out"])
	quit()
