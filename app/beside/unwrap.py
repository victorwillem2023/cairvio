# Runs in Blender without a window: imports a .glb, builds a non-overlapping UV layout with Smart UV Project, and exports a new .glb.
import math
import sys
import bpy


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if len(args) < 2:
        raise SystemExit('Usage: blender -b --python unwrap.py -- <input.glb> <output.glb>')
    src, dst = args[0], args[1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    meshes = [
        o for o in bpy.context.scene.objects
        if o.type == 'MESH' and len(o.data.polygons) > 0 and not o.hide_viewport and not o.hide_get()
    ]
    if not meshes:
        raise SystemExit('No visible mesh found in the model.')

    # Group meshes sharing a material so Smart UV Project packs them into one non-overlapping UV atlas.
    groups = {}
    for obj in meshes:
        if not obj.data.uv_layers:
            obj.data.uv_layers.new(name='UVMap')
        mat = obj.material_slots[0].material.name if obj.material_slots and obj.material_slots[0].material else f'__none_{obj.name}'
        groups.setdefault(mat, []).append(obj)

    for group in groups.values():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in group:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.02)
        bpy.ops.object.mode_set(mode='OBJECT')

    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format='GLB',
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
    )


if __name__ == '__main__':
    main()
