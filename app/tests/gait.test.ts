import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { bake, bodyOf, poseOf } from '../src/renderer/gait';
import { FEELS, isTake, NUDGES, pull, putBack, soundWalk, TAKES, walkOf } from '../src/shared/moves';

const side = (s: 1 | -1, n: string, arm: Vector3) => ({ [`thigh${n}`]: new Vector3(6 * s, 0, 47), [`shin${n}`]: new Vector3(6 * s, -.6, 26), [`foot${n}`]: new Vector3(6 * s, 0, 8), [`arm${n}`]: new Vector3(12.6 * s, 0, 82), [`hand${n}`]: new Vector3(12.6 * s, 0, 82).add(arm.clone().multiply(new Vector3(s, 1, 1))) });
const joints = (size = 1, arm = new Vector3(2.8, 0, -18)) => Object.fromEntries(Object.entries({ hips: new Vector3(0, 0, 50), chest: new Vector3(0, 0, 60), head: new Vector3(0, 0, 87), ...side(1, 'L', arm), ...side(-1, 'R', arm) }).map(([k, v]) => [k, v.multiplyScalar(size)]));
const BONES = Object.keys(joints());
/** Where the ankles and hands come, put together from the turns as a program that plays it does. */
function placed(w: ReturnType<typeof walkOf>, j: Record<string, Vector3>, p: number) {
  const b = bodyOf(j)!, D = poseOf(w, b, p), at: Record<string, Vector3> = {};
  const go = (bone: string, from: string | null, W: ReturnType<typeof turnOf> | null) => { at[bone] = from ? j[bone]!.clone().sub(j[from]!).applyMatrix4(W!).add(at[from]!) : j[bone]!.clone().add(D[bone]!.move!); return W ? W.clone().multiply(D[bone]!.turn) : D[bone]!.turn; };
  const turnOf = (n: string) => D[n]!.turn, H = go('hips', null, null), C = go('chest', 'hips', H);
  for (const n of ['L', 'R']) { const T = go(`thigh${n}`, 'hips', H), S = go(`shin${n}`, `thigh${n}`, T); go(`foot${n}`, `shin${n}`, S); const A = go(`arm${n}`, 'chest', C); go(`hand${n}`, `arm${n}`, A); }
  return at;
}

test('a foot that stands moves back at one speed and stays at its height, for a small and a large character', () => {
  for (const size of [1, 2.3]) for (const take of Object.keys(TAKES)) {
    const w = walkOf(take), j = joints(size), at = [.2, .25, .3].map((p) => placed(w, j, p).footL!), step = at[1]!.y - at[0]!.y;
    expect(step).toBeCloseTo((2 * w.gait.stride * size * .05) / w.gait.duty, 1);
    expect(at[2]!.y - at[1]!.y).toBeCloseTo(step, 1);
    for (const a of at) expect(a.z).toBeCloseTo(8 * size, 1);
  }
});

test('arms that stand out to the side hang down when it walks', () => {
  const at = placed(walkOf('heavy'), joints(1, new Vector3(18, 0, 0)), .25);
  expect(at.handL!.z).toBeLessThan(at.armL!.z - 14);
});

test('a model without the right bones can not walk', () => {
  const { shinL: _, ...less } = joints();
  expect(bodyOf(less)).toBeNull();
  expect(bodyOf(joints())!.size).toBeCloseTo(1);
});

test('a foot goes where it is pulled in one pose, and not half a round later', () => {
  const w = walkOf('heavy'), j = joints(), up = pull(w, 6, 'footL', [0, 0, 5], false);
  expect(placed(up, j, .75).footL!.z - placed(w, j, .75).footL!.z).toBeCloseTo(5, 0);
  expect(placed(up, j, .25).footL!.z).toBeCloseTo(placed(w, j, .25).footL!.z, 3);
  const both = pull(w, 6, 'handL', [3, 0, 5], true);
  expect(both.pulled).toEqual({ 6: { handL: [3, 0, 5] }, 2: { handR: [-3, 0, 5] } });
  expect(isTake(putBack(both, 6, true))).toBe(true);
});

test('what Blender gets closes the loop, and leaves out bones the model lacks', () => {
  const b = bake(walkOf('brave'), bodyOf(joints())!, BONES);
  expect([b.name, b.frames, b.hips.length, Object.keys(b.bones).includes('hat'), Object.keys(b.bones).includes('thigh.L')]).toEqual(['walk', 20, 25, false, true]);
  for (const all of Object.values(b.bones)) { expect(all.at(-1)!.map(Math.abs)).toEqual(all[0]!.map(Math.abs)); for (const q of all) expect(Math.hypot(...q)).toBeCloseTo(1, 3); }
  expect(JSON.stringify(b)).not.toMatch(/null/);
});

test('every slider and press gives a walk that can be kept as it is', () => {
  for (const take of Object.keys(TAKES)) {
    let w = walkOf(take);
    for (const f of FEELS) for (const v of [f.least, f.most]) { const s = soundWalk(f.set(w, v)); expect(f.get(s)).toBeCloseTo(v, 0); }
    for (let i = 0; i < 6; i++) for (const [, how] of NUDGES) w = how(w);
    expect(JSON.stringify(poseOf(soundWalk(w), bodyOf(joints())!, .4))).not.toMatch(/null/);
  }
  expect(soundWalk({ gait: { stride: 1e9, lift: 'x' }, frames: NaN, pulled: { 9: { hips: [1, 1, 1] }, 1: { hips: [1e9, 0, 0], nose: [1, 1, 1] } } })).toMatchObject({ frames: 24, gait: { stride: 22, lift: 7.5 }, pulled: { 1: { hips: [45, 0, 0] } } });
});
