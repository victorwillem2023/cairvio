// Pure helpers for baking painted 3D materials into UV textures and naming exported files beside the model.

/** Shown when a model cannot be baked until it has a UV layout. */
export const NO_UV = 'This model has no UV layout yet. Blender can make one.';
/** Standard baked texture size in pixels. */
export const BAKE_SIZE = 2048;

/** A model written beside the original in the project. */
export interface PaintSaved { file: string }
/** Whether every mesh of a model has a usable UV layout. */
export interface UvCheck { hasUv: boolean; meshes: number; missing: number; message?: string }
/** One triangle in UV space. */
export interface UvTri { ax: number; ay: number; bx: number; by: number; cx: number; cy: number }

/** A model's path inside a project, with forward slashes and no way out of the project. */
export function modelPathOf(v: unknown): string {
  const m = typeof v === 'string' ? v.replace(/\\/g, '/') : '';
  if (!m || m.length > 300 || m.startsWith('/') || /(?:^|\/)\.{1,2}(?:\/|$)|\/\/|:/.test(m) || !/\.glb$/i.test(m)) {
    throw Error('That model isn’t in this project.');
  }
  return m;
}

/** A free `<model name> <tag>.glb` path beside `model`, skipping names already in `taken` (case-insensitive for Windows). */
function besideName(model: string, tag: string, taken?: ReadonlySet<string>): string {
  const clean = modelPathOf(model), slash = clean.lastIndexOf('/');
  const dir = slash >= 0 ? clean.slice(0, slash + 1) : '';
  const stem = clean.slice(slash + 1).replace(/\.glb$/i, '');
  const lower = taken ? new Set([...taken].map((x) => x.replace(/\\/g, '/').toLowerCase())) : null;
  for (let n = 1; ; n++) {
    const candidate = `${dir}${stem} ${tag}${n > 1 ? ` ${n}` : ''}.glb`;
    if (!lower || !lower.has(candidate.toLowerCase())) return candidate;
  }
}

/** `<model name> painted.glb` beside the original model, never colliding with `taken`. */
export const paintedName = (model: string, taken?: ReadonlySet<string>) => besideName(model, 'painted', taken);

/** `<model name> uv.glb` beside the original model, so the person's own file never changes. */
export const unwrappedName = (model: string, taken?: ReadonlySet<string>) => besideName(model, 'uv', taken);

/** Checks whether every mesh has a finite, non-collapsed UV array matching its vertex count. */
export function checkUvArrays(meshes: readonly { positions: number; uv?: ArrayLike<number> | null }[]): UvCheck {
  let missing = 0;
  for (const m of meshes) {
    const { uv, positions } = m;
    if (!uv || positions < 3 || uv.length < positions * 2) { missing += 1; continue; }
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity, bad = false;
    for (let i = 0; i < positions * 2; i += 2) {
      const u = uv[i]!, v = uv[i + 1]!;
      if (!Number.isFinite(u) || !Number.isFinite(v)) { bad = true; break; }
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    if (bad || (maxU - minU < 1e-6 && maxV - minV < 1e-6)) missing += 1;
  }
  const hasUv = meshes.length > 0 && missing === 0;
  return { hasUv, meshes: meshes.length, missing, ...(missing > 0 ? { message: NO_UV } : {}) };
}

/** Extracts non-degenerate triangles in UV space from an indexed or non-indexed mesh. */
export function uvTriangles(index: ArrayLike<number> | null, uv: ArrayLike<number>, vertexCount: number): UvTri[] {
  const count = index ? index.length : vertexCount, out: UvTri[] = [];
  for (let i = 0; i + 2 < count; i += 3) {
    const i0 = index ? index[i]! : i, i1 = index ? index[i + 1]! : i + 1, i2 = index ? index[i + 2]! : i + 2;
    const ax = uv[i0 * 2]!, ay = uv[i0 * 2 + 1]!, bx = uv[i1 * 2]!, by = uv[i1 * 2 + 1]!, cx = uv[i2 * 2]!, cy = uv[i2 * 2 + 1]!;
    const area2 = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay));
    if (Number.isFinite(area2) && area2 > 1e-12) out.push({ ax, ay, bx, by, cx, cy });
  }
  return out;
}

/** Clamped pixel bounding box `[minX, maxX, minY, maxY]` of a UV triangle inside a `size x size` image. */
export function uvBounds(t: UvTri, size: number): [number, number, number, number] {
  const clamp = (n: number) => Math.max(0, Math.min(size - 1, n));
  const minX = clamp(Math.floor(Math.min(t.ax, t.bx, t.cx) * size));
  const maxX = clamp(Math.ceil(Math.max(t.ax, t.bx, t.cx) * size) - 1);
  const minY = clamp(Math.floor(Math.min(t.ay, t.by, t.cy) * size));
  const maxY = clamp(Math.ceil(Math.max(t.ay, t.by, t.cy) * size) - 1);
  return [minX, maxX, minY, maxY];
}

/** Barycentric weights `(w0, w1, w2)` of `(u, v)` inside `t`, or `null` when outside or degenerate. */
export function barycentric(u: number, v: number, t: UvTri): [number, number, number] | null {
  const v0x = t.bx - t.ax, v0y = t.by - t.ay, v1x = t.cx - t.ax, v1y = t.cy - t.ay;
  const det = v0x * v1y - v1x * v0y;
  if (Math.abs(det) < 1e-12) return null;
  const dx = u - t.ax, dy = v - t.ay;
  const w1 = (dx * v1y - v1x * dy) / det, w2 = (v0x * dy - dx * v0y) / det, w0 = 1 - w1 - w2;
  const eps = -1e-5;
  return w0 >= eps && w1 >= eps && w2 >= eps ? [w0, w1, w2] : null;
}

/** Rasterizes UV triangles onto a `size x size` grid, calling `plot` for each covered pixel centre. */
export function rasterizeUvTriangles(
  tris: readonly UvTri[],
  size: number,
  plot: (x: number, y: number, tri: number, w0: number, w1: number, w2: number) => void,
): number {
  let hits = 0;
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i]!, [minX, maxX, minY, maxY] = uvBounds(t, size);
    for (let y = minY; y <= maxY; y++) {
      const v = (y + .5) / size;
      for (let x = minX; x <= maxX; x++) {
        const w = barycentric((x + .5) / size, v, t);
        if (w) { plot(x, y, i, w[0], w[1], w[2]); hits += 1; }
      }
    }
  }
  return hits;
}

/** Expands painted UV islands outward into empty neighbours by `radius` pixels so seams never bleed dark. */
export function dilateRgba(pixels: Uint8Array, mask: Uint8Array, size: number, radius: number): void {
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
  let cur = Uint8Array.from(mask);
  for (let step = 0; step < radius; step++) {
    const next = Uint8Array.from(cur), copy = Uint8Array.from(pixels);
    let grew = false;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      if (cur[idx]) continue;
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
        const ni = ny * size + nx;
        if (!cur[ni]) continue;
        r += copy[ni * 4]!; g += copy[ni * 4 + 1]!; b += copy[ni * 4 + 2]!; a += copy[ni * 4 + 3]!; n += 1;
      }
      if (!n) continue;
      pixels[idx * 4] = Math.round(r / n); pixels[idx * 4 + 1] = Math.round(g / n);
      pixels[idx * 4 + 2] = Math.round(b / n); pixels[idx * 4 + 3] = Math.round(a / n);
      next[idx] = 1; grew = true;
    }
    cur = next;
    if (!grew) break;
  }
}

/** Orthonormal glTF 2.0 / OpenGL tangent `(tx, ty, tz, w)` for a triangle: `T` along `+dU`, `cross(N, T) * w` along `-dV` (OpenGL `+Y` up). */
export function tangentOf(
  p0: readonly [number, number, number], p1: readonly [number, number, number], p2: readonly [number, number, number],
  uv0: readonly [number, number], uv1: readonly [number, number], uv2: readonly [number, number],
  n: readonly [number, number, number],
): [number, number, number, number] {
  const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
  const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
  const du1 = uv1[0] - uv0[0], dv1 = uv1[1] - uv0[1], du2 = uv2[0] - uv0[0], dv2 = uv2[1] - uv0[1];
  const det = du1 * dv2 - du2 * dv1;
  if (Math.abs(det) < 1e-12) return fallbackTangent(n);
  const r = 1 / det;
  const tx = (e1x * dv2 - e2x * dv1) * r, ty = (e1y * dv2 - e2y * dv1) * r, tz = (e1z * dv2 - e2z * dv1) * r;
  const bx = (e2x * du1 - e1x * du2) * r, by = (e2y * du1 - e1y * du2) * r, bz = (e2z * du1 - e1z * du2) * r;
  const dot = n[0] * tx + n[1] * ty + n[2] * tz;
  const ox = tx - n[0] * dot, oy = ty - n[1] * dot, oz = tz - n[2] * dot;
  const len = Math.hypot(ox, oy, oz);
  if (len < 1e-8) return fallbackTangent(n);
  const cx = n[1] * oz - n[2] * oy, cy = n[2] * ox - n[0] * oz, cz = n[0] * oy - n[1] * ox;
  // In glTF UV space (v=0 top, v=1 bottom), OpenGL +Y points along -dV, so cross(N, T) * w aligns with -B.
  const w = cx * bx + cy * by + cz * bz < 0 ? 1 : -1;
  return [ox / len, oy / len, oz / len, w];
}

/** Axis-aligned bounding box of a mesh's UVs. */
export interface UvRect { minU: number; maxU: number; minV: number; maxV: number }

/** Computes the UV bounding box of a UV array. */
export function uvRectOf(uv: ArrayLike<number>): UvRect {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i + 1 < uv.length; i += 2) {
    const u = uv[i]!, v = uv[i + 1]!;
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }
  return Number.isFinite(minU) ? { minU, maxU, minV, maxV } : { minU: 0, maxU: 0, minV: 0, maxV: 0 };
}

/** True when two UV bounding boxes strictly overlap (meaning baking them into one shared texture would overwrite pixels). */
export const uvRectsOverlap = (a: UvRect, b: UvRect) => a.minU < b.maxU - 1e-4 && a.maxU > b.minU + 1e-4 && a.minV < b.maxV - 1e-4 && a.maxV > b.minV + 1e-4;

/** Splits meshes sharing one material into non-overlapping UV bake groups so separate meshes never overwrite each other's baked textures. */
export function packBakeGroups<T>(items: readonly { rect: UvRect; item: T }[]): T[][] {
  const groups: { rects: UvRect[]; items: T[] }[] = [];
  for (const entry of items) {
    const fit = groups.find((g) => g.rects.every((r) => !uvRectsOverlap(r, entry.rect)));
    if (fit) { fit.rects.push(entry.rect); fit.items.push(entry.item); }
    else groups.push({ rects: [entry.rect], items: [entry.item] });
  }
  return groups.map((g) => g.items);
}

function fallbackTangent(n: readonly [number, number, number]): [number, number, number, number] {
  const ax = Math.abs(n[0]) < .9 ? 1 : 0, ay = ax ? 0 : 1;
  const ox = n[1] * 0 - n[2] * ay, oy = n[2] * ax - n[0] * 0, oz = n[0] * ay - n[1] * ax;
  const len = Math.hypot(ox, oy, oz) || 1;
  return [ox / len, oy / len, oz / len, 1];
}
