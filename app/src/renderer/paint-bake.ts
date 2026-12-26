import { BufferAttribute, CanvasTexture, Color, DataTexture, DoubleSide, Mesh, MeshStandardMaterial, NoColorSpace, OrthographicCamera, RGBAFormat, Scene, ShaderMaterial, SRGBColorSpace, UnsignedByteType, WebGLRenderTarget, type BufferGeometry, type MeshPhysicalMaterial, type Object3D, type Texture, type WebGLRenderer } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { PaintMaterial } from '../shared/paint';
import { PLACES, RUN } from '../shared/paint-mask';
import { BAKE_SIZE, checkUvArrays, dilateRgba, NO_UV, tangentOf, type UvCheck } from '../shared/painted';
import { paintLayers, type PaintUniforms } from './paint-shader';

// Bakes painted materials into UV-space PBR textures (base colour, roughness, metallic, normal) with the exact same GLSL `lay`
// functions, and packs them into a standard glTF 2.0 `.glb` for Blender and Godot.

const WHITE_TEX = (() => { const t = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType); t.needsUpdate = true; return t; })();
const FLAT_NORM = (() => { const t = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType); t.needsUpdate = true; return t; })();

/** Checks whether every mesh in `root` has a usable UV layout for baking. */
export function checkModelUvs(root: Object3D): UvCheck {
  const list: { positions: number; uv?: ArrayLike<number> | null }[] = [];
  root.traverse((o) => {
    const m = o as Mesh & { isSkinnedMesh?: boolean };
    if (!m.isMesh || m.isSkinnedMesh) return;
    const pos = m.geometry.attributes.position, uv = m.geometry.attributes.uv;
    list.push({ positions: pos ? pos.count : 0, uv: uv ? uv.array : null });
  });
  return checkUvArrays(list);
}

/** Ensures `geo` has a 4-component glTF tangent attribute matching its normals and UVs (works for indexed and non-indexed meshes). */
export function ensureTangents(geo: BufferGeometry): void {
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  if (!pos || !uv) return;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const existing = geo.attributes.tangent;
  if (existing && existing.itemSize === 4 && existing.count === pos.count) return;
  const nor = geo.attributes.normal!, idx = geo.index, n = pos.count;
  const tx = new Float32Array(n), ty = new Float32Array(n), tz = new Float32Array(n), tw = new Float32Array(n);
  const count = idx ? idx.count : n;
  const p = (i: number): [number, number, number] => [pos.getX(i), pos.getY(i), pos.getZ(i)];
  const u = (i: number): [number, number] => [uv.getX(i), uv.getY(i)];
  for (let i = 0; i + 2 < count; i += 3) {
    const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
    for (const v of [a, b, c]) {
      const t = tangentOf(p(a), p(b), p(c), u(a), u(b), u(c), [nor.getX(v), nor.getY(v), nor.getZ(v)]);
      tx[v]! += t[0]; ty[v]! += t[1]; tz[v]! += t[2]; tw[v]! += t[3];
    }
  }
  const out = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const len = Math.hypot(tx[v]!, ty[v]!, tz[v]!);
    if (len > 1e-8) { out[v * 4] = tx[v]! / len; out[v * 4 + 1] = ty[v]! / len; out[v * 4 + 2] = tz[v]! / len; out[v * 4 + 3] = tw[v]! < 0 ? -1 : 1; }
    else { out[v * 4] = 1; out[v * 4 + 3] = 1; }
  }
  geo.setAttribute('tangent', new BufferAttribute(out, 4));
}

const BAKE_VERT = `
attribute vec4 aPaintA, aPaintB;
attribute vec4 tangent;
varying vec4 vPaintA, vPaintB;
varying vec3 vO, vON, vT;
varying float vTW;
varying vec2 vUv;
void main() {
  vO = (modelMatrix * vec4(position, 1.0)).xyz;
  vON = normalize(mat3(modelMatrix) * normal);
  vT = normalize(mat3(modelMatrix) * tangent.xyz);
  vTW = tangent.w;
  vUv = uv;
  vPaintA = aPaintA;
  vPaintB = aPaintB;
  gl_Position = vec4(uv.x * 2.0 - 1.0, uv.y * 2.0 - 1.0, 0.0, 1.0);
}`;

function bakeFrag(paints: PaintMaterial[]): string {
  return `
precision highp float;
${paintLayers(paints)}
varying vec3 vT; varying float vTW; varying vec2 vUv;
uniform int uPass;
uniform vec3 uColor; uniform float uRough, uMetal, uCoat, uEps;
uniform sampler2D uMap, uRoughMap, uMetalMap, uNormalMap;
uniform float uHasMap, uHasRough, uHasMetal, uHasNorm;
uniform float uMapFlip, uRoughFlip, uMetalFlip, uNormFlip;
vec2 uvOf(float flip) { return flip > .5 ? vec2(vUv.x, 1.0 - vUv.y) : vUv; }
vec3 s2l(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 l2s(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
void main() {
  vec3 oN = normalize(vON), pO = vO * uGrain;
  float Mk[${PLACES}];
  Mk[0]=vPaintA.x;Mk[1]=vPaintA.y;Mk[2]=vPaintA.z;Mk[3]=vPaintA.w;
  Mk[4]=vPaintB.x;Mk[5]=vPaintB.y;Mk[6]=vPaintB.z;Mk[7]=vPaintB.w;
  gRun = Mk[${RUN}];
  vec3 col = uColor * (uHasMap > .5 ? s2l(texture2D(uMap, uvOf(uMapFlip)).rgb) : vec3(1.0));
  float rough = uRough * (uHasRough > .5 ? texture2D(uRoughMap, uvOf(uRoughFlip)).g : 1.0);
  float metal = uMetal * (uHasMetal > .5 ? texture2D(uMetalMap, uvOf(uMetalFlip)).b : 1.0);
  Surf S = surf(pO, oN, Mk, col, rough, metal, uCoat);
  if (uPass == 0) { gl_FragColor = vec4(l2s(S.col), 1.0); return; }
  if (uPass == 1) { gl_FragColor = vec4(1.0, clamp(S.rough, 0.015, 1.0), clamp(S.metal, 0.0, 1.0), 1.0); return; }
  vec3 T = normalize(vT - oN * dot(oN, vT));
  vec3 B = cross(oN, T) * (vTW < 0.0 ? -1.0 : 1.0);
  vec3 bn = uHasNorm > .5 ? texture2D(uNormalMap, uvOf(uNormFlip)).xyz * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
  float anyP = Mk[0]+Mk[1]+Mk[2]+Mk[3]+Mk[4]+Mk[5]+Mk[6]+Mk[7];
  float dhT = 0.0, dhB = 0.0;
  if (anyP > .002) {
    float stepP = uEps * uGrain;
    float hT = surf(pO + T * stepP, oN, Mk, col, rough, metal, uCoat).h;
    float hB = surf(pO + B * stepP, oN, Mk, col, rough, metal, uCoat).h;
    dhT = (hT - S.h) / stepP;
    dhB = (hB - S.h) / stepP;
  }
  vec3 nTs = normalize(vec3(bn.x - dhT, bn.y - dhB, max(0.05, bn.z)));
  gl_FragColor = vec4(nTs * 0.5 + 0.5, 1.0);
}`;
}

function makeBakeMaterial(base: MeshStandardMaterial, paints: PaintMaterial[], uni: PaintUniforms, eps: number): ShaderMaterial {
  const phys = base as Partial<MeshPhysicalMaterial>;
  const tex = (t: Texture | null | undefined, fallback: Texture) => t ?? fallback;
  return new ShaderMaterial({
    vertexShader: BAKE_VERT, fragmentShader: bakeFrag(paints), side: DoubleSide, depthTest: false, depthWrite: false,
    uniforms: {
      uAmount: uni.uAmount, uAge: uni.uAge, uGrain: uni.uGrain, uPass: { value: 0 }, uEps: { value: eps },
      uColor: { value: base.color ? base.color.clone() : new Color(1, 1, 1) },
      uRough: { value: base.roughness ?? 1 }, uMetal: { value: base.metalness ?? 0 }, uCoat: { value: typeof phys.clearcoat === 'number' ? phys.clearcoat : 0 },
      uMap: { value: tex(base.map, WHITE_TEX) }, uHasMap: { value: base.map ? 1 : 0 }, uMapFlip: { value: base.map?.flipY ? 1 : 0 },
      uRoughMap: { value: tex(base.roughnessMap, WHITE_TEX) }, uHasRough: { value: base.roughnessMap ? 1 : 0 }, uRoughFlip: { value: base.roughnessMap?.flipY ? 1 : 0 },
      uMetalMap: { value: tex(base.metalnessMap, WHITE_TEX) }, uHasMetal: { value: base.metalnessMap ? 1 : 0 }, uMetalFlip: { value: base.metalnessMap?.flipY ? 1 : 0 },
      uNormalMap: { value: tex(base.normalMap, FLAT_NORM) }, uHasNorm: { value: base.normalMap ? 1 : 0 }, uNormFlip: { value: base.normalMap?.flipY ? 1 : 0 },
    },
  });
}

function renderPass(renderer: WebGLRenderer, scene: Scene, cam: OrthographicCamera, rt: WebGLRenderTarget, mat: ShaderMaterial, pass: number, size: number): Uint8Array {
  mat.uniforms.uPass!.value = pass;
  const oldTarget = renderer.getRenderTarget(), oldColor = renderer.getClearColor(new Color()), oldAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(scene, cam);
  const pixels = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
  renderer.setRenderTarget(oldTarget); renderer.setClearColor(oldColor, oldAlpha);
  return pixels;
}

function pixelsToTexture(pixels: Uint8Array, size: number, srgb: boolean, fill: readonly [number, number, number]): CanvasTexture {
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < mask.length; i++) mask[i] = pixels[i * 4 + 3]! > 0 ? 1 : 0;
  dilateRgba(pixels, mask, size, 8);
  for (let i = 0; i < mask.length; i++) {
    if (pixels[i * 4 + 3] === 0) { pixels[i * 4] = fill[0]; pixels[i * 4 + 1] = fill[1]; pixels[i * 4 + 2] = fill[2]; }
    pixels[i * 4 + 3] = 255;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), size, size), 0, 0);
  const tex = new CanvasTexture(canvas);
  tex.flipY = false; tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; tex.needsUpdate = true;
  return tex;
}

function bakeGroup(
  renderer: WebGLRenderer,
  meshes: Mesh[],
  base: MeshStandardMaterial,
  paints: PaintMaterial[],
  uni: PaintUniforms,
  size: number,
  eps: number,
  disposeList: { dispose(): void }[],
): MeshStandardMaterial {
  const rt = new WebGLRenderTarget(size, size, { depthBuffer: false, stencilBuffer: false });
  const bakeMat = makeBakeMaterial(base, paints, uni, eps);
  const cam = new OrthographicCamera(-1, 1, 1, -1, -1, 1), scene = new Scene();
  for (const m of meshes) {
    ensureTangents(m.geometry);
    const proxy = new Mesh(m.geometry, bakeMat);
    proxy.matrixAutoUpdate = false; proxy.matrixWorld.copy(m.matrixWorld); proxy.matrix.copy(m.matrixWorld);
    proxy.frustumCulled = false;
    scene.add(proxy);
  }
  const colTex = pixelsToTexture(renderPass(renderer, scene, cam, rt, bakeMat, 0, size), size, true, [0, 0, 0]);
  const mrTex = pixelsToTexture(renderPass(renderer, scene, cam, rt, bakeMat, 1, size), size, false, [255, 255, 0]);
  const normTex = pixelsToTexture(renderPass(renderer, scene, cam, rt, bakeMat, 2, size), size, false, [128, 128, 255]);
  rt.dispose(); bakeMat.dispose();
  const out = new MeshStandardMaterial({
    name: base.name || 'Painted', color: 0xffffff, roughness: 1, metalness: 1,
    map: colTex, roughnessMap: mrTex, metalnessMap: mrTex, normalMap: normTex,
    emissive: base.emissive?.clone(), emissiveMap: base.emissiveMap, emissiveIntensity: base.emissiveIntensity,
    transparent: base.transparent, opacity: base.opacity, side: base.side,
  });
  disposeList.push(colTex, mrTex, normTex, out);
  return out;
}

/** Bakes a painted model's materials to UV textures (base colour, roughness, metallic, normal) and packs a binary `.glb`. */
export async function bakePaintedGlb(
  renderer: WebGLRenderer,
  root: Object3D,
  originals: ReadonlyMap<Mesh, MeshStandardMaterial>,
  paints: PaintMaterial[],
  uni: PaintUniforms,
  modelSize: number,
  size = BAKE_SIZE,
): Promise<Uint8Array> {
  if (!checkModelUvs(root).hasUv) throw Error(NO_UV);
  const groups = new Map<MeshStandardMaterial, Mesh[]>(), meshToBase = new Map<Mesh, MeshStandardMaterial>();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as Mesh & { isSkinnedMesh?: boolean };
    if (!m.isMesh || m.isSkinnedMesh) return;
    const base = originals.get(m) ?? new MeshStandardMaterial();
    meshToBase.set(m, base);
    const list = groups.get(base) ?? [];
    list.push(m); groups.set(base, list);
  });
  const disposeList: { dispose(): void }[] = [], bakedByBase = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const eps = Math.max(1e-4, modelSize / size);
  try {
    for (const [base, meshes] of groups) bakedByBase.set(base, bakeGroup(renderer, meshes, base, paints, uni, size, eps, disposeList));
    const exportRoot = root.clone(true), srcMeshes: Mesh[] = [], dstMeshes: Mesh[] = [];
    root.traverse((o) => { if ((o as Mesh).isMesh && !(o as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh) srcMeshes.push(o as Mesh); });
    exportRoot.traverse((o) => { if ((o as Mesh).isMesh && !(o as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh) dstMeshes.push(o as Mesh); });
    dstMeshes.forEach((dst, i) => {
      const geo = dst.geometry.clone();
      geo.deleteAttribute('aPaintA'); geo.deleteAttribute('aPaintB');
      (geo as BufferGeometry & { boundsTree?: unknown }).boundsTree = undefined;
      ensureTangents(geo);
      disposeList.push(geo);
      dst.geometry = geo;
      dst.material = bakedByBase.get(meshToBase.get(srcMeshes[i]!)!)!;
    });
    const out = await new GLTFExporter().parseAsync(exportRoot, { binary: true });
    return new Uint8Array(out as ArrayBuffer);
  } finally {
    for (const d of disposeList) d.dispose();
  }
}
