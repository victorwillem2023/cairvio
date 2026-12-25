import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { CHANGED, type Member } from '../shared/cast';
import { GAIT, labelOf, LEAST_FRAMES, MOST_FRAMES, MOVE_NAME, POSES, printOf, SKELETON, soundWalk, type Baked, type Gait, type Model, type Moves, type Put, type Walk } from '../shared/moves';
import { wrote } from './cast';
import { git } from './changes';
import { at, lf, read, write } from './pages';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';

// How the characters move, beside how they look. One file for each of them

const pathOf = (key: string) => `characters/moves/${key}.json`;
const BIGGEST = 60 << 20, SKIP = /^(?:\.|node_modules$|addons$)/;
type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => v !== null && typeof v === 'object' && !Array.isArray(v);

/** `lost`: something stands there that isn't Cairvio's to write over. */
function fileOf(project: string, key: string): { raw: Raw; text: string; lost: boolean } {
  const text = lf(read(project, pathOf(key)));
  if (!text.trim()) return { raw: {}, text, lost: false };
  try { const raw: unknown = JSON.parse(text); if (isRaw(raw)) return { raw, text, lost: false }; } catch { /* said below */ }
  return { raw: {}, text, lost: true };
}
/** What Blender did meanwhile is no reason to refuse a change, so that doesn't count in the mark. */
export function readMoves(project: string, key: string): Moves & { metres?: number } {
  const { raw, text, lost } = fileOf(project, key), made = isRaw(raw.inModel) ? raw.inModel : {};
  const asked = Object.fromEntries(Object.entries(isRaw(raw.asked) ? raw.asked : {}).flatMap(([k, n]) => (MOVE_NAME.test(k) && Number.isInteger(n) && (n as number) > 0 ? [[k, n as number]] : [])));
  return {
    walk: isRaw(raw.walk) ? soundWalk(raw.walk) : null, asked, mark: createHash('sha256').update(lost ? text : JSON.stringify([raw.walk ?? null, raw.asked ?? null])).digest('hex'),
    ...(typeof made.print === 'string' ? { print: made.print } : {}), ...(typeof made.stamp === 'string' ? { stamp: made.stamp } : {}), ...(typeof made.metres === 'number' && Number.isFinite(made.metres) ? { metres: made.metres } : {}),
    ...(lost ? { odd: [`Cairvio can’t read ${pathOf(key)}. It stays as it is until you or your agent repairs it.`] } : {}),
  };
}
/** What Cairvio doesn't know in the file stays. */
function writeMoves(project: string, key: string, set: Raw) {
  const { raw, lost } = fileOf(project, key);
  if (lost) throw Error(`Cairvio can’t read ${pathOf(key)}, so it doesn’t write over it.`);
  write(project, pathOf(key), `${JSON.stringify({ ...raw, ...set }, null, 1)}\n`);
  wrote.add(project, [pathOf(key)]);
}
export function saveMoves(project: string, key: string, given: Moves): Moves {
  if (readMoves(project, key).mark !== given.mark) throw Error(CHANGED);
  writeMoves(project, key, { walk: given.walk ? soundWalk(given.walk) : undefined, asked: given.asked });
  return readMoves(project, key);
}
export const keepMoves = (project: string) => wrote.commit(project, 'Characters: how they look and move');

/** The model itself. A scene of the game holds the one that lies beside it. */
export const modelPath = (m: Member) => m.file?.replace(/\.tscn$/, '.glb');
function blendOf(project: string, key: string): string[] {
  const out: string[] = [], look = (dir: string, deep: number) => {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.test(f.name)) continue;
      if (f.isDirectory()) { if (deep) look(join(dir, f.name), deep - 1); } else if (f.isFile() && f.name === `${key}.blend`) out.push(relative(project, join(dir, f.name)).replaceAll('\\', '/'));
    }
  };
  look(project, 6);
  return out;
}
/** A print of the walk in a model, however the rest of it changed. Nothing when there is none. */
export function walkIn(glb: Buffer): string | undefined {
  try {
    const long = glb.readUInt32LE(12), g = JSON.parse(glb.toString('utf8', 20, 20 + long)) as { nodes: { name?: string }[]; accessors: { bufferView: number; byteOffset?: number; count: number; type: string }[]; bufferViews: { byteOffset?: number }[]; animations?: { name?: string; channels: { sampler: number; target: { node: number; path: string } }[]; samplers: { input: number; output: number }[] }[] };
    const walk = g.animations?.find((a) => a.name === 'walk');
    if (!walk) return undefined;
    const numbers = (i: number) => { const a = g.accessors[i]!, from = 28 + long + (g.bufferViews[a.bufferView]!.byteOffset ?? 0) + (a.byteOffset ?? 0); return glb.subarray(from, from + a.count * 4 * ({ SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type] ?? 1)).toString('base64'); };
    const all = walk.channels.map(({ sampler, target }) => { const s = walk.samplers[sampler]!; return [g.nodes[target.node]!.name ?? '', target.path, numbers(s.input), numbers(s.output)].join(' '); });
    return createHash('sha256').update(all.sort().join('\n')).digest('hex').slice(0, 16);
  } catch { return undefined; }
}
export function modelOf(project: string, m: Member): Model | null {
  const path = modelPath(m);
  if (!path?.endsWith('.glb') || !existsSync(at(project, path))) return null;
  if (statSync(at(project, path)).size > BIGGEST) throw Error(`${path} is too big to show here.`);
  const bytes = readFileSync(at(project, path)), [blend] = blendOf(project, m.key), walk = walkIn(bytes);
  return { glb: bytes.toString('base64'), stamp: createHash('sha256').update(bytes).digest('hex').slice(0, 16), ...(blend ? { blend } : {}), ...(walk ? { walk } : {}) };
}

const isTurn = (q: unknown, long: number): q is number[] => Array.isArray(q) && q.length === long && q.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1000);
/** It goes into a script of Blender as data, so only what a movement can hold. */
export function soundBaked(v: unknown): Baked {
  const b = isRaw(v) ? v : {}, bones = Object.entries(isRaw(b.bones) ? b.bones : {}), hips = Array.isArray(b.hips) ? b.hips : [], n = hips.length;
  const ok = b.name === 'walk' && b.fps === 30 && Number.isInteger(b.frames) && (b.frames as number) >= LEAST_FRAMES && (b.frames as number) <= MOST_FRAMES && n > 1 && n < 200 && bones.length > 0 && bones.length < 60
    && hips.every((h) => isTurn(h, 3)) && bones.every(([k, all]) => /^[a-zA-Z]{2,12}(?:\.[LR])?$/.test(k) && Array.isArray(all) && all.length === n && all.every((q) => isTurn(q, 4))) && typeof b.metres === 'number' && b.metres >= 0 && b.metres < 100;
  if (!ok) throw Error('This movement can’t be put in a model.');
  return { name: 'walk', fps: 30, frames: b.frames as number, metres: b.metres as number, bones: Object.fromEntries(bones) as Baked['bones'], hips: hips as Baked['hips'] };
}
/** Runs put.mjs of the plugin. */
export type PutIn = (args: string[]) => Promise<string>;
export async function putWalk(project: string, m: Member, given: Baked, print: string, run: PutIn): Promise<Put> {
  const baked = soundBaked(given), { walk } = readMoves(project, m.key), path = modelPath(m), blends = blendOf(project, m.key);
  if (!walk || !path?.endsWith('.glb') || !existsSync(at(project, path))) throw Error(CHANGED);
  if (printOf(walk) !== print) throw Error('You changed the walk while it was being saved. Put it in the game again.');
  if (blends.length !== 1) throw Error(blends.length ? `There are ${blends.length} files with the name ${m.key}.blend in this project, so it isn’t clear which one is right.` : `${m.key}.blend isn’t in this project, and Blender needs it to change the model. Ask your agent to save it there.`);
  const files = [blends[0]!, path];
  // what somebody else is still working on in the model is theirs to commit
  const open = (await Promise.all(files.map(async (f) => !wrote.has(project, f) && (await git(project, ['status', '--porcelain', '--untracked-files=all', '--', `:(literal)${f}`]).catch(() => '')).trim() !== ''))).some(Boolean);
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-move-'));
  let kept: unknown;
  try {
    writeFileSync(join(dir, 'move.json'), JSON.stringify(baked));
    kept = (JSON.parse((await run([at(project, blends[0]!), join(dir, 'move.json'), at(project, path)])).trim().split('\n').at(-1) || '{}') as Raw).kept;
  } finally { rmSync(dir, { recursive: true, force: true }); }
  writeMoves(project, m.key, { inModel: { print, stamp: walkIn(readFileSync(at(project, path))), metres: baked.metres } });
  if (!open) { wrote.add(project, files); await wrote.commit(project, `${m.name.replace(/\s+/g, ' ').trim() || m.key}: a new walk`); }
  return { moves: readMoves(project, m.key), ...(typeof kept === 'string' && MOVE_NAME.test(kept) ? { kept } : {}), ...(open ? { open } : {}) };
}

/** What a session gets to make a movement, or the bones for all of them. */
export function moveCard(m: Member, name: string, wish: string): { title: string; body: string } {
  if (!MOVE_NAME.test(name) || !m.file) throw Error(CHANGED);
  const bones = name === SKELETON, path = modelPath(m)!;
  return {
    title: bones ? `Give ${m.name} a skeleton that can walk` : `Make “${labelOf(name)}” for ${m.name}`,
    body: [m.who, bones ? `The model in \`${path}\` can’t walk yet: it lacks the bones that the Moves page of Cairvio needs, or \`${m.key}.blend\` isn’t in the project.` : `Make the movement \`${name}\` in Blender, in the model \`${path}\`. The movements it has already stay.`,
      wish && `What the person asks for it: ${wish}`, 'Use the skill `characters:characters`, the part “Movements”.'].filter(Boolean).join('\n\n'),
  };
}

// A change of the walk in the person's own words

const number = { type: 'number' }, NUMBERS = Object.fromEntries(Object.keys(GAIT).map((k) => [k, number])), WALK = list({ said: { type: 'string' }, frames: number, ...NUMBERS }, ['said', 'frames', ...Object.keys(GAIT)]);
export const changeWalk = (m: Member, w: Walk, wish: string) => `Change how a character of a game walks, just as the person asks. The walk is made of these numbers. Change those that make what they ask for clearly visible, also when it takes several, and keep every other number exactly as it is.
${DATA}
Lengths are centimetres for someone with legs of 39 cm.
${Object.entries(GAIT).map(([k, [least, most, what]]) => `- "${k}", ${least} to ${most}: ${what}`).join('\n')}
- "frames", ${LEAST_FRAMES} to ${MOST_FRAMES}: how long two steps take, 30 for one second. Fewer is faster.
Exactly one point, with every number. "said" says in one short plain sentence what you changed, in the language of the person and without numbers. When these numbers can't do it, such as holding something, come as near as you can and say so in "said".

What the person asks:
${fence('wish', wish)}

${fence('walk', JSON.stringify({ name: m.name, who: m.who, ...w.gait, frames: w.frames, ...(Object.keys(w.pulled).length ? { changedByHand: Object.keys(w.pulled).map((i) => POSES[Number(i)]) } : {}) }, null, 1))}`;
export function toWalk(out: unknown, was: Walk): { walk: Walk; said: string } {
  const [r] = rows(out), said = words(r?.said, 300);
  const walk = r && soundWalk({ ...was, frames: r.frames, gait: Object.fromEntries(Object.keys(GAIT).map((k) => [k, r[k]])) as unknown as Gait }, was);
  if (!walk || printOf(walk) === printOf(was)) throw Error(said || 'Nothing changed. Say it in another way.');
  return { walk, said };
}
export type Mover = (project: string, m: Member, walk: Walk, wish: string) => Promise<{ walk: Walk; said: string }>;
export const mover = (query: OneShot, env?: Record<string, string | undefined>): Mover => async (project, m, walk, wish) =>
  toWalk(await readOnce(query, project, changeWalk(m, walk, wish), WALK, { model: 'opus', fallbackModel: 'sonnet', maxTurns: 4, ...(env ? { env } : {}) }, 5), walk);
