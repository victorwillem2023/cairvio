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
import bmesh
import bpy
from mathutils import Vector
from mathutils.geometry import interpolate_bezier

DEFAULT_HEX = "#e5ae52"
TARGET_SIZE = 1.0
DEPTH_HALF = 0.06
PART_STEP = 0.0005
SEMI_STEPS = 6
CAP_AROUND = 16
CAP_HEMI = 3
CURVE_SAMPLES = 8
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


def clean_polyline(pts: list[tuple[float, float]], closed: bool) -> list[tuple[float, float]]:
    clean: list[tuple[float, float]] = []
    for p in pts:
        if not clean or abs(p[0] - clean[-1][0]) > 1e-6 or abs(p[1] - clean[-1][1]) > 1e-6:
            clean.append(p)
    if closed and len(clean) >= 2 and (abs(clean[0][0] - clean[-1][0]) > 1e-6 or abs(clean[0][1] - clean[-1][1]) > 1e-6):
        clean.append(clean[0])
    return clean


def polylines_from_paths(paths: list[tuple[str, str]]) -> list[tuple[list[list[tuple[float, float]]], str]] | None:
    out: list[tuple[list[list[tuple[float, float]]], str]] = []
    for d, colour in paths:
        subpaths = parse_polyline_d(d)
        if subpaths is None:
            return None
        lines: list[list[tuple[float, float]]] = []
        for pts, closed in subpaths:
            # Flip SVG Y down to Y up so the top of the drawing stands at +Z.
            flipped = clean_polyline([(px, -py) for px, py in pts], closed)
            if flipped:
                lines.append(flipped)
        if lines:
            out.append((lines, colour))
    return out


def polylines_from_import(svg_path: str, paths: list[tuple[str, str]]) -> list[tuple[list[list[tuple[float, float]]], str]]:
    """Fallback for SVGs with Bezier/arc commands: sample Blender's imported curves into polylines."""
    before = set(bpy.data.objects)
    bpy.ops.import_curve.svg(filepath=svg_path)
    curves = [o for o in bpy.context.scene.objects if o not in before and o.type == "CURVE"]
    strokes = [c for _, c in paths]
    out: list[tuple[list[list[tuple[float, float]]], str]] = []
    for idx, obj in enumerate(curves):
        mat = obj.matrix_world.copy()
        colour = strokes[idx] if idx < len(strokes) else (strokes[-1] if strokes else DEFAULT_HEX)
        lines: list[list[tuple[float, float]]] = []
        for spline in obj.data.splines:
            pts: list[tuple[float, float]] = []
            if spline.type == "BEZIER" and len(spline.bezier_points) >= 2:
                bp = spline.bezier_points
                count = len(bp) if spline.use_cyclic_u else len(bp) - 1
                for i in range(count):
                    a, b = bp[i], bp[(i + 1) % len(bp)]
                    sampled = interpolate_bezier(mat @ a.co, mat @ a.handle_right, mat @ b.handle_left, mat @ b.co, CURVE_SAMPLES)
                    for v in sampled[:-1]:
                        pts.append((v.x, v.y))
                last = mat @ bp[0 if spline.use_cyclic_u else -1].co
                pts.append((last.x, last.y))
            else:
                for p in spline.points:
                    w = mat @ Vector((p.co[0], p.co[1], p.co[2]))
                    pts.append((w.x, w.y))
                if spline.use_cyclic_u and pts:
                    pts.append(pts[0])
            cleaned = clean_polyline(pts, False)
            if cleaned:
                lines.append(cleaned)
        if lines:
            out.append((lines, colour))
        bpy.data.objects.remove(obj, do_unlink=True)
    return out


def stadium_profile(bevel: float, extrude: float) -> list[tuple[float, float]]:
    """Counter-clockwise (u, y) cross-section matching a bevelled extruded 2D stroke."""
    pts: list[tuple[float, float]] = []
    for k in range(SEMI_STEPS + 1):
        a = math.pi * k / SEMI_STEPS
        pts.append((bevel * math.cos(a), extrude + bevel * math.sin(a)))
    for k in range(SEMI_STEPS + 1):
        a = math.pi + math.pi * k / SEMI_STEPS
        pts.append((bevel * math.cos(a), -extrude + bevel * math.sin(a)))
    return pts


def add_segment_tube(bm: bmesh.types.BMesh, p0: tuple[float, float], p1: tuple[float, float], profile: list[tuple[float, float]]) -> None:
    """Build one straight bevelled stadium tube between p0 and p1 with outward normals."""
    dx, dz = p1[0] - p0[0], p1[1] - p0[1]
    length = math.hypot(dx, dz)
    if length <= 1e-6:
        return
    # Right vector U such that U x Y = T (so outward quad winding is [r0[i], r0[j], r1[j], r1[i]]).
    ux, uz = dz / length, -dx / length
    r0 = [bm.verts.new((p0[0] + u * ux, y, p0[1] + u * uz)) for u, y in profile]
    r1 = [bm.verts.new((p1[0] + u * ux, y, p1[1] + u * uz)) for u, y in profile]
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        face = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        face.smooth = True


def add_round_joint(bm: bmesh.types.BMesh, x: float, z: float, bevel: float, extrude: float) -> None:
    """Build a rounded capsule joint/cap along Y so every corner and endpoint stays bounded."""
    p_front = bm.verts.new((x, extrude + bevel, z))
    p_back = bm.verts.new((x, -(extrude + bevel), z))
    ring_specs: list[tuple[float, float]] = []
    for k in range(1, CAP_HEMI + 1):
        lat = (math.pi * 0.5) * (1.0 - k / CAP_HEMI)
        ring_specs.append((bevel * math.cos(lat), extrude + bevel * math.sin(lat)))
    for k in range(CAP_HEMI):
        lat = -(math.pi * 0.5) * (k / CAP_HEMI)
        ring_specs.append((bevel * math.cos(lat), -extrude + bevel * math.sin(lat)))

    rings: list[list[bmesh.types.BMVert]] = []
    for rad, y in ring_specs:
        ring = []
        for m in range(CAP_AROUND):
            a = 2.0 * math.pi * m / CAP_AROUND
            ring.append(bm.verts.new((x + rad * math.cos(a), y, z + rad * math.sin(a))))
        rings.append(ring)

    for m in range(CAP_AROUND):
        m2 = (m + 1) % CAP_AROUND
        bm.faces.new((p_front, rings[0][m2], rings[0][m])).smooth = True
        for r in range(len(rings) - 1):
            bm.faces.new((rings[r][m], rings[r][m2], rings[r + 1][m2], rings[r + 1][m])).smooth = True
        bm.faces.new((rings[-1][m], rings[-1][m2], p_back)).smooth = True


def build_part_meshes(items: list[tuple[list[list[tuple[float, float]]], str]], bevel: float) -> list[bpy.types.Object]:
    xs = [p[0] for lines, _ in items for line in lines for p in line]
    ys = [p[1] for lines, _ in items for line in lines for p in line]
    if not xs:
        raise RuntimeError("No curve points found after importing SVG.")
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    scale = TARGET_SIZE / max(max_x - min_x, max_y - min_y, 1e-6)
    cx = (min_x + max_x) * 0.5

    # Group by colour in first-appearance order so same-colour parts share one depth layer cleanly.
    by_colour: list[tuple[str, list[list[tuple[float, float]]]]] = []
    colour_pos: dict[str, int] = {}
    for lines, colour in items:
        key = colour.lower()
        norm_lines = [[((px - cx) * scale, (py - min_y) * scale) for px, py in line] for line in lines]
        if key not in colour_pos:
            colour_pos[key] = len(by_colour)
            by_colour.append((colour, norm_lines))
        else:
            by_colour[colour_pos[key]][1].extend(norm_lines)

    materials: dict[str, bpy.types.Material] = {}
    meshes: list[bpy.types.Object] = []
    for index, (colour, lines) in enumerate(by_colour):
        extrude = DEPTH_HALF + index * PART_STEP
        profile = stadium_profile(bevel, extrude)
        bm = bmesh.new()
        seen_segs: set[tuple[tuple[float, float], tuple[float, float]]] = set()
        seen_pts: set[tuple[float, float]] = set()

        def q(p: tuple[float, float]) -> tuple[float, float]:
            return (round(p[0], 4), round(p[1], 4))

        for line in lines:
            for p in line:
                qp = q(p)
                if qp not in seen_pts:
                    seen_pts.add(qp)
                    add_round_joint(bm, p[0], p[1], bevel, extrude)
            for a, b in zip(line, line[1:]):
                qa, qb = q(a), q(b)
                if qa == qb:
                    continue
                seg_key = (qa, qb) if qa < qb else (qb, qa)
                if seg_key not in seen_segs:
                    seen_segs.add(seg_key)
                    add_segment_tube(bm, a, b, profile)

        mesh = bpy.data.meshes.new(name=f"part_{index + 1}")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(material_for(colour, materials))
        obj = bpy.data.objects.new(name=f"part_{index + 1}", object_data=mesh)
        bpy.context.collection.objects.link(obj)
        meshes.append(obj)
    return meshes


def raise_svg(svg_path: str, out_path: str) -> None:
    if not os.path.isfile(svg_path):
        raise RuntimeError(f"SVG file not found: {svg_path}")
    paths, bevel = parse_svg(svg_path)
    if not paths:
        raise RuntimeError("The SVG had no lines to raise into 3D.")
    clear_scene()

    items = polylines_from_paths(paths)
    if items is None:
        items = polylines_from_import(svg_path, paths)
    if not items:
        raise RuntimeError("The SVG had no lines to raise into 3D.")

    meshes = build_part_meshes(items, bevel)
    min_z = min((o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices)
    if abs(min_z) > 1e-6:
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.location.z -= min_z
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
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
