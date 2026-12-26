import { ACESFilmicToneMapping, Box3, BufferAttribute, DirectionalLight, DynamicDrawUsage, Matrix3, Mesh, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, ShadowMaterial, CircleGeometry, Vector2, Vector3, WebGLRenderer, MOUSE, type BufferGeometry, type MeshStandardMaterial, type Object3D } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { ageOf, amountOf, POINT, type Painted, type PaintMaterial, type Stroke } from '../shared/paint';
import { Masks, pointsTo, surfaceOf, type Surface } from '../shared/paint-mask';
import { bakePaintedGlb, checkModelUvs } from './paint-bake';
import { paintedMaterial, type PaintUniforms } from './paint-shader';

/** The materials were written for something about this big, so their grain is counted from it. */
const WRITTEN_FOR = 4;
/** A brush has to find points under it: so many of them across the model at least. */
const FINE = 90;
export interface Brush { material: string; /** Its width, as a part of the model. */ size: number; power: number }
interface Hit { p: Vector3; n: Vector3 }
interface Hears { /** A stroke is finished. */ stroke: (s: Stroke) => void; /** How many pictures a second it draws. */ speed?: (fps: number) => void }

/** A 3D model on a stage that can be painted on. It shows the paint while the hand moves, and makes it again from the strokes that are kept. Nothing here is the game. */
export class PaintStage {
  private readonly draw: WebGLRenderer; private readonly scene = new Scene(); private readonly eye = new PerspectiveCamera(30, 1, .01, 500); private readonly turn: OrbitControls;
  private readonly uni: PaintUniforms; private readonly ray = new Raycaster(); private readonly sun = new DirectionalLight('#fff0d8', 2.4);
  private model: Object3D | null = null; private masks: Masks | null = null; private attrs: { s: Surface; a: BufferAttribute; b: BufferAttribute }[] = []; private originals = new Map<Mesh, MeshStandardMaterial>();
  private on: Stroke | null = null; private loop = 0; private gone = false; private frames = 0; private since = 0;
  /** How big the model is, in its own measure. */ size = 1;
  /** Whether every mesh of the loaded model has a UV layout for baking. */ hasUv = false;
  brush: Brush = { material: '', size: .028, power: 1 };
  constructor(readonly canvas: HTMLCanvasElement, private readonly paints: PaintMaterial[], private readonly hears: Hears) {
    this.draw = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.draw.setPixelRatio(Math.min(2, devicePixelRatio)); this.draw.shadowMap.enabled = true; this.draw.toneMapping = ACESFilmicToneMapping;
    const pm = new PMREMGenerator(this.draw); this.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.scene.add(this.sun);
    this.uni = { uAmount: { value: paints.map(() => 1) }, uAge: { value: paints.map(() => .35) }, uGrain: { value: 1 } };
    this.turn = new OrbitControls(this.eye, canvas); this.turn.enableDamping = true; this.turn.mouseButtons = { LEFT: null as unknown as MOUSE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
    (this.ray as Raycaster & { firstHitOnly?: boolean }).firstHitOnly = true;
    canvas.addEventListener('pointerdown', this.down); canvas.addEventListener('pointermove', this.move); addEventListener('pointerup', this.up); addEventListener('pointercancel', this.up);
    canvas.addEventListener('contextmenu', this.quiet);
  }
  /** Throws a plain sentence when this model can't be painted on. */
  async load(glb: ArrayBuffer): Promise<void> {
    const g = await new GLTFLoader().parseAsync(glb, '');
    g.scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(g.scene), across = box.getSize(new Vector3()), size = Math.max(across.x, across.y, across.z), meshes: Mesh[] = [];
    g.scene.traverse((o) => { if ((o as Mesh).isMesh && !(o as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh) meshes.push(o as Mesh); });
    if (!meshes.length || !(size > 0)) throw Error('There is no shape in this model to paint on.');
    const points = meshes.reduce((n, m) => n + m.geometry.attributes.position!.count, 0), area = 2 * (across.x * across.y + across.y * across.z + across.x * across.z);
    if (Math.sqrt(points / Math.max(area, 1e-9)) * size < FINE) throw Error(`This model has too few points to paint on: ${points.toLocaleString('en')}. A brush colours the points of a model, so it needs a finer one. Blender can subdivide it.`);
    this.clear();
    this.size = size; this.uni.uGrain.value = WRITTEN_FOR / size; this.hasUv = checkModelUvs(g.scene).hasUv;
    const surfaces = meshes.map((m) => this.wear(m));
    this.masks = new Masks(surfaces, size * .016);
    this.model = g.scene; this.scene.add(g.scene);
    this.stand(box, size);
  }
  /** Gives one mesh its paint: the two rows the graphics card reads, a quick way to find where the hand points, and the material with the layers. */
  private wear(m: Mesh): Surface {
    const geo = m.geometry as BufferGeometry & { boundsTree?: MeshBVH }, n = geo.attributes.position!.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), turn = new Matrix3().getNormalMatrix(m.matrixWorld), v = new Vector3();
    if (!geo.attributes.normal) geo.computeVertexNormals();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(geo.attributes.position!, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3); v.fromBufferAttribute(geo.attributes.normal!, i).applyMatrix3(turn).normalize().toArray(nor, i * 3); }
    const s = surfaceOf(pos, nor), a = new BufferAttribute(s.a, 4, true), b = new BufferAttribute(s.b, 4, true);
    a.setUsage(DynamicDrawUsage); b.setUsage(DynamicDrawUsage); geo.setAttribute('aPaintA', a); geo.setAttribute('aPaintB', b);
    geo.boundsTree = new MeshBVH(geo); m.raycast = acceleratedRaycast;
    const base = (Array.isArray(m.material) ? m.material[0] : m.material) as MeshStandardMaterial;
    this.originals.set(m, base);
    m.material = paintedMaterial(base, this.paints, this.uni);
    m.castShadow = m.receiveShadow = true;
    this.attrs.push({ s, a, b });
    return s;
  }
  /** The floor, the light and the first look, for a model of this size. */
  private stand(box: Box3, size: number) {
    const mid = box.getCenter(new Vector3()), floor = new Mesh(new CircleGeometry(size * 2.2, 64), new ShadowMaterial({ opacity: .38 }));
    floor.name = 'floor'; floor.rotation.x = -Math.PI / 2; floor.position.set(mid.x, box.min.y, mid.z); floor.receiveShadow = true; this.scene.add(floor);
    this.sun.position.set(mid.x + size * .8, box.max.y + size * 1.3, mid.z + size * .9); this.sun.target.position.copy(mid); this.scene.add(this.sun.target);
    Object.assign(this.sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: size * .1, far: size * 5 }); this.sun.shadow.camera.updateProjectionMatrix(); this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = size * .003;
    this.eye.near = size / 100; this.eye.far = size * 40; this.eye.position.set(mid.x + size * 1.05, mid.y + size * .35, mid.z + size * 1.55); this.turn.target.copy(mid); this.turn.minDistance = size * .3; this.turn.maxDistance = size * 6; this.turn.update();
  }
  /** Everything as these strokes make it. */
  show(p: Painted) {
    this.amounts(p);
    if (!this.masks) return;
    this.masks.clear();
    for (const s of p.strokes) if (!s.hidden) this.lay(s);
    this.flush();
  }
  /** Only how much shows and how old it looks: no stroke is done again for that. */
  amounts(p: Painted) { this.paints.forEach((m, i) => { this.uni.uAmount.value[i] = amountOf(p, m.name); this.uni.uAge.value[i] = ageOf(p, m.name); }); }
  private lay(s: Stroke, from = 0) { const i = this.paints.findIndex((m) => m.name === s.material); if (i >= 0) this.masks!.lay(s, i, Boolean(this.paints[i]!.runs), from); }
  private flush() { for (const { s, a, b } of this.attrs) if (s.dirty) { a.needsUpdate = b.needsUpdate = true; s.dirty = false; } }
  private hit(e: PointerEvent): Hit | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.eye);
    const h = this.model && this.ray.intersectObject(this.model, true)[0];
    return h?.face ? { p: h.point, n: h.face.normal.clone().transformDirection(h.object.matrixWorld) } : null;
  }
  private add(h: Hit, hard: number) {
    const s = this.on!, from = s.at.length / POINT, more = pointsTo(s, [h.p.x, h.p.y, h.p.z, h.n.x, h.n.y, h.n.z, hard]);
    if (!more.length || s.at.length + more.length > 600 * POINT) return;
    s.at.push(...more); this.lay(s, from); this.flush();
  }
  private readonly quiet = (e: Event) => e.preventDefault();
  private readonly down = (e: PointerEvent) => {
    if (e.button || !this.masks || !this.brush.material) return;
    const h = this.hit(e);
    // beside the model the hand turns it
    this.turn.mouseButtons.LEFT = h ? (null as unknown as MOUSE) : MOUSE.ROTATE;
    if (!h) return;
    this.turn.enabled = false; this.canvas.setPointerCapture(e.pointerId);
    this.on = { id: crypto.randomUUID(), material: this.brush.material, size: this.brush.size * this.size, power: this.brush.power, at: [] };
    this.add(h, 1);
  };
  private readonly move = (e: PointerEvent) => { if (!this.on) return; for (const q of e.getCoalescedEvents?.() ?? [e]) { const h = this.hit(q); if (h) this.add(h, q.pointerType === 'pen' ? Math.max(.1, q.pressure * 1.6) : 1); } };
  private readonly up = () => { const s = this.on; this.on = null; this.turn.enabled = true; if (s?.at.length) this.hears.stroke(s); };
  /** Draws, again and again, at the size the canvas has on the page. */
  start() {
    const tick = (t: number) => {
      if (this.gone) return;
      const wide = Math.max(1, this.canvas.clientWidth), high = Math.max(1, this.canvas.clientHeight);
      this.draw.setSize(wide, high, false); this.eye.aspect = wide / high; this.eye.updateProjectionMatrix(); this.turn.update(); this.draw.render(this.scene, this.eye);
      this.frames += 1;
      if (t - this.since > 1000) { this.hears.speed?.(Math.round(this.frames * 1000 / (t - this.since))); this.frames = 0; this.since = t; }
      this.loop = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(this.loop); this.loop = requestAnimationFrame(tick);
  }
  /** Bakes the painted materials into UV textures and returns a `.glb` for Blender and Godot. */
  bake(size?: number): Promise<Uint8Array> {
    if (!this.model) return Promise.reject(Error('There is no model open to bake yet.'));
    return bakePaintedGlb(this.draw, this.model, this.originals, this.paints, this.uni, this.size, size);
  }
  private clear() {
    for (const o of [this.model, this.scene.getObjectByName('floor')]) if (o) { this.scene.remove(o); o.traverse((x) => { const m = x as Mesh; if (m.isMesh) { (m.geometry as BufferGeometry & { boundsTree?: unknown }).boundsTree = undefined; m.geometry.dispose(); for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose(); } }); }
    this.model = null; this.masks = null; this.attrs = []; this.originals.clear(); this.hasUv = false;
  }
  dispose() {
    this.gone = true; cancelAnimationFrame(this.loop); this.clear(); this.turn.dispose(); this.scene.environment?.dispose(); this.draw.dispose();
    this.canvas.removeEventListener('pointerdown', this.down); this.canvas.removeEventListener('pointermove', this.move); this.canvas.removeEventListener('contextmenu', this.quiet); removeEventListener('pointerup', this.up); removeEventListener('pointercancel', this.up);
  }
}
