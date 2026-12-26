"""Raise an SVG drawing into a flat 3D model with thickness, depth and part materials.

Run headless via Blender:
  blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
          --python raise.py -- <input.svg> <output.glb>
"""

import math
import os
import re
import sys
import xml.etree.ElementTree as ET
import bpy
from mathutils import Vector

DEFAULT_HEX = "#e5ae52"
TARGET_SIZE = 1.0
DEPTH_HALF = 0.06
PART_STEP = 0.0005
PATH_TOKEN = re.compile(r"[MmLlHhVvZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")


def srgb_to_linear(channel: float) -> float:
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def hex_to_rgba(value: str) -> tuple[float, float, float, float]:
    h = value.strip().lstrip("#")
    if len(h) != 6:
        h = DEFAULT_HEX.lstrip("#")
    try:
        r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    except ValueError:
        r, g, b = (0.9, 0.68, 0.32)
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def parse_polyline_d(d: str) -> list[tuple[list[tuple[float, float]], bool]] | None:
    """Parse M/L/H/V/Z SVG path data faithfully without dropping revisited vertices."""
    if re.search(r"[CcSsQqTtAa]", d):
        return None
    tokens = PATH_TOKEN.findall(d)
    subpaths: list[tuple[list[tuple[float, float]], bool]] = []
    pts: list[tuple[float, float]] = []
    cmd = ""
    i = 0
    x = y = sx = sy = 0.0
    while i < len(tokens):
        tok = tokens[i]
        if tok.isalpha():
            cmd = tok
            i += 1
            if cmd in ("Z", "z"):
                if pts:
                    subpaths.append((pts, True))
                    pts = []
                x, y = sx, sy
            continue
        if not cmd:
            return None
        if cmd in ("M", "m", "L", "l"):
            if i + 1 >= len(tokens):
                break
            nx, ny = float(tokens[i]), float(tokens[i + 1])
            i += 2
            if cmd in ("m", "l"):
                nx, ny = x + nx, y + ny
            if cmd in ("M", "m"):
                if pts:
                    subpaths.append((pts, False))
                pts = [(nx, ny)]
                sx, sy = nx, ny
                cmd = "L" if cmd == "M" else "l"
            else:
                pts.append((nx, ny))
            x, y = nx, ny
        elif cmd in ("H", "h"):
            nx = float(tokens[i])
            i += 1
            x = x + nx if cmd == "h" else nx
            pts.append((x, y))
        elif cmd in ("V", "v"):
            ny = float(tokens[i])
            i += 1
            y = y + ny if cmd == "v" else ny
            pts.append((x, y))
        else:
            return None
    if pts:
        subpaths.append((pts, False))
    return subpaths


def parse_svg(svg_path: str) -> tuple[list[tuple[str, str]], float]:
    """Read path (d, stroke colour) pairs in document order and relative line thickness."""
    tree = ET.parse(svg_path)
    root = tree.getroot()
    paths: list[tuple[str, str]] = []
    for elem in root.iter():
        if elem.tag.split("}")[-1] == "path":
            d = elem.attrib.get("d") or ""
            colour = elem.attrib.get("stroke") or elem.attrib.get("fill") or DEFAULT_HEX
            if d.strip():
                paths.append((d, colour))
    view_box = (root.attrib.get("viewBox") or "").split()
    span = 100.0
    if len(view_box) == 4:
        try:
            span = max(float(view_box[2]), float(view_box[3]), 1.0)
        except ValueError:
            span = 100.0
    try:
        pen = float(root.attrib.get("stroke-width") or 2.0)
    except ValueError:
        pen = 2.0
    return paths, max(0.014, min(0.028, (pen / span) * 0.9))


def material_for(hex_colour: str, cache: dict[str, bpy.types.Material]) -> bpy.types.Material:
    key = hex_colour.lower()
    if key in cache:
        return cache[key]
    mat = bpy.data.materials.new(name=f"part_{key.lstrip('#')}")
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(key)
        bsdf.inputs["Roughness"].default_value = 0.45
    cache[key] = mat
    return mat


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def build_polylines(paths: list[tuple[str, str]]) -> list[tuple[bpy.types.Object, str]] | None:
    parsed: list[tuple[list[tuple[list[tuple[float, float]], bool]], str]] = []
    for d, colour in paths:
        subpaths = parse_polyline_d(d)
        if subpaths is None:
            return None
        if subpaths:
            parsed.append((subpaths, colour))
    if not parsed:
        return []
    out: list[tuple[bpy.types.Object, str]] = []
    for idx, (subpaths, colour) in enumerate(parsed):
        curve = bpy.data.curves.new(name=f"part_{idx + 1}", type="CURVE")
        curve.dimensions = "2D"
        for pts, closed in subpaths:
            # Remove adjacent duplicates so zero-length segments don't collapse normals
            clean: list[tuple[float, float]] = []
            for p in pts:
                if not clean or abs(p[0] - clean[-1][0]) > 1e-6 or abs(p[1] - clean[-1][1]) > 1e-6:
                    clean.append(p)
            if len(clean) < 2:
                continue
            spline = curve.splines.new("POLY")
            spline.points.add(len(clean) - 1)
            for j, (px, py) in enumerate(clean):
                # SVG Y points down; flip to Blender +Y so top of drawing is up
                spline.points[j].co = (px, -py, 0.0, 1.0)
            spline.use_cyclic_u = closed
        if not curve.splines:
            bpy.data.curves.remove(curve)
            continue
        obj = bpy.data.objects.new(name=f"part_{idx + 1}", object_data=curve)
        bpy.context.collection.objects.link(obj)
        out.append((obj, colour))
    return out


def import_fallback(svg_path: str, paths: list[tuple[str, str]]) -> list[tuple[bpy.types.Object, str]]:
    before = set(bpy.data.objects)
    bpy.ops.import_curve.svg(filepath=svg_path)
    curves = [o for o in bpy.context.scene.objects if o not in before and o.type == "CURVE"]
    strokes = [c for _, c in paths]
    out: list[tuple[bpy.types.Object, str]] = []
    for idx, obj in enumerate(curves):
        colour = strokes[idx] if idx < len(strokes) else (strokes[-1] if strokes else DEFAULT_HEX)
        obj.name = f"part_{idx + 1}"
        out.append((obj, colour))
    return out


def normalize_and_extrude(items: list[tuple[bpy.types.Object, str]], bevel: float) -> list[tuple[bpy.types.Object, float, float, float, bpy.types.Material]]:
    world_xs: list[float] = []
    world_ys: list[float] = []
    for obj, _ in items:
        mat = obj.matrix_world.copy()
        for spline in obj.data.splines:
            pts = spline.bezier_points if spline.type == "BEZIER" else spline.points
            for p in pts:
                w = mat @ Vector((p.co[0], p.co[1], p.co[2]))
                world_xs.append(w.x)
                world_ys.append(w.y)
    if not world_xs:
        raise RuntimeError("No curve points found after importing SVG.")
    min_x, max_x = min(world_xs), max(world_xs)
    min_y, max_y = min(world_ys), max(world_ys)
    scale = TARGET_SIZE / max(max_x - min_x, max_y - min_y, 1e-6)
    cx = (min_x + max_x) * 0.5

    materials: dict[str, bpy.types.Material] = {}
    caps: list[tuple[bpy.types.Object, float, float, float, bpy.types.Material]] = []
    for index, (obj, colour) in enumerate(items):
        mat_world = obj.matrix_world.copy()
        obj.matrix_world.identity()
        material = material_for(colour, materials)
        extrude = DEPTH_HALF + index * PART_STEP
        for spline in obj.data.splines:
            if spline.type == "BEZIER":
                for p in spline.bezier_points:
                    for attr in ("co", "handle_left", "handle_right"):
                        w = mat_world @ getattr(p, attr)
                        setattr(p, attr, Vector(((w.x - cx) * scale, (w.y - min_y) * scale, 0.0)))
                ends = [spline.bezier_points[0].co, spline.bezier_points[-1].co] if not spline.use_cyclic_u and len(spline.bezier_points) >= 2 else []
            else:
                for p in spline.points:
                    w = mat_world @ Vector((p.co[0], p.co[1], p.co[2]))
                    p.co = ((w.x - cx) * scale, (w.y - min_y) * scale, 0.0, 1.0)
                ends = [spline.points[0].co, spline.points[-1].co] if not spline.use_cyclic_u and len(spline.points) >= 2 else []
            for end in ends:
                caps.append((obj, end[0], end[1], extrude, material))
        data = obj.data
        data.dimensions = "2D"
        data.fill_mode = "NONE"
        data.extrude = extrude
        data.bevel_depth = bevel
        data.bevel_resolution = 3
        data.use_fill_caps = True
        data.resolution_u = 8
        data.materials.clear()
        data.materials.append(material)
        obj.rotation_euler = (math.pi / 2.0, 0.0, 0.0)
    return caps


def add_round_caps(caps: list[tuple[bpy.types.Object, float, float, float, bpy.types.Material]], bevel: float) -> None:
    """Place bevelled round end caps matching SVG stroke-linecap='round' and join into each part."""
    by_owner: dict[bpy.types.Object, list[bpy.types.Object]] = {}
    for idx, (owner, x, y, extrude, material) in enumerate(caps):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16,
            radius=bevel,
            depth=(extrude + bevel) * 2.0,
            location=(x, 0.0, y),
            rotation=(math.pi / 2.0, 0.0, 0.0),
        )
        cap = bpy.context.active_object
        cap.name = f"cap_{idx + 1}"
        cap.data.name = cap.name
        mod = cap.modifiers.new(name="Round", type="BEVEL")
        mod.width = bevel * 0.96
        mod.segments = 3
        mod.affect = "EDGES"
        mod.limit_method = "ANGLE"
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.ops.object.shade_smooth()
        cap.data.materials.append(material)
        by_owner.setdefault(owner, []).append(cap)
    for owner, parts in by_owner.items():
        bpy.ops.object.select_all(action="DESELECT")
        owner.select_set(True)
        for p in parts:
            p.select_set(True)
        bpy.context.view_layer.objects.active = owner
        bpy.ops.object.join()


def raise_svg(svg_path: str, out_path: str) -> None:
    if not os.path.isfile(svg_path):
        raise RuntimeError(f"SVG file not found: {svg_path}")
    paths, bevel = parse_svg(svg_path)
    if not paths:
        raise RuntimeError("The SVG had no lines to raise into 3D.")
    clear_scene()

    items = build_polylines(paths)
    if items is None:
        items = import_fallback(svg_path, paths)
    if not items:
        raise RuntimeError("The SVG had no lines to raise into 3D.")

    caps = normalize_and_extrude(items, bevel)

    bpy.ops.object.select_all(action="DESELECT")
    for obj, _ in items:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = items[0][0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    add_round_caps(caps, bevel)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    min_z = min((o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices)
    if abs(min_z) > 1e-6:
        for o in meshes:
            o.location.z -= min_z
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_apply=True)


def main() -> None:
    argv = sys.argv
    if "--" not in argv or len(argv) - argv.index("--") < 3:
        raise RuntimeError("Usage: raise.py -- <input.svg> <output.glb>")
    idx = argv.index("--")
    raise_svg(argv[idx + 1], argv[idx + 2])


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"raise.py error: {exc}", file=sys.stderr)
        sys.exit(1)
