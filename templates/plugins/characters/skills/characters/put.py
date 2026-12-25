# Runs inside Blender, for put.mjs beside this file: puts one movement in the skeleton of the open file, saves it and exports the model.
import bpy, hashlib, json, os, struct, sys
from mathutils import Quaternion, Vector

def stop(why):
    print('@wrong ' + why, flush=True)
    os._exit(1)

def inside(glb):
    """The parts, the movements and the parts with shapes (such as blinking) in a model of the game."""
    with open(glb, 'rb') as f:
        head = f.read(20)
        g = json.loads(f.read(struct.unpack('<I', head[12:16])[0])) if head[:4] == b'glTF' else {}
    nodes, bones = g.get('nodes', []), {j for s in g.get('skins', []) for j in s['joints']}
    meshes = {n.get('name', ''): g['meshes'][n['mesh']] for n in nodes if 'mesh' in n}
    return {
        'nodes': {n.get('name', '') for i, n in enumerate(nodes) if i not in bones}, 'parts': set(meshes),
        'movements': [a.get('name', '') for a in g.get('animations', [])], 'shapes': {k for k, m in meshes.items() if any(p.get('targets') for p in m['primitives'])},
    }

def curves(action):
    if hasattr(action, 'fcurves'):
        return list(action.fcurves)
    return [c for l in action.layers for s in l.strips for bag in s.channelbags for c in bag.fcurves]

def print_of(action):
    """The same keys give the same print, so what somebody changed in it later shows."""
    h = hashlib.sha256()
    for c in sorted(curves(action), key=lambda c: (c.data_path, c.array_index)):
        h.update(f'{c.data_path} {c.array_index} {[(round(k.co.x, 3), round(k.co.y, 4)) for k in c.keyframe_points]}'.encode())
    return h.hexdigest()

path, out = sys.argv[sys.argv.index('--') + 1:][:2]
with open(path, encoding='utf-8') as f:
    move = json.load(f)
rigs = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and all(n in o.data.bones for n in move['bones'])]
if len(rigs) != 1:
    stop('There is no skeleton in this file with the bones of the model in the game.' if not rigs else 'There are two skeletons in this file, so it is not clear which one should move.')
rig = rigs[0]
if rig.library or rig.data.library:
    stop('The skeleton comes from another file, so it can’t be changed here.')
scene = bpy.context.scene
scale = sum(rig.matrix_world.to_scale()) / 3
rig.animation_data_create()
data = rig.animation_data
held, slot = data.action, getattr(data, 'action_slot', None)
stood = {b.name: (b.location.copy(), b.rotation_quaternion.copy(), tuple(b.rotation_axis_angle), b.rotation_euler.copy(), b.scale.copy()) for b in rig.pose.bones}

# only a walk that Cairvio put in, and that nobody changed after, makes way. Another one stays under another name
old, kept = bpy.data.actions.get(move['name']), None
if old and old.get('cairvio') == print_of(old):
    if held == old:
        held = slot = None
    for t in list(data.nla_tracks):
        for s in [s for s in t.strips if s.action == old]:
            t.strips.remove(s)
        if not t.strips:
            data.nla_tracks.remove(t)
    bpy.data.actions.remove(old)
elif old:
    n = 1
    while bpy.data.actions.get(kept := move['name'] + '_before' + (f'_{n}' if n > 1 else '')):
        n += 1
    old.name = kept
    old.use_fake_user = True
action = bpy.data.actions.new(move['name'])
action.use_fake_user = True
data.action = action
# how fast it goes is counted in the frames of this file
step = move['frames'] / move['fps'] * scene.render.fps / scene.render.fps_base
for name, turns in move['bones'].items():
    bone = rig.pose.bones[name]
    rest = (rig.matrix_world @ rig.data.bones[name].matrix_local).to_3x3().normalized().to_quaternion()
    # a bone keeps its own way of turning, because its other movements are kept in that
    way, last, bent, axis = bone.rotation_mode, None, None, None
    for i, q in enumerate(turns):
        at = i / (len(turns) - 1) * step
        turn = rest.inverted() @ Quaternion(q) @ rest
        if last and last.dot(turn) < 0:
            turn.negate()
        last = turn
        if way == 'QUATERNION':
            bone.rotation_quaternion = turn
            bone.keyframe_insert('rotation_quaternion', frame=at, group=name)
        elif way == 'AXIS_ANGLE':
            to, angle = turn.to_axis_angle()
            if axis and axis.dot(to) < 0:
                to, angle = -to, -angle
            axis = to
            bone.rotation_axis_angle = (angle, *to)
            bone.keyframe_insert('rotation_axis_angle', frame=at, group=name)
        else:
            bent = bone.rotation_euler = turn.to_euler(way, bent) if bent else turn.to_euler(way)
            bone.keyframe_insert('rotation_euler', frame=at, group=name)
        if name == 'hips':
            bone.location = rest.inverted() @ (Vector(move['hips'][i]) / scale)
            bone.keyframe_insert('location', frame=at, group=name)
action['cairvio'] = print_of(action)
for bone in rig.pose.bones:
    bone.matrix_basis.identity()
data.action = held
if held and slot:
    data.action_slot = slot

# only this character goes to the game, whatever else lies in the file: what hangs on it, and what the game has of it already
was, view = inside(out), bpy.context.view_layer
here = [o for o in scene.objects if o.name in view.objects]
skins = [o for o in here if any(m.type == 'ARMATURE' and m.object == rig for m in o.modifiers)]
own = {rig, *skins, *(c for o in [rig, *skins] for c in o.children_recursive)}
chosen = [o for o in here if o == rig or o.name in was['nodes'] or (o in own and o.visible_get())]
looks = [(o, o.hide_get(), o.hide_viewport, o.select_get()) for o in here]
active = view.objects.active
for o in here:
    o.select_set(False)
for o in chosen:
    o.hide_viewport = False
    o.hide_set(False)
    o.select_set(True)
view.objects.active = rig
# Blender can't work out the modifiers of a mesh and keep its shapes, such as blinking. So with shapes, those of the other meshes are worked out here
shaped = [o for o in chosen if o.type == 'MESH' and o.data.shape_keys and (o.name in was['shapes'] or o.name not in was['parts'])]
swapped, worked = [], []
if shaped:
    for o in chosen:
        if o.type != 'MESH' or o in shaped or all(m.type == 'ARMATURE' for m in o.modifiers):
            continue
        on = [(m, m.show_viewport) for m in o.modifiers if m.type == 'ARMATURE']
        for m, _ in on:
            m.show_viewport = False
        view.update()
        worked.append((o, bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())))
        for m, shown in on:
            m.show_viewport = shown
    for o, mesh in worked:
        swapped.append((o, o.data))
        o.data = mesh
beside = out + '.next.glb'
bpy.ops.export_scene.gltf(filepath=beside, export_format='GLB', use_selection=True, export_animation_mode='ACTIONS', export_force_sampling=True, export_apply=not shaped, export_morph=True)
now = inside(beside)
lost = sorted(was['parts'] - now['parts']) + sorted(set(was['movements']) - set(now['movements'])) + [f'the shapes of {n}' for n in sorted(was['shapes'] - now['shapes'])]
if move['name'] not in now['movements'] or lost:
    os.remove(beside)
    stop(f'Blender would leave this out of the model: {", ".join(lost)}. So nothing was changed. Ask your agent to make {os.path.basename(bpy.data.filepath)} and the model in the game the same again.' if lost else 'Blender left the movement out of the model.')

# the file itself is saved as it stood, with only the movement in it
for o, mesh in swapped:
    made, o.data = o.data, mesh
    bpy.data.meshes.remove(made)
for o, hidden, off, picked in looks:
    o.select_set(picked)
    o.hide_set(hidden)
    o.hide_viewport = off
view.objects.active = active
for name, (loc, quat, turn, bend, size) in stood.items():
    b = rig.pose.bones[name]
    b.location, b.rotation_quaternion, b.rotation_axis_angle, b.rotation_euler, b.scale = loc, quat, turn, bend, size
bpy.ops.wm.save_mainfile()
os.replace(beside, out)
print('@done ' + json.dumps({'by': 'Blender ' + bpy.app.version_string, 'movements': now['movements'], **({'kept': kept} if kept else {})}), flush=True)
