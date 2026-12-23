import { Box3, Box3Helper, Color, MathUtils, PerspectiveCamera, Plane, Raycaster, Scene as World, Spherical, Vector2, Vector3, WebGLRenderer, type Object3D } from 'three';
import { act, type Act, roomPart, readScene, readView, type Scene, type SceneDo, type SceneTold, type View } from '../shared/scene';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { lightsFor, makeScene, needs, nothingYet, surfacesOf, take, type Made } from './make';

/**
 * The page a scene is shown in: the only script that runs there. It draws the scene, tells the window what was clicked, and does the
 * changes the person makes by hand. `?still` draws it once and leaves a picture, so a page full of scenes stays light.
 */
const tell = (m: SceneTold) => { if (window.parent !== window) window.parent.postMessage(m, '*'); };
const asked = new URLSearchParams(location.search);
const still = asked.has('still');

async function start() {
  let scene: Scene = readScene(document.getElementById('scene')!.textContent!);
  let dark = asked.has('dark'), chosen: number | null = null, notes: { n: number; id: number }[] = [];
  const taken = nothingYet(), fetched = (s: Scene) => take(s, taken, (from, name, file) => new URL(`m/${from}/${name}/${file}`, location.href).href);
  const surfaces = () => Object.fromEntries(Object.entries(scene.blueprints).flatMap(([k, b]) => (b.model ? [[k, surfacesOf(taken.models.get(`${b.model.from}/${b.model.name}`))]] : [])));
  // the scene comes up with what is there; what takes longer stands in it as a plain box until it comes
  const all = fetched(scene);
  let complete = false;
  await Promise.race([all.then(() => { complete = true; }), new Promise((r) => setTimeout(r, still ? 20_000 : 4000))]);
  // only now, because a browser keeps just so many of these at once
  const draw = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: still });
  draw.setPixelRatio(Math.min(2, devicePixelRatio));
  document.body.append(draw.domElement);
  const world = new World(), eye = new PerspectiveCamera(38, 1, 0.05, 600);
  const lights = lightsFor(draw, world);
  let made: Made = makeScene(scene, { dark, taken });
  world.add(made.all);

  /** The box around a thing: its parts, not the light and smoke that come from it. */
  const boxOf = (t: Object3D, b = new Box3()) => { t.updateWorldMatrix(true, true); t.traverse((part) => { if (part.userData.id !== undefined) b.expandByObject(part); }); return b; };
  const whole = () => { const b = new Box3(); for (const t of made.things.values()) boxOf(t, b); if (scene.room) { const [w, h, d] = scene.room.size; b.union(new Box3(new Vector3(-w / 2, 0, -d / 2), new Vector3(w / 2, h, d / 2))); } return b; };
  // the soft dark where things meet, which says that they stand on something
  const passes = new EffectComposer(draw), corners = new N8AOPass(world, eye, innerWidth, innerHeight);
  Object.assign(corners.configuration, { aoRadius: 0.6, distanceFalloff: 0.6, intensity: 2.4, gammaCorrection: false });
  corners.setQualityMode(still ? 'High' : 'Medium');
  passes.addPass(corners); passes.addPass(new OutputPass()); passes.addPass(new SMAAPass());
  let view: View = { around: 45, above: 26, far: 1, at: [0, 0, 0] };
  const frame = new Box3Helper(new Box3(), new Color('#7ab0ff'));
  frame.visible = false;
  world.add(frame);

  const pins = document.createElement('div');
  document.body.append(pins);
  const mark = () => {
    const t = chosen === null ? undefined : made.things.get(chosen);
    frame.visible = !!t;
    if (t) { frame.box.makeEmpty(); boxOf(t, frame.box).expandByScalar(0.03); }
  };
  const pin = () => {
    pins.replaceChildren(...notes.flatMap(({ n, id }) => {
      const t = made.things.get(id);
      if (!t) return [];
      const b = boxOf(t), p = new Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2).project(eye);
      const i = document.createElement('i');
      i.textContent = String(n);
      i.style.transform = `translate(${((p.x + 1) / 2) * innerWidth - 11}px, ${((1 - p.y) / 2) * innerHeight - 26}px)`;
      return p.z < 1 ? [i] : [];
    }));
  };
  const light = () => lights(whole(), dark, scene.style);
  const look = () => {
    const wide = Math.max(1, innerWidth), high = Math.max(1, innerHeight);
    draw.setSize(wide, high, false);
    passes.setSize(wide, high);
    eye.aspect = wide / high;
    // a narrow window steps back, so the sides stay in sight
    const back = eye.aspect < 1.4 ? 1.4 / eye.aspect : 1;
    const at = new Vector3(...view.at);
    eye.position.setFromSpherical(new Spherical(view.far * back, MathUtils.degToRad(90 - view.above), MathUtils.degToRad(view.around))).add(at);
    eye.lookAt(at);
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
  };
  const paint = () => { passes.render(); pin(); };
  /** From where everything is just in sight. */
  const home = () => {
    const b = whole(), size = b.getSize(new Vector3()).length();
    view = { ...view, far: Math.max(1, size * 1.5), at: b.getCenter(new Vector3()).toArray() };
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));
    for (let i = 0; i < 6; i++) {
      look();
      const seen = new Box3().setFromPoints(corners.map((c) => c.clone().project(eye))), wide = Math.tan(MathUtils.degToRad(eye.fov / 2)) * eye.position.distanceTo(new Vector3(...view.at));
      const at = new Vector3(...view.at).addScaledVector(new Vector3().setFromMatrixColumn(eye.matrixWorld, 0), ((seen.min.x + seen.max.x) / 2) * wide * eye.aspect).addScaledVector(new Vector3().setFromMatrixColumn(eye.matrixWorld, 1), ((seen.min.y + seen.max.y) / 2) * wide);
      view = { ...view, at: at.toArray(), far: Math.max(0.5, view.far * Math.max(seen.max.x - seen.min.x, seen.max.y - seen.min.y) / 2 / 0.86) };
    }
  };
  const given = readView(asked.get('view'));
  if (given) view = given; else home();
  light(); look();

  if (still) {
    // what smooths the edges reads two small pictures first
    await new Promise((r) => setTimeout(r, 80));
    paint();
    // a browser draws only so many of these at once, so this one makes room after its picture
    const picture = new Image();
    picture.src = draw.domElement.toDataURL('image/webp', 0.92);
    draw.domElement.replaceWith(picture);
    draw.dispose(); draw.forceContextLoss();
    return;
  }

  /** Something changed that isn't moving by itself. */
  let fresh = true;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const moves = () => !calm.matches && scene.things.some((t) => t.on && scene.blueprints[t.blueprint]!.effects.some((e) => scene.effects[e.effect]!.kind !== 'glow'));
  // without a good graphics card one picture can take long; then what moves by itself goes slower, so the rest of the window isn't held up
  let rest = 0, last = 0, tries = 3;
  draw.setAnimationLoop((ms) => {
    const go = moves() && ms - last >= rest;
    if (go) made.tick(1.7 + ms / 1000); else if (!fresh) return;
    fresh = false;
    if (go) last = ms;
    const began = performance.now();
    paint();
    if (go && tries > 0) {
      tries--;
      const gl = draw.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // waits until it is really drawn
      const took = performance.now() - began;
      if (!tries) rest = took > 30 ? took * 5 : 0;
    }
  });

  const show = () => { world.remove(made.all); made.drop(); made = makeScene(scene, { dark, taken }); world.add(made.all); if (chosen !== null && !made.things.has(chosen)) choose(null, null); light(); mark(); fresh = true; };
  const choose = (id: number | null, material: string | null, surface: string | null = null) => { chosen = id; mark(); fresh = true; tell({ cairvio: 'chosen', id, material, surface }); };
  /** The nearest place to the middle where a thing stands free. A rug under it is no trouble. */
  const free = (s: Scene, id: number): Scene => {
    const mine = boxOf(made.things.get(id)!), size = s.room?.size;
    const others = [...made.things].filter(([k]) => k !== id && !roomPart(k)).map(([, t]) => boxOf(t)).filter((b) => b.max.y - b.min.y > 0.08);
    for (let r = 0; r <= 10; r += 0.4) {
      for (let i = 0; i < (r ? 12 : 1); i++) {
        const x = r * Math.cos((i * Math.PI) / 6), z = r * Math.sin((i * Math.PI) / 6), b = mine.clone().translate(new Vector3(x, 0, z));
        if (size && (b.min.x < -size[0] / 2 || b.max.x > size[0] / 2 || b.min.z < -size[2] / 2 || b.max.z > size[2] / 2)) continue;
        if (!others.some((o) => o.intersectsBox(b))) return act(s, { do: 'put', id, at: [x, 0, z] });
      }
    }
    return s;
  };
  /** What arrives while the person drags waits until they let go. */
  const later: (() => void)[] = [];
  const calmly = (run: () => void) => { if (from) later.push(run); else run(); };
  /** What needs something from elsewhere waits for it; what the person does meanwhile goes on, and the last choice for one place wins. */
  const coming = new Map<string, number>();
  let turn = 0;
  const placeOf = (what: Act) => (what.do === 'swap' ? `model ${what.blueprint}` : what.do === 'room' ? what.part : what.do === 'material' ? `material ${what.key}` : what.do === 'dress' ? `dress ${what.blueprint} ${what.from}` : what.do === 'surface' ? `surface ${what.blueprint} ${what.surface}` : `${what.do} ${turn}`);
  const hand = (what: Act) => {
    let next: Scene;
    try { next = act(scene, what); } catch { doIt(what); return; /* says what is wrong */ }
    const here = needs(scene, taken), fetch = [...needs(next, taken)].filter(([k]) => !here.has(k)), mine = ++turn, place = placeOf(what), was = chosen;
    // a choice that needs nothing also wins from one that is still on its way
    if (!fetch.length) { if (coming.delete(place) && !coming.size) tell({ cairvio: 'fetching', what: null }); doIt(what); return; }
    coming.set(place, mine);
    tell({ cairvio: 'fetching', what: fetch.map(([, title]) => title).join(', ') });
    void fetched(next).then(() => calmly(() => {
      if (coming.get(place) !== mine) return;
      coming.delete(place);
      if (!coming.size) tell({ cairvio: 'fetching', what: null });
      const gone = fetch.find(([k]) => taken.missing.has(k));
      if (gone) tell({ cairvio: 'trouble', why: `${gone[1]} couldn’t be fetched. Check your internet and try again.` }); else doIt(what, chosen === was);
    }));
  };
  /** `pick`: a thing that comes in is chosen, unless the person went on with something else while it was on its way. */
  const doIt = (what: Act, pick = true) => {
    let next: Scene;
    try { next = act(scene, what); } catch (e) { tell({ cairvio: 'trouble', why: e instanceof Error ? e.message : 'That didn’t work.' }); return; }
    scene = next;
    const comes = what.do === 'copy' || what.do === 'place' || what.do === 'bring', id = scene.things.at(-1)!.id;
    if (comes && pick) chosen = id;
    show();
    if (comes && what.do !== 'copy') { scene = free(scene, id); show(); }
    tell({ cairvio: 'scene', scene, changed: true, surfaces: surfaces() });
    if (comes && pick) choose(id, null);
  };

  const canvas = draw.domElement, ray = new Raycaster(), spot = new Vector2();
  const under = (e: PointerEvent) => { ray.setFromCamera(spot.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), eye); return ray.intersectObjects([...made.things.values()], true).find((h) => h.object.userData.id !== undefined); };
  let from: { x: number; y: number; button: number; far: boolean; view: View; hit: ReturnType<typeof under>; grip: { plane: Plane; off: Vector3 } | null } | null = null;
  const said = () => tell({ cairvio: 'view', view });
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const hit = under(e), t = hit && hit.object.userData.id === chosen && !roomPart(chosen!) && e.button === 0 ? made.things.get(chosen!) : undefined;
    const plane = hit && new Plane(new Vector3(0, 1, 0), -hit.point.y);
    from = { x: e.clientX, y: e.clientY, button: e.button, far: false, view, hit, grip: t && plane ? { plane, off: t.position.clone().sub(hit.point) } : null };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!from) { const over = under(e); canvas.style.cursor = over && !roomPart(over.object.userData.id as number) ? 'pointer' : 'grab'; return; }
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!from.far && Math.hypot(dx, dy) < 5) return;
    from.far = true;
    if (from.grip) {
      under(e);
      const to = ray.ray.intersectPlane(from.grip.plane, new Vector3()), t = made.things.get(chosen!);
      if (to && t) { t.position.set(to.x + from.grip.off.x, t.position.y, to.z + from.grip.off.z); mark(); }
    } else if (from.button === 2 || e.shiftKey) {
      const step = (from.view.far * 0.7) / innerHeight, side = new Vector3().setFromMatrixColumn(eye.matrixWorld, 0), up = new Vector3().setFromMatrixColumn(eye.matrixWorld, 1);
      view = { ...from.view, at: new Vector3(...from.view.at).addScaledVector(side, -dx * step).addScaledVector(up, dy * step).toArray() };
      look();
    } else { view = { ...from.view, around: from.view.around - dx * 0.35, above: Math.min(88, Math.max(3, from.view.above + dy * 0.3)) }; look(); }
    fresh = true;
  });
  const let_go = () => {
    if (!from) return;
    const { far, grip, hit } = from;
    from = null;
    if (!far) choose(hit ? hit.object.userData.id as number : null, hit ? hit.object.userData.material as string | null : null, hit ? hit.object.userData.surface as string ?? null : null);
    else if (grip && chosen !== null) hand({ do: 'put', id: chosen, at: made.things.get(chosen)!.position.toArray() });
    else said();
    for (const run of later.splice(0)) run();
  };
  canvas.addEventListener('pointerup', let_go);
  canvas.addEventListener('pointercancel', let_go);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); view = { ...view, far: Math.min(500, Math.max(0.4, view.far * Math.exp(e.deltaY * 0.001))) }; look(); fresh = true; said(); }, { passive: false });
  addEventListener('resize', () => { look(); fresh = true; });
  addEventListener('keydown', (e) => {
    const turn = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
    if (turn) { view = { ...view, around: view.around + turn[0]!, above: Math.min(88, Math.max(3, view.above + turn[1]!)) }; look(); fresh = true; said(); e.preventDefault(); }
    else if (e.key === 'Escape') choose(null, null);
    else if (chosen !== null && !roomPart(chosen) && (e.key === 'Delete' || e.key === 'Backspace')) hand({ do: 'remove', id: chosen });
  });
  addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window.parent) return;
    const m = e.data as SceneDo;
    if (m.do === 'choose') { chosen = m.id; mark(); fresh = true; }
    else if (m.do === 'theme') { if (dark !== m.dark) { dark = m.dark; show(); } }
    else if (m.do === 'notes') { notes = m.list; fresh = true; }
    else hand(m);
  });
  tell({ cairvio: 'scene', scene, changed: false, surfaces: surfaces() });
  if (!complete) tell({ cairvio: 'fetching', what: 'the models' });
  void all.then(() => calmly(() => {
    if (!complete) { show(); tell({ cairvio: 'scene', scene, changed: false, surfaces: surfaces() }); if (!coming.size) tell({ cairvio: 'fetching', what: null }); }
    if (taken.missing.size) tell({ cairvio: 'trouble', why: [...taken.missing].every((k) => k.startsWith('own/')) ? 'A model of your own can’t be shown. It is gone from your folder with models, or it can’t be read.' : 'Some models couldn’t be fetched. Check your internet and open this again.' });
  }));
}

start().catch(() => {
  const p = document.createElement('p');
  p.textContent = document.createElement('canvas').getContext('webgl2') ? 'This scene couldn’t be drawn.' : 'This computer can’t show 3D here.';
  document.body.replaceChildren(p);
  tell({ cairvio: 'trouble', why: p.textContent });
});
