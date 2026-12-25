import { AnimationMixer, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Vector3, WebGLRenderer, Box3, type AnimationClip, type Bone, type Material, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PULLS, type Pull, type Spot, type Walk } from '../shared/moves';
import type { Sprite } from '../shared/sprite';
import { bodyOf, metresOf, poseOf, type Body } from './gait';

export const SIDES = { '3/4': .66, Side: Math.PI / 2, Front: 0, Behind: Math.PI };
interface Rest { at: Vector3; q: Quaternion; p: Vector3; w: Quaternion; above: Matrix4 }
const C = new Matrix4().makeRotationX(-Math.PI / 2), CI = C.clone().invert();
/** From the axes of Blender, in centimetres, to those of the page. */
const here = (v: Vector3) => new Vector3(v.x, v.z, -v.y).multiplyScalar(.01);
const RINGS = 9;

/** The model of a character on a stage. It shows the walk while it is changed, or a movement the model has already. Nothing here is the game. */
export class Stage {
  private readonly draw: WebGLRenderer; private readonly scene = new Scene(); private readonly eye = new PerspectiveCamera(26, 1, .02, 200);
  private readonly floor = new Group(); private readonly plate: Mesh; private readonly lines: Mesh[];
  private who: Object3D | null = null; private bones: Record<string, Object3D> = {}; private rest: Record<string, Rest> = {}; private mixer: AnimationMixer | null = null;
  body: Body | null = null; clips: AnimationClip[] = []; tall = 1.5;
  constructor(readonly canvas: HTMLCanvasElement) {
    this.draw = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.draw.setPixelRatio(Math.min(2, devicePixelRatio)); this.draw.shadowMap.enabled = true;
    this.scene.add(new HemisphereLight('#cfdcff', '#5a4f63', 1.7));
    this.plate = new Mesh(new CylinderGeometry(1.25, 1.25, .04, 48), new MeshStandardMaterial({ color: '#2a3252' })); this.plate.position.y = -.025; this.plate.receiveShadow = true;
    this.lines = Array.from({ length: RINGS }, () => { const m = new Mesh(new PlaneGeometry(1, .015), new MeshBasicMaterial({ color: '#6674a8' })); m.rotation.x = -Math.PI / 2; m.position.y = .002; return m; });
    this.floor.add(this.plate, ...this.lines); this.scene.add(this.floor);
  }
  async load(glb: string): Promise<void> {
    const g = await new GLTFLoader().parseAsync(Uint8Array.from(atob(glb), (c) => c.charCodeAt(0)).buffer, '');
    this.clear();
    this.who = g.scene; this.scene.add(g.scene); g.scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(g.scene); this.tall = Math.max(.05, box.max.y);
    g.scene.traverse((o) => { if ((o as Mesh).isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } if ((o as Bone).isBone) this.bones[o.name] = o; });
    for (const [n, b] of Object.entries(this.bones)) this.rest[n] = { at: b.getWorldPosition(new Vector3()), q: b.quaternion.clone(), p: b.position.clone(), w: b.getWorldQuaternion(new Quaternion()), above: b.parent!.matrixWorld.clone().invert() };
    this.body = bodyOf(Object.fromEntries(Object.entries(this.rest).map(([n, r]) => [n, new Vector3(r.at.x, -r.at.z, r.at.y).multiplyScalar(100)])));
    this.clips = g.animations; this.mixer = new AnimationMixer(g.scene);
    // a small cat and a giant get the same room
    const k = this.tall / 1.5, sun = new DirectionalLight('#ffe9cc', 2.4), e = 2 * k;
    this.scene.children.filter((o) => (o as DirectionalLight).isDirectionalLight).forEach((o) => this.scene.remove(o));
    sun.position.set(2.4 * k, 4.2 * k, 3 * k); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02 * k; Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: .1 * k, far: 14 * k }); this.scene.add(sun);
    this.floor.scale.setScalar(k);
  }
  get boneNames() { return Object.keys(this.bones); }
  private still() { this.mixer?.stopAllAction(); for (const [n, r] of Object.entries(this.rest)) { this.bones[n]!.quaternion.copy(r.q); this.bones[n]!.position.copy(r.p); } }
  private stand(w: Walk, p: number) {
    this.still();
    if (this.body) for (const [name, { turn, move }] of Object.entries(poseOf(w, this.body, p))) {
      const b = this.bones[name], r = this.rest[name];
      if (!b || !r) continue;
      const q = new Quaternion().setFromRotationMatrix(C.clone().multiply(turn).multiply(CI));
      b.quaternion.copy(r.q).multiply(r.w.clone().invert()).multiply(q).multiply(r.w);
      if (move) b.position.copy(r.at).add(here(move)).applyMatrix4(r.above);
    }
  }
  private look(wide: number, high: number, side: number) {
    const far = this.tall * 2.75, e = this.eye; e.aspect = wide / high; e.fov = e.aspect < .9 ? 30 : 26; e.near = far / 50; e.far = far * 10;
    e.position.set(Math.sin(side) * far, this.tall * .7, Math.cos(side) * far); e.lookAt(0, this.tall * .49, 0); e.updateProjectionMatrix(); e.updateMatrixWorld();
  }
  /** `what`: the walk, or the name of a movement in the model. */
  show(what: Walk | string, p: number, side: number) {
    if (!this.who) return;
    const wide = Math.max(1, this.canvas.clientWidth), high = Math.max(1, this.canvas.clientHeight), walk = typeof what !== 'string' && this.body ? what : null;
    if (typeof what === 'string') { const c = this.clips.find((x) => x.name === what); this.still(); if (c && this.mixer) { this.mixer.clipAction(c).play(); this.mixer.setTime(Math.min(p, .9999) * c.duration); } } else this.stand(what, p);
    const gone = walk && this.body ? metresOf(walk, this.body) * p / this.floor.scale.x : 0;
    this.lines.forEach((l, i) => { const z = ((((i / RINGS) * 1.8 - gone) % 1.8) + 1.8) % 1.8 - .9; l.position.z = z; l.scale.x = Math.sqrt(Math.max(.01, 1.4 - z * z)) * 1.9; });
    this.draw.setSize(wide, high, false); this.look(wide, high, side); this.draw.render(this.scene, this.eye); this.scene.updateMatrixWorld();
  }
  /** Where the parts are that can be pulled at, in the last picture, from 0 to 1. */
  spots(): Record<Pull, [x: number, y: number]> | null {
    if (!this.body) return null;
    return Object.fromEntries((Object.keys(PULLS) as Pull[]).map((k) => { const v = this.spot(k).project(this.eye); return [k, [(v.x + 1) / 2, (1 - v.y) / 2]]; })) as Record<Pull, [number, number]>;
  }
  private spot(k: Pull): Vector3 {
    const b = this.bones[k]!, r = this.rest[k]!, tip = k === 'head' ? new Vector3(0, (this.tall - r.at.y) * .5, 0) : k.startsWith('hand') ? r.at.clone().sub(this.rest[k.replace('hand', 'arm')]!.at).multiplyScalar(1.16) : new Vector3();
    return b.getWorldPosition(new Vector3()).add(tip.applyQuaternion(r.w.clone().invert()).applyQuaternion(b.getWorldQuaternion(new Quaternion())));
  }
  /** So many pixels on the screen, as centimetres in the axes of Blender. */
  drag(k: Pull, x: number, y: number): Spot {
    const cm = ((2 * Math.tan((this.eye.fov * Math.PI) / 360) * this.eye.position.distanceTo(this.spot(k))) / Math.max(1, this.canvas.clientHeight)) * 100, m = this.eye.matrixWorld;
    const v = new Vector3().setFromMatrixColumn(m, 0).multiplyScalar(x * cm).add(new Vector3().setFromMatrixColumn(m, 1).multiplyScalar(-y * cm));
    return [v.x, -v.z, v.y];
  }
  /** Small pictures of a walk. The one who shows the stage draws it again after. */
  small(w: Walk, at: number[], into: (HTMLCanvasElement | null)[]) {
    if (!this.who) return;
    at.forEach((p, i) => {
      const c = into[i]; if (!c) return;
      this.draw.setSize(110, 137, false); this.stand(w, p); this.look(110, 137, 1.2); this.lines.forEach((l) => { l.visible = false; }); this.draw.render(this.scene, this.eye); this.lines.forEach((l) => { l.visible = true; });
      c.width = this.canvas.width; c.height = this.canvas.height; c.getContext('2d')!.drawImage(this.canvas, 0, 0);
    });
  }
  /** The walk from the side as small pixel pictures, `many` for one round. */
  pixels(w: Walk, name: string, many = 8): Sprite {
    const wide = 48, high = 60, by = 6, c = Object.assign(document.createElement('canvas'), { width: wide * by, height: high * by }), x = c.getContext('2d', { willReadFrequently: true })!, ratio = this.draw.getPixelRatio(), all: (number[] | null)[][] = [];
    this.floor.visible = false; this.draw.setPixelRatio(1);
    for (let i = 0; i < many; i++) {
      this.draw.setSize(wide * by, high * by, false); this.stand(w, i / many);
      // straight from the side and from very far, as a flat game sees it
      const e = this.eye, far = this.tall * 20; e.aspect = wide / high; e.fov = (Math.atan((this.tall * .56) / far) * 360) / Math.PI; e.near = far * .8; e.far = far * 1.2; e.position.set(far, this.tall * .52, 0); e.lookAt(0, this.tall * .52, 0); e.updateProjectionMatrix();
      this.draw.render(this.scene, e); x.clearRect(0, 0, c.width, c.height); x.drawImage(this.canvas, 0, 0);
      all.push(cells(x.getImageData(0, 0, c.width, c.height).data, wide, high, by));
    }
    this.floor.visible = true; this.draw.setPixelRatio(ratio);
    const { colours, keyOf } = fewColours(all.flat().filter((p) => p !== null), 16);
    return { size: [wide, high], colours, moves: [{ name, speed: Math.max(1, Math.min(30, Math.round((many * 30) / w.frames))), pictures: all.map((p, i) => ({ id: i + 1, rows: Array.from({ length: high }, (_, y) => p.slice(y * wide, (y + 1) * wide).map((v) => (v ? keyOf(v) : '.')).join('')) })) }], last: many };
  }
  private clear() {
    this.mixer?.stopAllAction(); this.mixer = null; this.bones = {}; this.rest = {}; this.body = null; this.clips = [];
    this.who?.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; m.geometry.dispose(); for (const x of [m.material].flat() as Material[]) x.dispose(); });
    if (this.who) this.scene.remove(this.who);
    this.who = null;
  }
  /** A window keeps only so many of these at once. */
  close() { this.clear(); this.draw.dispose(); this.draw.forceContextLoss(); }
}

/** Each pixel from the block it covers: its colour, or nothing where you mostly look through. */
function cells(data: Uint8ClampedArray, wide: number, high: number, by: number): (number[] | null)[] {
  return Array.from({ length: wide * high }, (_, i) => {
    const sum = [0, 0, 0, 0], left = (i % wide) * by, top = Math.floor(i / wide) * by;
    for (let y = 0; y < by; y++) for (let x = 0; x < by; x++) { const o = ((top + y) * wide * by + left + x) * 4, a = data[o + 3]!; for (let c = 0; c < 3; c++) sum[c]! += data[o + c]! * a; sum[3]! += a; }
    return sum[3]! < 128 * by * by ? null : [0, 1, 2].map((c) => sum[c]! / sum[3]!);
  });
}
const far = (a: number[], b: number[]) => a.reduce((n, v, i) => n + (v - b[i]!) ** 2, 0);
/** The few colours that come nearest to all of them: each next one is what the others show worst. */
export function fewColours(all: number[][], most: number) {
  const count = new Map<string, { c: number[]; n: number }>();
  for (const c of all) { const v = c.map((x) => Math.round(x / 6) * 6), k = v.join(); const had = count.get(k); if (had) had.n++; else count.set(k, { c: v.map((x) => Math.min(255, x)), n: 1 }); }
  const list = [...count.values()].sort((a, b) => b.n - a.n), kept = list.slice(0, 1).map((x) => x.c), nearest = (c: number[]) => kept.reduce((b, k, i) => (far(c, k) < far(c, kept[b]!) ? i : b), 0);
  while (kept.length < Math.min(most, list.length)) { const next = list.reduce((a, b) => (far(b.c, kept[nearest(b.c)]!) * Math.sqrt(b.n) > far(a.c, kept[nearest(a.c)]!) * Math.sqrt(a.n) ? b : a)); if (!far(next.c, kept[nearest(next.c)]!)) break; kept.push(next.c); }
  const KEYS = 'abcdefghijklmnopqrstuvwxyz', hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  return { colours: Object.fromEntries(kept.map((c, i) => [KEYS[i]!, { name: `Colour ${i + 1}`, colour: hex(c) }])), keyOf: (c: number[]) => KEYS[nearest(c)]! };
}
