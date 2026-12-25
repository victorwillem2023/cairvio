# Runs inside Blender, for put.mjs beside this file: puts one movement in the skeleton of the open file, saves it and exports the model.
import bpy, json, os, sys
from mathutils import Quaternion, Vector

def stop(why):
    print('@wrong ' + why, flush=True)
    os._exit(1)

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
for t in list(data.nla_tracks):
    if t.name == move['name'] or any(s.action and s.action.name == move['name'] for s in t.strips):
        data.nla_tracks.remove(t)
old = bpy.data.actions.get(move['name'])
if old:
    bpy.data.actions.remove(old)
held = data.action
action = bpy.data.actions.new(move['name'])
action.use_fake_user = True
data.action = action
# how fast it goes is counted in the frames of this file
step = move['frames'] / move['fps'] * scene.render.fps / scene.render.fps_base
for name, turns in move['bones'].items():
    bone = rig.pose.bones[name]
    bone.rotation_mode = 'QUATERNION'
    rest = (rig.matrix_world @ rig.data.bones[name].matrix_local).to_3x3().normalized().to_quaternion()
    last = None
    for i, q in enumerate(turns):
        at = i / (len(turns) - 1) * step
        turn = rest.inverted() @ Quaternion(q) @ rest
        if last and last.dot(turn) < 0:
            turn.negate()
        last = bone.rotation_quaternion = turn
        bone.keyframe_insert('rotation_quaternion', frame=at, group=name)
        if name == 'hips':
            bone.location = rest.inverted() @ (Vector(move['hips'][i]) / scale)
            bone.keyframe_insert('location', frame=at, group=name)
for bone in rig.pose.bones:
    bone.matrix_basis.identity()
data.action = held
# only this character goes to the game, whatever else lies in the file
for o in scene.objects:
    o.select_set(False)
skins = [o for o in scene.objects if o.parent == rig or any(m.type == 'ARMATURE' and m.object == rig for m in o.modifiers)]
for o in [rig, *skins]:
    o.hide_set(False)
    o.hide_viewport = False
    o.select_set(True)
bpy.context.view_layer.objects.active = rig
beside = out + '.next.glb'
bpy.ops.export_scene.gltf(filepath=beside, export_format='GLB', use_selection=True, export_animation_mode='ACTIONS', export_force_sampling=True, export_apply=True)
with open(beside, 'rb') as f:
    f.seek(12)
    size = int.from_bytes(f.read(4), 'little')
    f.seek(20)
    names = [a.get('name') for a in json.loads(f.read(size)).get('animations', [])]
if move['name'] not in names:
    os.remove(beside)
    stop('Blender left the movement out of the model.')
bpy.ops.wm.save_mainfile()
os.replace(beside, out)
print('@done ' + json.dumps({'by': 'Blender ' + bpy.app.version_string, 'movements': names}), flush=True)
