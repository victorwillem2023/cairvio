import {
  ACESFilmicToneMapping, AdditiveBlending, AgXToneMapping, DirectionalLight, HemisphereLight, PCFSoftShadowMap, PMREMGenerator, Vector3, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, MathUtils, Mesh, MeshPhysicalMaterial, NormalBlending,
  PlaneGeometry, PointLight, Points, PointsMaterial, RepeatWrapping, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, type Material as Paint, Box3, TextureLoader, type Object3D, type Scene as World, type Texture, type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { modelFile, type From } from '../shared/found';
import { FLOOR, WALLS, type Effect, type Form, type Grain, type Material, type Scene, type Style, type Three } from '../shared/scene';

/** A scene as three.js draws it. `things`: each thing by its number, and the floor and the walls by theirs. `tick`: moves what moves, `t` in seconds. */
export interface Made { all: Group; things: Map<number, Group>; tick: (t: number) => void; drop: () => void }

/** What a scene takes from elsewhere, once it is here. Keep one for as long as you show scenes, so nothing is fetched twice. */
export interface Taken { models: Map<string, Group>; photos: Map<string, { map: Texture; roughnessMap: Texture | null; normalMap: Texture | null }>; missing: Set<string> }
export const nothingYet = (): Taken => ({ models: new Map(), photos: new Map(), missing: new Set() });
/** Fetches what a scene needs and isn't here yet. `where`: the address of a file of a model or a surface. */
export async function take(s: Scene, taken: Taken, where: (from: From, name: string, file: string) => string): Promise<void> {
  const models = Object.values(s.blueprints).flatMap((b) => (b.model ? [b.model] : [])), photos = Object.values(s.materials).flatMap((m) => (m.photo ? [m.photo] : []));
  await Promise.all([...models.map(async ({ from, name }) => {
    const key = `${from}/${name}`;
    if (taken.models.has(key)) return;
    try {
      const made = (await new GLTFLoader().loadAsync(where(from, name, modelFile(from)))).scene, box = new Box3().setFromObject(made), whole = new Group();
      // like everything here it stands on the middle of its underside
      made.position.sub(new Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
      whole.add(made);
      taken.models.set(key, whole);
      taken.missing.delete(key);
    } catch { taken.missing.add(key); }
  }), ...photos.map(async ({ from, name }) => {
    const key = `${from}/${name}`;
    if (taken.photos.has(key)) return;
    const picture = async (file: string) => { const t = await new TextureLoader().setCrossOrigin('anonymous').loadAsync(where(from, name, file)); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; return t; };
    try {
      const [map, roughnessMap, normalMap] = await Promise.all([picture('colour.jpg'), picture('rough.jpg').catch(() => null), picture('relief.jpg').catch(() => null)]);
      map.colorSpace = SRGBColorSpace;
      taken.photos.set(key, { map, roughnessMap, normalMap });
      taken.missing.delete(key);
    } catch { taken.missing.add(key); }
  })]);
}
/** What a scene needs from elsewhere, by name; `taken` leaves out what is here. */
export function needs(s: Scene, taken: Taken): Map<string, string> {
  const models = Object.values(s.blueprints).flatMap((b) => (b.model ? [[`${b.model.from}/${b.model.name}`, b.model.title] as const] : [])).filter(([k]) => !taken.models.has(k));
  const photos = Object.values(s.materials).flatMap((m) => (m.photo ? [[`${m.photo.from}/${m.photo.name}`, m.name] as const] : [])).filter(([k]) => !taken.photos.has(k));
  return new Map([...models, ...photos]);
}
/** What the maker of a model called its surfaces. */
export function surfacesOf(model: Group | undefined): string[] {
  const names = new Set<string>();
  model?.traverse((o) => { if (o instanceof Mesh) for (const m of [o.material as Paint | Paint[]].flat()) names.add(m.name); });
  return [...names];
}

/** The same numbers each time, so a scene looks the same whenever it is drawn. */
const luck = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

function picture(size: number, draw: (pen: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}
/** Light and dark over the colour of a material: it is multiplied, so white leaves the colour as it is. */
function grainOf(kind: Exclude<Grain, 'none'>): Texture {
  const next = luck(7);
  const t = picture(256, (pen, size) => {
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, size, size);
    if (kind === 'wood') {
      for (let i = 0; i < 8; i++) { pen.fillStyle = `rgb(60 30 10 / ${(next() * 0.16).toFixed(3)})`; pen.fillRect(0, i * 32, size, 32); pen.fillStyle = 'rgb(40 20 5 / 45%)'; pen.fillRect(0, i * 32, size, 1.5); }
      for (let i = 0; i < 90; i++) { pen.fillStyle = `rgb(60 30 10 / ${(0.04 + next() * 0.1).toFixed(3)})`; pen.fillRect(next() * size - 60, next() * size, 60 + next() * 200, 1); }
    } else if (kind === 'cloth') {
      for (let i = 0; i < size; i += 4) { pen.fillStyle = `rgb(0 0 0 / ${(0.05 + next() * 0.08).toFixed(3)})`; pen.fillRect(i, 0, 2, size); pen.fillRect(0, i, size, 2); }
    } else {
      pen.lineCap = 'round';
      for (let i = 0; i < 14; i++) { pen.strokeStyle = `rgb(70 74 84 / ${(0.08 + next() * 0.2).toFixed(3)})`; pen.lineWidth = 0.6 + next() * 2; pen.beginPath(); let x = next() * size, y = next() * size; pen.moveTo(x, y); for (let j = 0; j < 7; j++) { x += next() * 60 - 14; y += next() * 60 - 26; pen.lineTo(x, y); } pen.stroke(); }
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
const softDot = () => picture(64, (pen, size) => {
  const g = pen.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgb(255 255 255)'); g.addColorStop(0.35, 'rgb(255 255 255 / 45%)'); g.addColorStop(1, 'rgb(255 255 255 / 0%)');
  pen.fillStyle = g;
  pen.fillRect(0, 0, size, size);
});

/** Each form fits a box of 1 by 1 by 1 that stands on the floor; its size stretches it. */
function formOf(form: Form): BufferGeometry {
  if (form === 'ring') { const r = new TorusGeometry(0.42, 0.08, 14, 48).rotateX(Math.PI / 2); return r.scale(1, 1 / 0.16, 1).translate(0, 0.5, 0); }
  const g = form === 'box' ? new BoxGeometry(1, 1, 1) : form === 'cylinder' ? new CylinderGeometry(0.5, 0.5, 1, 40) : form === 'cone' ? new ConeGeometry(0.5, 1, 40)
    : form === 'shade' ? new CylinderGeometry(0.3, 0.5, 1, 40, 1, true) : new SphereGeometry(0.5, 36, 24);
  return g.translate(0, 0.5, 0);
}

/** How large the particles of an effect start and end, how they move, and how many there are at most. */
const MOVES: Record<Exclude<Effect['kind'], 'glow'>, { most: number; dot: number; life: number; bright: boolean }> = {
  smoke: { most: 140, dot: 0.42, life: 3.2, bright: false }, rain: { most: 900, dot: 0.03, life: 0.9, bright: false }, dust: { most: 220, dot: 0.03, life: 9, bright: true }, sparks: { most: 160, dot: 0.05, life: 1.1, bright: true },
};

/** The light a scene stands in. Call what comes back when the scene or the time of day changes, with the box around everything. */
export function lightsFor(draw: WebGLRenderer, world: World): (whole: Box3, dark: boolean, style: Style) => void {
  draw.shadowMap.enabled = true; draw.shadowMap.type = PCFSoftShadowMap;
  const sky = new HemisphereLight(), sun = new DirectionalLight();
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  world.add(sky, sun, sun.target);
  world.environment = new PMREMGenerator(draw).fromScene(new RoomEnvironment(), 0.04).texture;
  return (whole, dark, style) => {
    const real = style === 'real', cartoon = style === 'cartoon';
    draw.toneMapping = real ? AgXToneMapping : ACESFilmicToneMapping;
    draw.toneMappingExposure = real ? 1.25 : 1;
    world.background = new Color(cartoon ? (dark ? '#1d2140' : '#f6d9b8') : dark ? '#0a0a0c' : real ? '#d9dcdf' : '#dfe5ea');
    world.environmentIntensity = dark ? 0.16 : 0.5;
    sky.color.set(dark ? '#5b6fa8' : cartoon ? '#fff3e2' : '#ffffff'); sky.groundColor.set(dark ? '#141420' : '#b9a78f'); sky.intensity = (dark ? 0.5 : 0.8) * (real ? 0.35 : 1);
    sun.color.set(dark ? '#7f97d8' : '#fff1dc'); sun.intensity = dark ? 0.35 : real ? 3.2 : 2.4;
    const r = whole.getSize(new Vector3()).length() / 2 + 0.5, at = whole.getCenter(new Vector3());
    sun.position.copy(at).add(new Vector3(0.55, 1.3, 0.75).normalize().multiplyScalar(r * 2)); sun.target.position.copy(at);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 4 });
    sun.shadow.camera.updateProjectionMatrix();
  };
}

export function makeScene(s: Scene, { dark, taken }: { dark: boolean; taken: Taken }): Made {
  const all = new Group(), things = new Map<number, Group>(), ticks: ((t: number) => void)[] = [], gone: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { gone.push(x); return x; };
  const forms = new Map<Form, BufferGeometry>(), grains = new Map<Grain, Texture>(), paints = new Map<string, Paint>();
  const form = (f: Form) => { let g = forms.get(f); if (!g) forms.set(f, g = keep(formOf(f))); return g; };
  const grain = (k: Grain) => { if (k === 'none') return null; let g = grains.get(k); if (!g) grains.set(k, g = keep(grainOf(k))); return g; };
  let dot: Texture | null = null;
  const soft = () => dot ??= keep(softDot());

  /** `size`: how large the surface is in metres, so planks and threads are as large as in the real thing. */
  const paint = (key: string, on: boolean, both = false, size: [number, number] = [1, 1]): Paint => {
    const photo = s.materials[key]!.photo, shot = photo && taken.photos.get(`${photo.from}/${photo.name}`);
    const id = `${key} ${on} ${both} ${shot ? size.map((n) => n.toFixed(2)).join() : ''}`, known = paints.get(id);
    if (known) return known;
    const m: Material = s.materials[key]!;
    const p = keep(new MeshPhysicalMaterial({ color: m.colour, metalness: m.metal, roughness: m.rough, map: grain(m.grain), transparent: m.clear > 0, opacity: 1 - m.clear * 0.85, side: both || m.clear > 0 ? DoubleSide : undefined, depthWrite: m.clear < 0.3 }));
    if (m.shine > 0 && on) { p.emissive = new Color(m.colour); p.emissiveIntensity = m.shine * (dark ? 0.85 : 0.5); }
    if (shot && photo) {
      const over = (t: Texture | null) => { if (!t) return null; const own = keep(t.clone()); own.repeat.set(size[0] / photo.across, size[1] / photo.across); return own; };
      p.map = over(shot.map); p.normalMap = over(shot.normalMap); p.roughnessMap = over(shot.roughnessMap);
      if (p.roughnessMap) p.roughness = 1;
    }
    paints.set(id, p);
    return p;
  };

  const particles = (e: Effect & { kind: keyof typeof MOVES }, seed: number): Object3D => {
    const how = MOVES[e.kind], next = luck(seed), n = Math.max(1, Math.round(how.most * e.amount));
    const place = new Float32Array(n * 3), tint = new Float32Array(n * 3), base = new Color(e.colour);
    const each = Array.from({ length: n }, () => ({ a: next() * Math.PI * 2, r: Math.sqrt(next()), start: next(), wild: next() }));
    const g = keep(new BufferGeometry());
    const at = new BufferAttribute(place, 3), colour = new BufferAttribute(tint, 3);
    g.setAttribute('position', at); g.setAttribute('color', colour);
    // light on dark says how strong a particle is; smoke is told by how thin it gets
    const p = new Points(g, keep(new PointsMaterial({ size: how.dot * (e.kind === 'smoke' ? e.size : Math.sqrt(e.size)), map: soft(), vertexColors: true, transparent: true, opacity: e.kind === 'smoke' ? 0.13 : 0.75, depthWrite: false, blending: how.bright || e.kind === 'smoke' && dark ? AdditiveBlending : NormalBlending })));
    p.frustumCulled = false;
    ticks.push((t) => {
      each.forEach((x, i) => {
        const life = ((t * e.speed) / how.life + x.start) % 1, h = e.size;
        let [px, py, pz, strong] = [0, 0, 0, 1];
        if (e.kind === 'smoke') { const wide = (0.05 + life * 0.22) * h * x.r; px = Math.cos(x.a) * wide + Math.sin(life * 5 + x.a) * 0.04 * h; py = life * h; pz = Math.sin(x.a) * wide; strong = Math.sin(Math.PI * Math.min(1, life * 1.15)) * (1 - life * 0.5); }
        else if (e.kind === 'rain') { px = Math.cos(x.a) * x.r * h / 2; py = (1 - life) * h; pz = Math.sin(x.a) * x.r * h / 2; }
        else if (e.kind === 'dust') { px = Math.cos(x.a + life) * x.r * h / 2; py = (x.wild + Math.sin(life * Math.PI * 2 + x.a) * 0.06) * h; pz = Math.sin(x.a + life) * x.r * h / 2; strong = Math.sin(Math.PI * life); }
        else { const out = (0.2 + x.r * 0.5) * h * life; px = Math.cos(x.a) * out; py = Math.max(0, ((0.5 + x.wild) * life - 1.3 * life * life) * h * 1.6); pz = Math.sin(x.a) * out; strong = 1 - life; }
        place.set([px, py, pz], i * 3);
        tint.set([base.r * strong, base.g * strong, base.b * strong], i * 3);
      });
      at.needsUpdate = colour.needsUpdate = true;
    });
    return p;
  };
  const effect = (e: Effect, seed: number, light: boolean): Object3D => {
    if (e.kind !== 'glow') return particles(e as Effect & { kind: keyof typeof MOVES }, seed);
    const g = new Group();
    const halo = new Sprite(keep(new SpriteMaterial({ map: soft(), color: e.colour, transparent: true, opacity: e.amount * (dark ? 0.5 : 0.16), depthWrite: false, blending: AdditiveBlending })));
    halo.scale.setScalar(e.size * 0.75);
    g.add(halo);
    if (light) g.add(new PointLight(e.colour, e.amount * e.size * e.size * (dark ? 3 : 0.8), e.size * 4, 1.8));
    return g;
  };

  let lights = 0;
  for (const t of s.things) {
    const b = s.blueprints[t.blueprint]!, g = new Group();
    g.position.set(...t.at); g.rotation.y = MathUtils.degToRad(t.turn); g.scale.setScalar(t.scale);
    const model = b.model && taken.models.get(`${b.model.from}/${b.model.name}`);
    if (b.model && !model) {
      // it couldn't be fetched: something stands there, so the scene doesn't fall apart
      const box = new Mesh(form('box'), keep(new MeshPhysicalMaterial({ color: '#8e8e98', transparent: true, opacity: 0.4 })));
      box.scale.setScalar(0.6); box.userData = { id: t.id, material: null };
      g.add(box);
    }
    if (b.model && model) {
      // a character has bones, which a plain copy would leave with the first one
      const own = clone(model), changed = b.model.changed;
      own.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const surface = (m: Paint): Paint => {
          const c = Object.hasOwn(changed, m.name) ? changed[m.name]! : null;
          if (c?.material) return paint(c.material, t.on);
          if (!c?.tint) return m;
          const id = `${b.model!.from}/${b.model!.name}/${m.name} ${c.tint}`, known = paints.get(id);
          if (known) return known;
          const mine = keep(m.clone()) as MeshPhysicalMaterial;
          mine.color.multiply(new Color(c.tint));
          paints.set(id, mine);
          return mine;
        };
        o.userData = { id: t.id, material: null, surface: ([o.material as Paint | Paint[]].flat()[0]!).name };
        o.material = Array.isArray(o.material) ? o.material.map(surface) : surface(o.material);
        o.castShadow = o.receiveShadow = true;
      });
      g.add(own);
    }
    for (const p of b.parts) {
      const [w, h, d] = p.size, mesh = new Mesh(form(p.form), paint(p.material, t.on, p.form === 'shade', h < Math.min(w, d) ? [w, d] : [Math.max(w, d), h]));
      mesh.scale.set(...p.size); mesh.position.set(...p.at); mesh.rotation.set(...p.turn.map(MathUtils.degToRad) as Three);
      const m = s.materials[p.material]!;
      mesh.castShadow = m.clear < 0.3 && !(m.shine > 0 && t.on); mesh.receiveShadow = true;
      mesh.userData = { id: t.id, material: p.material };
      g.add(mesh);
    }
    // each light costs every surface, so only the first eight are real ones
    if (t.on) b.effects.forEach((x, i) => { const o = effect(s.effects[x.effect]!, t.id * 31 + i, s.effects[x.effect]!.kind === 'glow' && lights++ < 8); o.position.set(...x.at); g.add(o); });
    things.set(t.id, g);
    all.add(g);
  }
  if (s.room) {
    const [w, h, d] = s.room.size;
    const plane = (key: string, wide: number, high: number) => {
      const own = paint(key, true, false, [wide, high]).clone() as MeshPhysicalMaterial;
      if (own.map && !s.materials[key]!.photo) { own.map = keep(own.map.clone()); own.map.repeat.set(wide / 1.6, high / 1.6); }
      const m = new Mesh(keep(new PlaneGeometry(wide, high)), keep(own));
      m.receiveShadow = true;
      return m;
    };
    const room = (id: number, material: string) => { const g = new Group(); g.userData = { material }; things.set(id, g); all.add(g); return g; };
    const floor = plane(s.room.floor, w, d);
    floor.rotation.x = -Math.PI / 2;
    room(FLOOR, s.room.floor).add(floor);
    const walls = room(WALLS, s.room.walls);
    // a wall is seen from inside only, so the one that stands between you and the room is not there
    for (const [wide, x, z, turn] of [[w, 0, -d / 2, 0], [w, 0, d / 2, 180], [d, -w / 2, 0, 90], [d, w / 2, 0, -90]] as const) { const wall = plane(s.room.walls, wide, h); wall.position.set(x, h / 2, z); wall.rotation.y = MathUtils.degToRad(turn); walls.add(wall); }
  }
  const tick = (t: number) => { for (const f of ticks) f(t); };
  tick(1.7);
  for (const id of [FLOOR, WALLS]) things.get(id)?.traverse((o) => { if (o instanceof Mesh) o.userData = { id, material: things.get(id)!.userData.material as string }; });
  return { all, things, tick, drop: () => { for (const x of gone) x.dispose(); } };
}
