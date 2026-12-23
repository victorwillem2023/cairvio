import { Box3, Box3Helper, Color, MathUtils, PerspectiveCamera, Plane, Raycaster, Scene as World, Spherical, Vector2, Vector3, WebGLRenderer, type Object3D } from 'three';
import { act, type Act, readScene, readView, type Scene, type SceneDo, type SceneTold, type View } from '../shared/scene';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { lightsFor, makeScene, nothingYet, surfacesOf, take, type Made } from './make';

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
  const draw = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: still });
  draw.setPixelRatio(Math.min(2, devicePixelRatio));
  document.body.append(draw.domElement);
  const world = new World(), eye = new PerspectiveCamera(38, 1, 0.05, 600);
  const lights = lightsFor(draw, world);
  const taken = nothingYet(), fetched = (s: Scene) => take(s, taken, (from, name, file) => new URL(`m/${from}/${name}/${file}`, location.href).href);
  const surfaces = () => Object.fromEntries(Object.entries(scene.blueprints).flatMap(([k, b]) => (b.model ? [[k, surfacesOf(taken.models.get(`${b.model.from}/${b.model.name}`))]] : [])));
  // the scene comes up with what is there; what takes longer stands in it as a plain box until it comes
  const all = fetched(scene);
  let complete = false;
  await Promise.race([all.then(() => { complete = true; }), new Promise((r) => setTimeout(r, still ? 20_000 : 4000))]);
  let made: Made = makeScene(scene, { dark, taken });
  world.add(made.all);

  /** The box around a thing: its parts, not the light and smoke that come from it. */
  const boxOf = (t: Object3D, b = new Box3()) => { t.updateWorldMatrix(true, true); t.traverse((part) => { if (part.userData.id) b.expandByObject(part); }); return b; };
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
  draw.setAnimationLoop((ms) => { if (moves()) made.tick(1.7 + ms / 1000); else if (!fresh) return; fresh = false; paint(); });

  const show = () => { world.remove(made.all); made.drop(); made = makeScene(scene, { dark, taken }); world.add(made.all); if (chosen !== null && !made.things.has(chosen)) choose(null, null); light(); mark(); fresh = true; };
  const choose = (id: number | null, material: string | null, surface: string | null = null) => { chosen = id; mark(); fresh = true; tell({ cairvio: 'chosen', id, material, surface }); };
  /** A swap waits for its model first; what the person does meanwhile goes on, and the last swap of a blueprint wins. */
  const swaps = new Map<string, number>();
  const swap = async (what: Act & { do: 'swap' }) => {
    const mine = (swaps.get(what.blueprint) ?? 0) + 1, { title, from, name } = what.model;
    swaps.set(what.blueprint, mine);
    tell({ cairvio: 'fetching', what: title });
    try { await fetched(act(scene, what)); } catch { /* the change itself says what is wrong */ }
    if (swaps.get(what.blueprint) !== mine) return;
    swaps.delete(what.blueprint);
    if (!swaps.size) tell({ cairvio: 'fetching', what: null });
    if (taken.missing.has(`${from}/${name}`)) tell({ cairvio: 'trouble', why: `${title} couldn’t be fetched. Check your internet and try again.` }); else doIt(what);
  };
  const hand = (what: Act) => { if (what.do === 'swap') void swap(what); else doIt(what); };
  const doIt = (what: Act) => {
    let next: Scene;
    try { next = act(scene, what); } catch (e) { tell({ cairvio: 'trouble', why: e instanceof Error ? e.message : 'That didn’t work.' }); return; }
    scene = next;
    if (what.do === 'copy' || what.do === 'place') chosen = scene.things.at(-1)!.id;
    show();
    tell({ cairvio: 'scene', scene, changed: true, surfaces: surfaces() });
    if (what.do === 'copy' || what.do === 'place') choose(chosen, null);
  };

  const canvas = draw.domElement, ray = new Raycaster(), spot = new Vector2();
  const under = (e: PointerEvent) => { ray.setFromCamera(spot.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), eye); return ray.intersectObjects([...made.things.values()], true).find((h) => h.object.userData.id); };
  let from: { x: number; y: number; button: number; far: boolean; view: View; hit: ReturnType<typeof under>; grip: { plane: Plane; off: Vector3 } | null } | null = null;
  const said = () => tell({ cairvio: 'view', view });
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const hit = under(e), t = hit && hit.object.userData.id === chosen && e.button === 0 ? made.things.get(chosen!) : undefined;
    const plane = hit && new Plane(new Vector3(0, 1, 0), -hit.point.y);
    from = { x: e.clientX, y: e.clientY, button: e.button, far: false, view, hit, grip: t && plane ? { plane, off: t.position.clone().sub(hit.point) } : null };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!from) { canvas.style.cursor = under(e) ? 'pointer' : 'grab'; return; }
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
    else if (chosen !== null && (e.key === 'Delete' || e.key === 'Backspace')) hand({ do: 'remove', id: chosen });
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
  void all.then(() => {
    if (!complete) { show(); tell({ cairvio: 'scene', scene, changed: false, surfaces: surfaces() }); if (!swaps.size) tell({ cairvio: 'fetching', what: null }); }
    if (taken.missing.size) tell({ cairvio: 'trouble', why: 'Some models couldn’t be fetched. Check your internet and open this again.' });
  });
}

start().catch(() => {
  const p = document.createElement('p');
  p.textContent = 'This computer can’t show 3D here.';
  document.body.replaceChildren(p);
  tell({ cairvio: 'trouble', why: p.textContent });
});
