import { Matrix4, Quaternion, Vector3 } from 'three';
import { POSES, type Baked, type Pull, type Pulled, type Spot, type Walk } from '../shared/moves';

// The walk itself. Lengths are centimetres for legs of 39 cm; Z is up and the character looks to -Y, as in Blender

const { sin, cos, PI, max, min, hypot, atan2, acos, abs } = Math, rad = (d: number) => (d * PI) / 180;
const X = (a: number) => new Matrix4().makeRotationX(a), Y = (a: number) => new Matrix4().makeRotationY(a), Z = (a: number) => new Matrix4().makeRotationZ(a);
const mul = (...m: Matrix4[]) => m.reduce((a, b) => new Matrix4().multiplyMatrices(a, b)), inv = (m: Matrix4) => m.clone().transpose(), V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const turn = (from: Vector3, to: Vector3) => new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()));
const smooth = (k: number) => k * k * (3 - 2 * k), clip = (v: number) => max(-1, min(1, v));

export const NEEDED = ['hips', 'chest', 'head', ...['L', 'R'].flatMap((s) => ['thigh', 'shin', 'foot', 'arm', 'hand'].map((n) => n + s))];
interface Side { thigh: Vector3; shin: Vector3; foot: Vector3; arm: Vector3; hand: Vector3 }
/** Where the joints are when it stands still, for legs of 39 cm. `size`: how much larger it really is. */
export interface Body { size: number; hips: Vector3; chest: Vector3; L: Side; R: Side }
/** `joints`: where each bone begins, in centimetres. Null when it can't walk on these. */
export function bodyOf(joints: Record<string, Vector3>): Body | null {
  if (NEEDED.some((n) => !joints[n])) return null;
  const legs = (['L', 'R'] as const).map((s) => joints[`thigh${s}`]!.z - joints[`foot${s}`]!.z), size = (legs[0]! + legs[1]!) / 78;
  if (!(size > .02) || abs(legs[0]! - legs[1]!) > size * 6 || (['L', 'R'] as const).some((s) => joints[`foot${s}`]!.z < 0 || joints[`arm${s}`]!.distanceTo(joints[`hand${s}`]!) < size * 2)) return null;
  const at = (n: string) => joints[n]!.clone().divideScalar(size), side = (s: string): Side => ({ thigh: at(`thigh${s}`), shin: at(`shin${s}`), foot: at(`foot${s}`), arm: at(`arm${s}`), hand: at(`hand${s}`) });
  return { size, hips: at('hips'), chest: at('chest'), L: side('L'), R: side('R') };
}
/** How each bone turns inside the one above it, in the axes of the world as it stands; the hips also move. */
export type Pose = Record<string, { turn: Matrix4; move?: Vector3 }>;

/** What was changed by hand near this moment. Each of the eight poses fades into the one beside it. */
function moved(pulled: Pulled, part: Pull, p: number, size: number) {
  const at = V(0, 0, 0);
  for (const [i, parts] of Object.entries(pulled)) { const o = parts[part]; if (!o) continue; let d = abs(p - Number(i) / POSES.length); d = min(d, 1 - d) * POSES.length; if (d < 1) at.addScaledVector(V(...o), cos((PI / 2) * d) ** 2 / size); }
  return at;
}
/** One bone of a leg: how long it is, and how it leans when it stands. */
const limb = (from: Vector3, to: Vector3) => { const v = to.clone().sub(from), up = hypot(v.x, v.z); return { long: v.length(), ahead: atan2(v.y, up), aside: Y(atan2(v.x, -v.z)) }; };

/** `p`: from 0 to 1 is two steps. */
export function poseOf({ gait: k, pulled }: Pick<Walk, 'gait' | 'pulled'>, b: Body, p: number): Pose {
  const w = 2 * PI * p, D: Pose = {}, drop = 2 * (w - 2 * PI * (.07 + .03 * k.weight)), off = (part: Pull) => moved(pulled, part, p, b.size);
  const yaw = rad(k.twist) * cos(w), roll = rad(k.roll) * sin(w), lean = rad(k.lean), H = mul(Z(yaw), Y(roll), X(lean * .35));
  const loc = V(k.sway * sin(w), 0, -k.sink - k.bounce * .5 * cos(drop)).add(off('hips'));
  const chest = mul(Z(-yaw * 1.9), Y(-roll * 1.25), X(lean * .65 + rad(1.3) * cos(2 * w - .6) * k.weight)), HC = mul(H, chest);
  D.hips = { turn: H, move: loc.clone().multiplyScalar(b.size) }; D.chest = { turn: chest };
  for (const [s, ph, n] of [[1, 0, 'L'], [-1, .5, 'R']] as const) {
    const j = b[n], q = (p + ph) % 1, S = k.stride, high = j.foot.z, T1 = limb(j.thigh, j.shin), T2 = limb(j.shin, j.foot);
    let y: number, h = 0, heel: number, toe: number;
    if (q < k.duty) { const u = q / k.duty; y = -S + 2 * S * u; heel = rad(k.heel) * max(0, 1 - u / .16); toe = rad(k.toe) * smooth(max(0, (u - .68) / .32)); }
    else { const u = (q - k.duty) / (1 - k.duty); y = S - 2 * S * smooth(u) - S * .1 * sin(PI * u); h = k.lift * sin(PI * u ** .8); heel = rad(k.heel) * smooth(max(0, (u - .45) / .55)); toe = rad(k.toe) * (1 - smooth(min(1, u / .55))); }
    // the foot turns around its heel or the ball, which stay on the ground
    const pitch = heel - toe, pv = pitch > 0 ? V(0, .7 * high, -high) : V(0, -1.25 * high, -high), r = X(-pitch), ank = V(j.foot.x, j.foot.y + y, high + h).add(pv).sub(pv.clone().applyMatrix4(r)).add(off(`foot${n}`));
    ank.z = max(high, ank.z);
    const hip = j.thigh.clone().sub(b.hips).applyMatrix4(H).add(b.hips).add(loc), d = ank.sub(hip), ab = atan2(d.x, -d.z), dd = d.applyMatrix4(Y(ab)), l1 = T1.long, l2 = T2.long, dl = max(abs(l1 - l2) + 4, min(l1 + l2 - .05, hypot(dd.y, dd.z)));
    const t = atan2(dd.y, -dd.z) - acos(clip((l1 * l1 + dl * dl - l2 * l2) / (2 * l1 * dl))), sh = t + PI - acos(clip((l1 * l1 + l2 * l2 - dl * dl) / (2 * l1 * l2)));
    const thigh = mul(Y(-ab), X(t - T1.ahead), T1.aside), shin = mul(Y(-ab), X(sh - T2.ahead), T2.aside);
    D[`thigh${n}`] = { turn: mul(inv(H), thigh) }; D[`shin${n}`] = { turn: mul(inv(thigh), shin) }; D[`foot${n}`] = { turn: mul(inv(shin), Z(rad(k.out) * s), r) };
    // the arm goes against its leg, and the hand comes a little later. Arms that stand out are let down first
    const g = rad(k.swing), rest = j.hand.clone().sub(j.arm), hang = atan2(hypot(rest.x, rest.y), -rest.z) > rad(20) ? turn(rest, V(.15 * s, 0, -1)) : new Matrix4();
    const up = rest.applyMatrix4(hang), low = up.clone().multiplyScalar(1.16);
    let a = mul(X(g * cos(2 * PI * (q - .02)) + rad(k.armback)), Y(-s * rad(k.armout))), e = X(-rad(k.elbow) - g * .55 * (.5 + .5 * cos(2 * PI * (q - .58))));
    const to = off(`hand${n}`);
    if (to.lengthSq() > .001) {
      // the hand goes where it was put, and the elbow and shoulder follow
      const aim = to.applyMatrix4(inv(HC)).add(up.clone().add(low.clone().applyMatrix4(e)).applyMatrix4(a));
      for (let i = 0; i < 14; i++) {
        const whole = mul(a, e);
        e = mul(inv(a), turn(low.clone().applyMatrix4(whole), aim.clone().sub(up.clone().applyMatrix4(a))), whole);
        a = mul(turn(up.clone().add(low.clone().applyMatrix4(e)).applyMatrix4(a), aim), a);
      }
    }
    D[`arm${n}`] = { turn: mul(a, hang) }; D[`hand${n}`] = { turn: mul(inv(hang), e, hang) };
  }
  const tip = off('head'), head = mul(Z(yaw * .8), Y(roll * .45), X(-lean * .8 + rad(k.nod) * cos(2 * (w - 2 * PI * .13)) + rad(k.look)));
  D.head = { turn: tip.lengthSq() > .001 ? mul(turn(V(0, 0, 1), V(tip.x, tip.y, 31)), head) : head };
  // what hangs loose comes after the rest
  D.hat = { turn: mul(X(rad(k.nod) * 1.9 * cos(2 * (w - 2 * PI * .24)) + rad(3)), Y(rad(k.sway) * 2 * sin(w - .9))) };
  D.scarf = { turn: mul(X(-rad(7 + k.bounce * 2.4 * (1 + cos(2 * (w - 2 * PI * .2))))), Y(rad(k.sway) * 2.6 * sin(w - 1))) };
  return D;
}
/** How far it comes in two steps, in metres. */
export const metresOf = (w: Walk, b: Body) => (2 * w.gait.stride * b.size) / w.gait.duty / 100;
export const nameInBlender = (bone: string) => bone.replace(/^(thigh|shin|foot|arm|hand)([LR])$/, '$1.$2');

const KEYS = 24, near = (v: number) => Math.round(v * 1e5) / 1e5;
export function bake(w: Walk, b: Body, bones: string[]): Baked {
  const out: Baked = { name: 'walk', fps: 30, frames: w.frames, metres: near(metresOf(w, b)), bones: {}, hips: [] };
  for (let i = 0; i <= KEYS; i++) for (const [name, { turn: t, move }] of Object.entries(poseOf(w, b, (i % KEYS) / KEYS))) {
    if (!bones.includes(name)) continue;
    const q = new Quaternion().setFromRotationMatrix(t), all = out.bones[nameInBlender(name)] ??= [], was = all.at(-1);
    const one: [number, number, number, number] = [q.w, q.x, q.y, q.z], back = was && was.reduce((n, v, j) => n + v * one[j]!, 0) < 0;
    all.push(one.map((v) => near(back ? -v : v)) as typeof one);
    if (move) out.hips.push(move.toArray().map((v) => near(v / 100)) as Spot);
  }
  return out;
}
